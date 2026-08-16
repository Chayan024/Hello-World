const crypto = require('crypto');
const pool = require('../config/db');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { createNotification } = require('../utils/notify');

// POST /api/payments/:orderId/confirm  (FR-08, FR-09)
// Simulates a gateway callback. In production this is replaced by the
// payment gateway's server-to-server webhook with signature verification.
const confirmPayment = asyncHandler(async (req, res) => {
  const { gateway_txn_ref, outcome = 'SUCCESS' } = req.body;
  if (!['SUCCESS', 'FAILED'].includes(outcome)) throw new ApiError(400, 'outcome must be SUCCESS or FAILED');

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [payments] = await conn.query(
      `SELECT p.*, o.user_id, o.order_number FROM payment p
       JOIN \`order\` o ON o.order_id = p.order_id
       WHERE p.order_id = ? FOR UPDATE`,
      [req.params.orderId]
    );
    const payment = payments[0];
    if (!payment) throw new ApiError(404, 'Payment not found');
    if (payment.user_id !== req.user.user_id && req.user.role !== 'ADMIN') throw new ApiError(403, 'Access denied');
    if (payment.status !== 'PENDING') {
      // Idempotent: no duplicate charge (SRS 8.3, TC-05)
      await conn.rollback();
      return res.json({ success: true, data: { payment_id: payment.payment_id, status: payment.status } });
    }

    // COD stays PENDING until delivery; online payments settle now
    if (payment.method === 'COD' && outcome === 'SUCCESS') {
      await conn.rollback();
      return res.json({ success: true, data: { payment_id: payment.payment_id, status: 'PENDING', message: 'COD is collected on delivery' } });
    }

    const txnRef = gateway_txn_ref || `TXN-${payment.method}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    await conn.query(
      `UPDATE payment SET status = ?, gateway_txn_ref = ?, paid_at = IF(? = 'SUCCESS', NOW(), NULL) WHERE payment_id = ?`,
      [outcome, txnRef, outcome, payment.payment_id]
    );
    await createNotification(conn, {
      userId: payment.user_id,
      orderId: payment.order_id,
      type: outcome === 'SUCCESS' ? 'PAYMENT_SUCCESS' : 'PAYMENT_FAILED',
      title: outcome === 'SUCCESS' ? 'Payment Successful' : 'Payment Failed',
      message: `Payment of ${payment.amount} for order ${payment.order_number} ${outcome === 'SUCCESS' ? 'succeeded' : 'failed'}.`,
    });
    await conn.commit();
    res.json({ success: true, data: { payment_id: payment.payment_id, status: outcome, gateway_txn_ref: txnRef } });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
});

// GET /api/payments/:orderId
const getPayment = asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT p.* FROM payment p JOIN \`order\` o ON o.order_id = p.order_id
     WHERE p.order_id = ? AND (o.user_id = ? OR ? = 'ADMIN')`,
    [req.params.orderId, req.user.user_id, req.user.role]
  );
  if (!rows[0]) throw new ApiError(404, 'Payment not found');
  res.json({ success: true, data: rows[0] });
});

// POST /api/payments/:orderId/refund  (admin, FR-22)
const processRefund = asyncHandler(async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [payments] = await conn.query(
      `SELECT p.*, o.user_id, o.order_number, o.status AS order_status FROM payment p
       JOIN \`order\` o ON o.order_id = p.order_id WHERE p.order_id = ? FOR UPDATE`,
      [req.params.orderId]
    );
    const payment = payments[0];
    if (!payment) throw new ApiError(404, 'Payment not found');
    if (!['REFUND_INITIATED', 'SUCCESS'].includes(payment.status)) {
      throw new ApiError(400, `Payment in status ${payment.status} cannot be refunded`);
    }
    if (payment.status === 'SUCCESS' && !['CANCELLED', 'REJECTED'].includes(payment.order_status)) {
      throw new ApiError(400, 'Order must be cancelled or rejected before refunding');
    }
    await conn.query(`UPDATE payment SET status = 'REFUNDED', refunded_at = NOW() WHERE payment_id = ?`, [
      payment.payment_id,
    ]);
    await conn.query(`UPDATE \`order\` SET status = 'REFUNDED' WHERE order_id = ? AND status = 'CANCELLED'`, [
      payment.order_id,
    ]);
    await createNotification(conn, {
      userId: payment.user_id,
      orderId: payment.order_id,
      type: 'REFUND',
      title: 'Refund Processed',
      message: `Refund of ${payment.amount} for order ${payment.order_number} has been processed.`,
    });
    await conn.commit();
    res.json({ success: true, data: { payment_id: payment.payment_id, status: 'REFUNDED' } });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
});

module.exports = { confirmPayment, getPayment, processRefund };
