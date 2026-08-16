const pool = require('../config/db');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

const ROLES = ['CUSTOMER', 'RESTAURANT_STAFF', 'DELIVERY_PARTNER', 'ADMIN'];

// GET /api/users  (admin, FR-18)
const listUsers = asyncHandler(async (req, res) => {
  const { role } = req.query;
  const params = [];
  let sql = 'SELECT user_id, full_name, email, phone, role, is_active, created_at FROM `user`';
  if (role) {
    if (!ROLES.includes(role)) throw new ApiError(400, 'Invalid role filter');
    sql += ' WHERE role = ?';
    params.push(role);
  }
  sql += ' ORDER BY user_id';
  const [rows] = await pool.query(sql, params);
  res.json({ success: true, data: rows });
});

// PATCH /api/users/:id/role  (admin, FR-18)
const updateRole = asyncHandler(async (req, res) => {
  const { role } = req.body;
  if (!ROLES.includes(role)) throw new ApiError(400, `role must be one of ${ROLES.join(', ')}`);
  const [result] = await pool.query('UPDATE `user` SET role = ? WHERE user_id = ?', [role, req.params.id]);
  if (result.affectedRows === 0) throw new ApiError(404, 'User not found');
  res.json({ success: true, message: 'Role updated' });
});

// PATCH /api/users/:id/status  (admin, FR-18)
const updateStatus = asyncHandler(async (req, res) => {
  const { is_active } = req.body;
  if (typeof is_active !== 'boolean') throw new ApiError(400, 'is_active must be a boolean');
  const [result] = await pool.query(
    'UPDATE `user` SET is_active = ?, token_version = token_version + 1 WHERE user_id = ?',
    [is_active ? 1 : 0, req.params.id]
  );
  if (result.affectedRows === 0) throw new ApiError(404, 'User not found');
  res.json({ success: true, message: is_active ? 'User enabled' : 'User disabled' });
});

// GET /api/users/me/addresses
const listAddresses = asyncHandler(async (req, res) => {
  const [rows] = await pool.query('SELECT * FROM address WHERE user_id = ? ORDER BY is_default DESC, address_id', [
    req.user.user_id,
  ]);
  res.json({ success: true, data: rows });
});

// POST /api/users/me/addresses
const addAddress = asyncHandler(async (req, res) => {
  const { label, address_line1, address_line2, city, state, postal_code, latitude, longitude, is_default } = req.body;
  if (!address_line1 || !city || !state || !postal_code) {
    throw new ApiError(400, 'address_line1, city, state and postal_code are required');
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    if (is_default) {
      await conn.query('UPDATE address SET is_default = 0 WHERE user_id = ?', [req.user.user_id]);
    }
    const [result] = await conn.query(
      `INSERT INTO address (user_id, label, address_line1, address_line2, city, state, postal_code, latitude, longitude, is_default)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.user.user_id,
        label || 'Home',
        address_line1,
        address_line2 || null,
        city,
        state,
        postal_code,
        latitude ?? null,
        longitude ?? null,
        is_default ? 1 : 0,
      ]
    );
    await conn.commit();
    const [rows] = await pool.query('SELECT * FROM address WHERE address_id = ?', [result.insertId]);
    res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
});

// DELETE /api/users/me/addresses/:addressId
const deleteAddress = asyncHandler(async (req, res) => {
  const [result] = await pool.query('DELETE FROM address WHERE address_id = ? AND user_id = ?', [
    req.params.addressId,
    req.user.user_id,
  ]);
  if (result.affectedRows === 0) throw new ApiError(404, 'Address not found');
  res.json({ success: true, message: 'Address deleted' });
});

module.exports = { listUsers, updateRole, updateStatus, listAddresses, addAddress, deleteAddress };
