const pool = require('../config/db');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { createNotification } = require('../utils/notify');

const TAX_RATE = () => Number(process.env.TAX_RATE ?? 0.05);
const DELIVERY_CHARGE = () => Number(process.env.DELIVERY_CHARGE ?? 40);
const round2 = (n) => Number(n.toFixed(2));

const CANCELLABLE_STATUSES = ['PLACED', 'ACCEPTED'];
// Valid restaurant-driven transitions (FR-10)
const STAFF_TRANSITIONS = {
  PLACED: ['ACCEPTED', 'REJECTED'],
  ACCEPTED: ['PREPARING'],
  PREPARING: ['READY_FOR_PICKUP'],
};

const validateCoupon = async (conn, code, subtotal) => {
  const [rows] = await conn.query('SELECT * FROM coupon WHERE code = ? FOR UPDATE', [code]);
  const coupon = rows[0];
  if (!coupon || !coupon.is_active) throw new ApiError(400, 'Invalid coupon code');
  const now = new Date();
  if (now < coupon.valid_from || now > coupon.valid_until) throw new ApiError(400, 'Coupon is not currently valid');
  if (coupon.usage_limit !== null && coupon.used_count >= coupon.usage_limit) {
    throw new ApiError(400, 'Coupon usage limit reached');
  }
  if (Number(subtotal) < Number(coupon.min_order_amount)) {
    throw new ApiError(400, `Coupon requires a minimum order of ${coupon.min_order_amount}`);
  }
  let discount =
    coupon.discount_type === 'PERCENT' ? (subtotal * Number(coupon.discount_value)) / 100 : Number(coupon.discount_value);
  if (coupon.max_discount !== null) discount = Math.min(discount, Number(coupon.max_discount));
  return { coupon, discount: round2(Math.min(discount, subtotal)) };
};

// POST /api/orders  { address_id, payment_method, coupon_code?, special_note?, client_token? }
// (FR-06, FR-07, FR-08, FR-09)
const placeOrder = asyncHandler(async (req, res) => {
  const { address_id, payment_method, coupon_code, special_note, client_token } = req.body;
  if (!address_id || !payment_method) throw new ApiError(400, 'address_id and payment_method are required');
  if (!['UPI', 'CARD', 'WALLET', 'COD'].includes(payment_method)) {
    throw new ApiError(400, 'payment_method must be UPI, CARD, WALLET or COD');
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Duplicate-order prevention (SRS 8.3): same client_token returns the existing order
    if (client_token) {
      const [existing] = await conn.query(
        'SELECT order_id, order_number FROM `order` WHERE user_id = ? AND special_note = ? AND placed_at > NOW() - INTERVAL 10 MINUTE',
        [req.user.user_id, `__token:${client_token}`]
      );
      if (existing[0]) {
        await conn.rollback();
        return res.status(200).json({ success: true, data: existing[0], message: 'Order already placed' });
      }
    }

    const [addresses] = await conn.query('SELECT * FROM address WHERE address_id = ? AND user_id = ?', [
      address_id,
      req.user.user_id,
    ]);
    if (!addresses[0]) throw new ApiError(400, 'Invalid delivery address');

    const [carts] = await conn.query('SELECT * FROM cart WHERE user_id = ? FOR UPDATE', [req.user.user_id]);
    const cart = carts[0];
    if (!cart) throw new ApiError(400, 'Cart is empty');
    const [items] = await conn.query(
      `SELECT ci.menu_item_id, ci.quantity, m.name, m.price, m.is_available, m.restaurant_id
       FROM cart_item ci JOIN menu_item m ON m.menu_item_id = ci.menu_item_id
       WHERE ci.cart_id = ? FOR UPDATE`,
      [cart.cart_id]
    );
    if (items.length === 0) throw new ApiError(400, 'Cart is empty');
    const unavailable = items.filter((it) => !it.is_available);
    if (unavailable.length > 0) {
      throw new ApiError(400, `Unavailable items in cart: ${unavailable.map((it) => it.name).join(', ')}`);
    }

    const [restaurants] = await conn.query(
      'SELECT * FROM restaurant WHERE restaurant_id = ? AND is_active = 1',
      [cart.restaurant_id]
    );
    const restaurant = restaurants[0];
    if (!restaurant) throw new ApiError(400, 'Restaurant is not available');
    if (!restaurant.is_open) throw new ApiError(400, 'Restaurant is currently closed');

    const subtotal = round2(items.reduce((sum, it) => sum + Number(it.price) * it.quantity, 0));
    let discount = 0;
    let couponId = null;
    if (coupon_code) {
      const result = await validateCoupon(conn, coupon_code, subtotal);
      discount = result.discount;
      couponId = result.coupon.coupon_id;
      await conn.query('UPDATE coupon SET used_count = used_count + 1 WHERE coupon_id = ?', [couponId]);
    }
    const tax = round2(subtotal * TAX_RATE());
    const deliveryCharge = DELIVERY_CHARGE();
    const total = round2(subtotal + tax + deliveryCharge - discount);

    const orderNumber = `ORD-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Date.now().toString().slice(-6)}`;
    const note = client_token ? `__token:${client_token}` : special_note || null;
    const [orderResult] = await conn.query(
      `INSERT INTO \`order\` (order_number, user_id, restaurant_id, address_id, coupon_id, status,
                              subtotal, tax_amount, delivery_charge, discount_amount, total_amount, special_note)
       VALUES (?, ?, ?, ?, ?, 'PLACED', ?, ?, ?, ?, ?, ?)`,
      [orderNumber, req.user.user_id, cart.restaurant_id, address_id, couponId, subtotal, tax, deliveryCharge, discount, total, note]
    );
    const orderId = orderResult.insertId;

    for (const it of items) {
      await conn.query(
        `INSERT INTO order_item (order_id, menu_item_id, item_name, unit_price, quantity, line_total)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [orderId, it.menu_item_id, it.name, it.price, it.quantity, round2(Number(it.price) * it.quantity)]
      );
    }

    await conn.query(
      `INSERT INTO payment (order_id, method, status, amount) VALUES (?, ?, 'PENDING', ?)`,
      [orderId, payment_method, total]
    );

    await conn.query('DELETE FROM cart_item WHERE cart_id = ?', [cart.cart_id]);
    await conn.query('UPDATE cart SET restaurant_id = NULL WHERE cart_id = ?', [cart.cart_id]);

    await createNotification(conn, {
      userId: req.user.user_id,
      orderId,
      type: 'ORDER_PLACED',
      title: 'Order Placed',
      message: `Your order ${orderNumber} has been placed with ${restaurant.name}.`,
    });
    await createNotification(conn, {
      userId: restaurant.owner_user_id,
      orderId,
      type: 'ORDER_PLACED',
      title: 'New Order',
      message: `New order ${orderNumber} received.`,
    });

    await conn.commit();
    res.status(201).json({
      success: true,
      data: {
        order_id: orderId,
        order_number: orderNumber,
        status: 'PLACED',
        subtotal, tax_amount: tax, delivery_charge: deliveryCharge, discount_amount: discount, total_amount: total,
      },
    });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
});

const fetchOrder = async (orderId) => {
  const [orders] = await pool.query(
    `SELECT o.*, r.name AS restaurant_name FROM \`order\` o
     JOIN restaurant r ON r.restaurant_id = o.restaurant_id WHERE o.order_id = ?`,
    [orderId]
  );
  const order = orders[0];
  if (!order) return null;
  const [items] = await pool.query('SELECT * FROM order_item WHERE order_id = ?', [orderId]);
  const [payments] = await pool.query('SELECT * FROM payment WHERE order_id = ?', [orderId]);
  const [deliveries] = await pool.query('SELECT * FROM delivery WHERE order_id = ?', [orderId]);
  return { ...order, items, payment: payments[0] || null, delivery: deliveries[0] || null };
};

// GET /api/orders  (customer history, FR-14)
const listMyOrders = asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT o.order_id, o.order_number, o.status, o.total_amount, o.placed_at, r.name AS restaurant_name
     FROM \`order\` o JOIN restaurant r ON r.restaurant_id = o.restaurant_id
     WHERE o.user_id = ? ORDER BY o.placed_at DESC`,
    [req.user.user_id]
  );
  res.json({ success: true, data: rows });
});

// GET /api/orders/:id  (FR-12: customer tracking; staff/admin/partner access checked)
const getOrder = asyncHandler(async (req, res) => {
  const order = await fetchOrder(req.params.id);
  if (!order) throw new ApiError(404, 'Order not found');

  const u = req.user;
  const isOwner = order.user_id === u.user_id;
  const isAdmin = u.role === 'ADMIN';
  let isStaff = false;
  if (u.role === 'RESTAURANT_STAFF') {
    const [r] = await pool.query('SELECT 1 FROM restaurant WHERE restaurant_id = ? AND owner_user_id = ?', [
      order.restaurant_id,
      u.user_id,
    ]);
    isStaff = !!r[0];
  }
  const isPartner = order.delivery && order.delivery.partner_user_id === u.user_id;
  if (!isOwner && !isAdmin && !isStaff && !isPartner) throw new ApiError(403, 'Access denied');

  res.json({ success: true, data: order });
});

// GET /api/orders/restaurant/:restaurantId  (staff queue, FR-10)
const listRestaurantOrders = asyncHandler(async (req, res) => {
  if (req.user.role !== 'ADMIN') {
    const [r] = await pool.query('SELECT 1 FROM restaurant WHERE restaurant_id = ? AND owner_user_id = ?', [
      req.params.restaurantId,
      req.user.user_id,
    ]);
    if (!r[0]) throw new ApiError(403, 'You do not manage this restaurant');
  }
  const { status } = req.query;
  const params = [req.params.restaurantId];
  let sql = 'SELECT * FROM `order` WHERE restaurant_id = ?';
  if (status) {
    sql += ' AND status = ?';
    params.push(status);
  }
  sql += ' ORDER BY placed_at DESC';
  const [rows] = await pool.query(sql, params);
  res.json({ success: true, data: rows });
});

// PATCH /api/orders/:id/status  { status }  (FR-10; creates delivery on ACCEPTED, FR-11)
const updateOrderStatus = asyncHandler(async (req, res) => {
  const { status } = req.body;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [orders] = await conn.query('SELECT * FROM `order` WHERE order_id = ? FOR UPDATE', [req.params.id]);
    const order = orders[0];
    if (!order) throw new ApiError(404, 'Order not found');

    if (req.user.role !== 'ADMIN') {
      const [r] = await conn.query('SELECT 1 FROM restaurant WHERE restaurant_id = ? AND owner_user_id = ?', [
        order.restaurant_id,
        req.user.user_id,
      ]);
      if (!r[0]) throw new ApiError(403, 'You do not manage this restaurant');
    }

    const allowed = STAFF_TRANSITIONS[order.status] || [];
    if (!allowed.includes(status)) {
      throw new ApiError(400, `Cannot change status from ${order.status} to ${status}`);
    }

    await conn.query('UPDATE `order` SET status = ? WHERE order_id = ?', [status, order.order_id]);

    if (status === 'ACCEPTED') {
      await conn.query(
        "INSERT INTO delivery (order_id, status) VALUES (?, 'PENDING_ASSIGNMENT')",
        [order.order_id]
      );
    }
    if (status === 'REJECTED') {
      await conn.query(
        `UPDATE payment SET status = IF(status = 'SUCCESS', 'REFUND_INITIATED', status) WHERE order_id = ?`,
        [order.order_id]
      );
    }

    const notifType =
      status === 'ACCEPTED' ? 'ORDER_ACCEPTED' : status === 'REJECTED' ? 'ORDER_REJECTED' : 'ORDER_PREPARING';
    await createNotification(conn, {
      userId: order.user_id,
      orderId: order.order_id,
      type: notifType,
      title: 'Order Update',
      message: `Your order ${order.order_number} is now ${status.replace(/_/g, ' ').toLowerCase()}.`,
    });

    await conn.commit();
    res.json({ success: true, data: { order_id: order.order_id, status } });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
});

// POST /api/orders/:id/cancel  (FR-22)
const cancelOrder = asyncHandler(async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [orders] = await conn.query('SELECT * FROM `order` WHERE order_id = ? FOR UPDATE', [req.params.id]);
    const order = orders[0];
    if (!order) throw new ApiError(404, 'Order not found');
    if (order.user_id !== req.user.user_id && req.user.role !== 'ADMIN') throw new ApiError(403, 'Access denied');
    if (!CANCELLABLE_STATUSES.includes(order.status)) {
      throw new ApiError(400, `Order in status ${order.status} cannot be cancelled`);
    }

    await conn.query('UPDATE `order` SET status = ?, cancelled_reason = ? WHERE order_id = ?', [
      'CANCELLED',
      req.body.reason || 'Cancelled by customer',
      order.order_id,
    ]);
    await conn.query(
      `UPDATE payment SET status = IF(status = 'SUCCESS', 'REFUND_INITIATED', 'FAILED') WHERE order_id = ?`,
      [order.order_id]
    );
    if (order.coupon_id) {
      await conn.query('UPDATE coupon SET used_count = GREATEST(used_count - 1, 0) WHERE coupon_id = ?', [
        order.coupon_id,
      ]);
    }
    await createNotification(conn, {
      userId: order.user_id,
      orderId: order.order_id,
      type: 'GENERAL',
      title: 'Order Cancelled',
      message: `Your order ${order.order_number} has been cancelled.`,
    });
    await conn.commit();
    res.json({ success: true, data: { order_id: order.order_id, status: 'CANCELLED' } });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
});

module.exports = { placeOrder, listMyOrders, getOrder, listRestaurantOrders, updateOrderStatus, cancelOrder };
