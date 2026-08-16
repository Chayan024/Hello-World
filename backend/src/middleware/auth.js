const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

const authenticate = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new ApiError(401, 'Authentication token required');

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    throw new ApiError(401, 'Invalid or expired token');
  }

  const [rows] = await pool.query(
    'SELECT user_id, full_name, email, role, is_active, token_version FROM `user` WHERE user_id = ?',
    [payload.sub]
  );
  const user = rows[0];
  if (!user || !user.is_active) throw new ApiError(401, 'Account not found or disabled');
  if (payload.tv !== user.token_version) throw new ApiError(401, 'Session expired, please log in again');

  req.user = user;
  next();
});

const authorize = (...roles) => (req, res, next) => {
  if (!req.user) return next(new ApiError(401, 'Not authenticated'));
  if (!roles.includes(req.user.role)) return next(new ApiError(403, 'Access denied'));
  next();
};

module.exports = { authenticate, authorize };
