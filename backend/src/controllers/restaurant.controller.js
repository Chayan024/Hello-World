const pool = require('../config/db');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

// GET /api/restaurants?search=&city=  (FR-03, public)
const listRestaurants = asyncHandler(async (req, res) => {
  const { search, city } = req.query;
  const params = [];
  let sql = `SELECT restaurant_id, name, description, city, opening_time, closing_time,
                    is_open, rating_avg, rating_count
             FROM restaurant WHERE is_active = 1`;
  if (search) {
    sql += ' AND name LIKE ?';
    params.push(`%${search}%`);
  }
  if (city) {
    sql += ' AND city = ?';
    params.push(city);
  }
  sql += ' ORDER BY rating_avg DESC, name';
  const [rows] = await pool.query(sql, params);
  res.json({ success: true, data: rows });
});

// GET /api/restaurants/:id  (public)
const getRestaurant = asyncHandler(async (req, res) => {
  const [rows] = await pool.query('SELECT * FROM restaurant WHERE restaurant_id = ? AND is_active = 1', [
    req.params.id,
  ]);
  if (!rows[0]) throw new ApiError(404, 'Restaurant not found');
  res.json({ success: true, data: rows[0] });
});

// POST /api/restaurants  (admin, FR-16)
const createRestaurant = asyncHandler(async (req, res) => {
  const {
    owner_user_id, name, description, phone, email,
    address_line1, city, state, postal_code, latitude, longitude,
    opening_time, closing_time,
  } = req.body;
  if (!owner_user_id || !name || !phone || !address_line1 || !city || !state || !postal_code) {
    throw new ApiError(400, 'owner_user_id, name, phone, address_line1, city, state, postal_code are required');
  }
  const [owners] = await pool.query("SELECT user_id FROM `user` WHERE user_id = ? AND role = 'RESTAURANT_STAFF'", [
    owner_user_id,
  ]);
  if (!owners[0]) throw new ApiError(400, 'owner_user_id must belong to a RESTAURANT_STAFF user');

  const [result] = await pool.query(
    `INSERT INTO restaurant (owner_user_id, name, description, phone, email, address_line1, city, state,
                             postal_code, latitude, longitude, opening_time, closing_time)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      owner_user_id, name, description || null, phone, email || null,
      address_line1, city, state, postal_code, latitude ?? null, longitude ?? null,
      opening_time || '09:00:00', closing_time || '23:00:00',
    ]
  );
  const [rows] = await pool.query('SELECT * FROM restaurant WHERE restaurant_id = ?', [result.insertId]);
  res.status(201).json({ success: true, data: rows[0] });
});

const assertCanManageRestaurant = async (user, restaurantId) => {
  const [rows] = await pool.query('SELECT * FROM restaurant WHERE restaurant_id = ?', [restaurantId]);
  const restaurant = rows[0];
  if (!restaurant) throw new ApiError(404, 'Restaurant not found');
  if (user.role !== 'ADMIN' && restaurant.owner_user_id !== user.user_id) {
    throw new ApiError(403, 'You do not manage this restaurant');
  }
  return restaurant;
};

// PATCH /api/restaurants/:id  (admin or owning staff)
const updateRestaurant = asyncHandler(async (req, res) => {
  await assertCanManageRestaurant(req.user, req.params.id);
  const allowed = [
    'name', 'description', 'phone', 'email', 'address_line1', 'city', 'state', 'postal_code',
    'latitude', 'longitude', 'opening_time', 'closing_time', 'is_open',
  ];
  if (req.user.role === 'ADMIN') allowed.push('is_active');
  const updates = Object.entries(req.body).filter(([k]) => allowed.includes(k));
  if (updates.length === 0) throw new ApiError(400, 'No valid fields to update');

  const setClause = updates.map(([k]) => `${k} = ?`).join(', ');
  await pool.query(`UPDATE restaurant SET ${setClause} WHERE restaurant_id = ?`, [
    ...updates.map(([, v]) => v),
    req.params.id,
  ]);
  const [rows] = await pool.query('SELECT * FROM restaurant WHERE restaurant_id = ?', [req.params.id]);
  res.json({ success: true, data: rows[0] });
});

module.exports = { listRestaurants, getRestaurant, createRestaurant, updateRestaurant, assertCanManageRestaurant };
