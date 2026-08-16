const pool = require('../config/db');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

// POST /api/reviews  { order_id, rating, comment }  (FR-15: only for own delivered orders)
const createReview = asyncHandler(async (req, res) => {
  const { order_id, rating, comment } = req.body;
  if (!order_id || rating === undefined) throw new ApiError(400, 'order_id and rating are required');
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new ApiError(400, 'rating must be an integer 1-5');

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [orders] = await conn.query('SELECT * FROM `order` WHERE order_id = ? AND user_id = ?', [
      order_id,
      req.user.user_id,
    ]);
    const order = orders[0];
    if (!order) throw new ApiError(404, 'Order not found');
    if (order.status !== 'DELIVERED') throw new ApiError(400, 'Only delivered orders can be reviewed');

    const [result] = await conn.query(
      'INSERT INTO review (order_id, user_id, restaurant_id, rating, comment) VALUES (?, ?, ?, ?, ?)',
      [order_id, req.user.user_id, order.restaurant_id, rating, comment || null]
    );
    await conn.query(
      `UPDATE restaurant r SET
         rating_count = (SELECT COUNT(*) FROM review WHERE restaurant_id = r.restaurant_id),
         rating_avg = (SELECT ROUND(AVG(rating), 2) FROM review WHERE restaurant_id = r.restaurant_id)
       WHERE r.restaurant_id = ?`,
      [order.restaurant_id]
    );
    await conn.commit();
    const [rows] = await pool.query('SELECT * FROM review WHERE review_id = ?', [result.insertId]);
    res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') throw new ApiError(409, 'You have already reviewed this order');
    throw err;
  } finally {
    conn.release();
  }
});

// GET /api/reviews/restaurant/:restaurantId  (public)
const listRestaurantReviews = asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT rv.review_id, rv.rating, rv.comment, rv.created_at, u.full_name AS reviewer
     FROM review rv JOIN \`user\` u ON u.user_id = rv.user_id
     WHERE rv.restaurant_id = ? ORDER BY rv.created_at DESC`,
    [req.params.restaurantId]
  );
  res.json({ success: true, data: rows });
});

module.exports = { createReview, listRestaurantReviews };
