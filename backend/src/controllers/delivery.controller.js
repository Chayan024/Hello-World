const pool = require('../config/db');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { createNotification } = require('../utils/notify');

// Partner-driven transitions (FR-11, FR-12)
const PARTNER_TRANSITIONS = {
  ASSIGNED: ['PICKED_UP'],
  PICKED_UP: ['OUT_FOR_DELIVERY'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'FAILED'],
};

// GET /api/deliveries/unassigned  (admin)
const listUnassigned = asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT d.*, o.order_number, r.name AS restaurant_name FROM delivery d
     JOIN \`order\` o ON o.order_id = d.order_id
     JOIN restaurant r ON r.restaurant_id = o.restaurant_id
     WHERE d.status = 'PENDING_ASSIGNMENT' ORDER BY d.created_at`
  );
  res.json({ success: true, data: rows });
});

// POST /api/deliveries/:id/assign  { partner_user_id }  (admin, FR-11)
const assignDelivery = asyncHandler(async (req, res) => {
  const { partner_user_id } = req.body;
  if (!partner_user_id) throw new ApiError(400, 'partner_user_id is required');

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [partners] = await conn.query(
      "SELECT user_id FROM `user` WHERE user_id = ? AND role = 'DELIVERY_PARTNER' AND is_active = 1",
      [partner_user_id]
    );
    if (!partners[0]) throw new ApiError(400, 'partner_user_id must be an active DELIVERY_PARTNER');

    const [deliveries] = await conn.query('SELECT * FROM delivery WHERE delivery_id = ? FOR UPDATE', [req.params.id]);
    const delivery = deliveries[0];
    if (!delivery) throw new ApiError(404, 'Delivery not found');
    if (delivery.status !== 'PENDING_ASSIGNMENT') throw new ApiError(400, 'Delivery is already assigned');

    await conn.query(
      "UPDATE delivery SET partner_user_id = ?, status = 'ASSIGNED', assigned_at = NOW() WHERE delivery_id = ?",
      [partner_user_id, delivery.delivery_id]
    );
    await createNotification(conn, {
      userId: partner_user_id,
      orderId: delivery.order_id,
      type: 'GENERAL',
      title: 'Delivery Assigned',
      message: `You have been assigned a new delivery (order #${delivery.order_id}).`,
    });
    await conn.commit();
    res.json({ success: true, data: { delivery_id: delivery.delivery_id, status: 'ASSIGNED' } });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
});

// GET /api/deliveries/my  (partner: assigned deliveries with pickup/drop info)
const listMyDeliveries = asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT d.delivery_id, d.status, d.assigned_at, d.picked_up_at, d.delivered_at,
            o.order_id, o.order_number, o.total_amount,
            r.name AS restaurant_name, r.address_line1 AS pickup_address, r.city AS pickup_city,
            a.address_line1 AS drop_address, a.address_line2 AS drop_address2, a.city AS drop_city, a.postal_code AS drop_postal_code
     FROM delivery d
     JOIN \`order\` o ON o.order_id = d.order_id
     JOIN restaurant r ON r.restaurant_id = o.restaurant_id
     JOIN address a ON a.address_id = o.address_id
     WHERE d.partner_user_id = ? AND d.status NOT IN ('DELIVERED', 'FAILED')
     ORDER BY d.assigned_at`,
    [req.user.user_id]
  );
  res.json({ success: true, data: rows });
});

// PATCH /api/deliveries/:id/status  { status }  (partner, FR-12)
const updateDeliveryStatus = asyncHandler(async (req, res) => {
  const { status } = req.body;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [deliveries] = await conn.query(
      `SELECT d.*, o.user_id AS customer_id, o.order_number, o.status AS order_status
       FROM delivery d JOIN \`order\` o ON o.order_id = d.order_id
       WHERE d.delivery_id = ? FOR UPDATE`,
      [req.params.id]
    );
    const delivery = deliveries[0];
    if (!delivery) throw new ApiError(404, 'Delivery not found');
    if (delivery.partner_user_id !== req.user.user_id && req.user.role !== 'ADMIN') {
      throw new ApiError(403, 'This delivery is not assigned to you');
    }
    const allowed = PARTNER_TRANSITIONS[delivery.status] || [];
    if (!allowed.includes(status)) {
      throw new ApiError(400, `Cannot change delivery status from ${delivery.status} to ${status}`);
    }
    if (status === 'PICKED_UP' && delivery.order_status !== 'READY_FOR_PICKUP') {
      throw new ApiError(400, 'Order is not ready for pickup yet');
    }

    await conn.query(
      `UPDATE delivery SET status = ?,
         picked_up_at = IF(? = 'PICKED_UP', NOW(), picked_up_at),
         delivered_at = IF(? = 'DELIVERED', NOW(), delivered_at)
       WHERE delivery_id = ?`,
      [status, status, status, delivery.delivery_id]
    );

    if (status === 'OUT_FOR_DELIVERY') {
      await conn.query("UPDATE `order` SET status = 'OUT_FOR_DELIVERY' WHERE order_id = ?", [delivery.order_id]);
      await createNotification(conn, {
        userId: delivery.customer_id,
        orderId: delivery.order_id,
        type: 'OUT_FOR_DELIVERY',
        title: 'Out for Delivery',
        message: `Your order ${delivery.order_number} is out for delivery.`,
      });
    }
    if (status === 'DELIVERED') {
      await conn.query("UPDATE `order` SET status = 'DELIVERED' WHERE order_id = ?", [delivery.order_id]);
      // COD is collected on delivery
      await conn.query(
        `UPDATE payment SET status = 'SUCCESS', paid_at = NOW() WHERE order_id = ? AND method = 'COD' AND status = 'PENDING'`,
        [delivery.order_id]
      );
      await createNotification(conn, {
        userId: delivery.customer_id,
        orderId: delivery.order_id,
        type: 'DELIVERED',
        title: 'Order Delivered',
        message: `Your order ${delivery.order_number} has been delivered. Enjoy!`,
      });
    }

    await conn.commit();
    res.json({ success: true, data: { delivery_id: delivery.delivery_id, status } });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
});

module.exports = { listUnassigned, assignDelivery, listMyDeliveries, updateDeliveryStatus };
