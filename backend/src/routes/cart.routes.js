const router = require('express').Router();
const { authenticate, authorize } = require('../middleware/auth');
const { getCart, addItem, updateItem, removeItem, clearCart } = require('../controllers/cart.controller');

router.use(authenticate, authorize('CUSTOMER'));

router.get('/', getCart);
router.post('/items', addItem);
router.patch('/items/:cartItemId', updateItem);
router.delete('/items/:cartItemId', removeItem);
router.delete('/', clearCart);

module.exports = router;
