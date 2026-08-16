const router = require('express').Router();
const { authenticate, authorize } = require('../middleware/auth');
const { createReview, listRestaurantReviews } = require('../controllers/review.controller');

router.get('/restaurant/:restaurantId', listRestaurantReviews);
router.post('/', authenticate, authorize('CUSTOMER'), createReview);

module.exports = router;
