const router = require('express').Router();
const { authenticate, authorize } = require('../middleware/auth');
const {
  listUsers,
  updateRole,
  updateStatus,
  listAddresses,
  addAddress,
  deleteAddress,
} = require('../controllers/user.controller');

router.use(authenticate);

router.get('/me/addresses', listAddresses);
router.post('/me/addresses', addAddress);
router.delete('/me/addresses/:addressId', deleteAddress);

router.get('/', authorize('ADMIN'), listUsers);
router.patch('/:id/role', authorize('ADMIN'), updateRole);
router.patch('/:id/status', authorize('ADMIN'), updateStatus);

module.exports = router;
