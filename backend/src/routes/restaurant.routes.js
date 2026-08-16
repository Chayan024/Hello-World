const router = require('express').Router();
const { authenticate, authorize } = require('../middleware/auth');
const {
  listRestaurants,
  getRestaurant,
  createRestaurant,
  updateRestaurant,
} = require('../controllers/restaurant.controller');
const { listMenu, createMenuItem, updateMenuItem, deleteMenuItem } = require('../controllers/menu.controller');

router.get('/', listRestaurants);
router.get('/:id', getRestaurant);
router.post('/', authenticate, authorize('ADMIN'), createRestaurant);
router.patch('/:id', authenticate, authorize('ADMIN', 'RESTAURANT_STAFF'), updateRestaurant);

router.get('/:restaurantId/menu', listMenu);
router.post('/:restaurantId/menu', authenticate, authorize('ADMIN', 'RESTAURANT_STAFF'), createMenuItem);
router.patch('/:restaurantId/menu/:itemId', authenticate, authorize('ADMIN', 'RESTAURANT_STAFF'), updateMenuItem);
router.delete('/:restaurantId/menu/:itemId', authenticate, authorize('ADMIN', 'RESTAURANT_STAFF'), deleteMenuItem);

module.exports = router;
