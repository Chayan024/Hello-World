const router = require('express').Router();
const { authenticate, authorize } = require('../middleware/auth');
const {
  placeOrder,
  listMyOrders,
  getOrder,
  listRestaurantOrders,
  updateOrderStatus,
  cancelOrder,
} = require('../controllers/order.controller');

router.use(authenticate);

router.post('/', authorize('CUSTOMER'), placeOrder);
router.get('/', authorize('CUSTOMER'), listMyOrders);
router.get('/restaurant/:restaurantId', authorize('RESTAURANT_STAFF', 'ADMIN'), listRestaurantOrders);
router.get('/:id', getOrder);
router.patch('/:id/status', authorize('RESTAURANT_STAFF', 'ADMIN'), updateOrderStatus);
router.post('/:id/cancel', authorize('CUSTOMER', 'ADMIN'), cancelOrder);

module.exports = router;
