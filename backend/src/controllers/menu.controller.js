const pool = require('../config/db');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { assertCanManageRestaurant } = require('./restaurant.controller');

// GET /api/restaurants/:restaurantId/menu  (FR-04, public)
const listMenu = asyncHandler(async (req, res) => {
  const [restaurants] = await pool.query('SELECT restaurant_id FROM restaurant WHERE restaurant_id = ? AND is_active = 1', [
    req.params.restaurantId,
  ]);
  if (!restaurants[0]) throw new ApiError(404, 'Restaurant not found');
  const [rows] = await pool.query(
    `SELECT m.menu_item_id, m.name, m.description, m.price, m.is_veg, m.is_available, m.image_url,
            c.category_id, c.name AS category_name
     FROM menu_item m LEFT JOIN category c ON c.category_id = m.category_id
     WHERE m.restaurant_id = ?
     ORDER BY c.name, m.name`,
    [req.params.restaurantId]
  );
  res.json({ success: true, data: rows });
});

// POST /api/restaurants/:restaurantId/menu  (FR-17, staff/admin)
const createMenuItem = asyncHandler(async (req, res) => {
  await assertCanManageRestaurant(req.user, req.params.restaurantId);
  const { category_id, name, description, price, is_veg, image_url } = req.body;
  if (!name || price === undefined) throw new ApiError(400, 'name and price are required');
  if (Number(price) < 0) throw new ApiError(400, 'price must be >= 0');

  const [result] = await pool.query(
    `INSERT INTO menu_item (restaurant_id, category_id, name, description, price, is_veg, image_url)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [req.params.restaurantId, category_id ?? null, name, description || null, price, is_veg === false ? 0 : 1, image_url || null]
  );
  const [rows] = await pool.query('SELECT * FROM menu_item WHERE menu_item_id = ?', [result.insertId]);
  res.status(201).json({ success: true, data: rows[0] });
});

// PATCH /api/restaurants/:restaurantId/menu/:itemId  (FR-17)
const updateMenuItem = asyncHandler(async (req, res) => {
  await assertCanManageRestaurant(req.user, req.params.restaurantId);
  const allowed = ['category_id', 'name', 'description', 'price', 'is_veg', 'is_available', 'image_url'];
  const updates = Object.entries(req.body).filter(([k]) => allowed.includes(k));
  if (updates.length === 0) throw new ApiError(400, 'No valid fields to update');
  if (req.body.price !== undefined && Number(req.body.price) < 0) throw new ApiError(400, 'price must be >= 0');

  const setClause = updates.map(([k]) => `${k} = ?`).join(', ');
  const [result] = await pool.query(
    `UPDATE menu_item SET ${setClause} WHERE menu_item_id = ? AND restaurant_id = ?`,
    [...updates.map(([, v]) => v), req.params.itemId, req.params.restaurantId]
  );
  if (result.affectedRows === 0) throw new ApiError(404, 'Menu item not found');
  const [rows] = await pool.query('SELECT * FROM menu_item WHERE menu_item_id = ?', [req.params.itemId]);
  res.json({ success: true, data: rows[0] });
});

// DELETE /api/restaurants/:restaurantId/menu/:itemId  (FR-17)
const deleteMenuItem = asyncHandler(async (req, res) => {
  await assertCanManageRestaurant(req.user, req.params.restaurantId);
  const [orderRefs] = await pool.query('SELECT 1 FROM order_item WHERE menu_item_id = ? LIMIT 1', [req.params.itemId]);
  if (orderRefs[0]) {
    // Referenced by past orders: disable instead of hard delete to preserve history
    await pool.query('UPDATE menu_item SET is_available = 0 WHERE menu_item_id = ? AND restaurant_id = ?', [
      req.params.itemId,
      req.params.restaurantId,
    ]);
    return res.json({ success: true, message: 'Item has order history; marked unavailable instead of deleted' });
  }
  const [result] = await pool.query('DELETE FROM menu_item WHERE menu_item_id = ? AND restaurant_id = ?', [
    req.params.itemId,
    req.params.restaurantId,
  ]);
  if (result.affectedRows === 0) throw new ApiError(404, 'Menu item not found');
  res.json({ success: true, message: 'Menu item deleted' });
});

module.exports = { listMenu, createMenuItem, updateMenuItem, deleteMenuItem };
