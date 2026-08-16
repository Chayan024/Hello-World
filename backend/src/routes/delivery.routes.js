const router = require('express').Router();
const { authenticate, authorize } = require('../middleware/auth');
const {
  listUnassigned,
  assignDelivery,
  listMyDeliveries,
  updateDeliveryStatus,
} = require('../controllers/delivery.controller');

router.use(authenticate);

router.get('/unassigned', authorize('ADMIN'), listUnassigned);
router.post('/:id/assign', authorize('ADMIN'), assignDelivery);
router.get('/my', authorize('DELIVERY_PARTNER'), listMyDeliveries);
router.patch('/:id/status', authorize('DELIVERY_PARTNER', 'ADMIN'), updateDeliveryStatus);

module.exports = router;
