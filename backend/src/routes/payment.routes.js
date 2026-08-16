const router = require('express').Router();
const { authenticate, authorize } = require('../middleware/auth');
const { confirmPayment, getPayment, processRefund } = require('../controllers/payment.controller');

router.use(authenticate);

router.post('/:orderId/confirm', authorize('CUSTOMER', 'ADMIN'), confirmPayment);
router.get('/:orderId', getPayment);
router.post('/:orderId/refund', authorize('ADMIN'), processRefund);

module.exports = router;
