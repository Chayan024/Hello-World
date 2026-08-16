const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

const signToken = (user) =>
  jwt.sign({ sub: user.user_id, role: user.role, tv: user.token_version }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '1d',
  });

// POST /api/auth/register  (FR-01)
const register = asyncHandler(async (req, res) => {
  const { full_name, email, phone, password } = req.body;
  if (!full_name || !email || !phone || !password) {
    throw new ApiError(400, 'full_name, email, phone and password are required');
  }
  if (password.length < 8) throw new ApiError(400, 'Password must be at least 8 characters');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new ApiError(400, 'Invalid email');

  const password_hash = await bcrypt.hash(password, 10);
  // Public registration always creates CUSTOMER accounts; other roles are set by an admin (FR-18).
  const [result] = await pool.query(
    'INSERT INTO `user` (full_name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, ?)',
    [full_name, email, phone, password_hash, 'CUSTOMER']
  );

  const [rows] = await pool.query(
    'SELECT user_id, full_name, email, phone, role, token_version FROM `user` WHERE user_id = ?',
    [result.insertId]
  );
  const user = rows[0];
  res.status(201).json({
    success: true,
    data: {
      user: { user_id: user.user_id, full_name: user.full_name, email: user.email, phone: user.phone, role: user.role },
      token: signToken(user),
    },
  });
});

// POST /api/auth/login  (FR-02)
const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) throw new ApiError(400, 'email and password are required');

  const [rows] = await pool.query('SELECT * FROM `user` WHERE email = ?', [email]);
  const user = rows[0];
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    throw new ApiError(401, 'Invalid email or password');
  }
  if (!user.is_active) throw new ApiError(403, 'Account is disabled');

  res.json({
    success: true,
    data: {
      user: { user_id: user.user_id, full_name: user.full_name, email: user.email, phone: user.phone, role: user.role },
      token: signToken(user),
    },
  });
});

// POST /api/auth/logout  (FR-23) - invalidates all outstanding tokens
const logout = asyncHandler(async (req, res) => {
  await pool.query('UPDATE `user` SET token_version = token_version + 1 WHERE user_id = ?', [req.user.user_id]);
  res.json({ success: true, message: 'Logged out' });
});

// GET /api/auth/me
const me = asyncHandler(async (req, res) => {
  const { user_id, full_name, email, role } = req.user;
  res.json({ success: true, data: { user_id, full_name, email, role } });
});

module.exports = { register, login, logout, me };
