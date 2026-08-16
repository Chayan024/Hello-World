const pool = require('../config/db');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

const getCartWithItems = async (userId) => {
  const [carts] = await pool.query('SELECT * FROM cart WHERE user_id = ?', [userId]);
  const cart = carts[0];
  if (!cart) return { cart: null, items: [], subtotal: 0 };
  const [items] = await pool.query(
    `SELECT ci.cart_item_id, ci.menu_item_id, ci.quantity,
            m.name, m.price, m.is_available, m.restaurant_id
     FROM cart_item ci JOIN menu_item m ON m.menu_item_id = ci.menu_item_id
     WHERE ci.cart_id = ?`,
    [cart.cart_id]
  );
  const subtotal = items.reduce((sum, it) => sum + Number(it.price) * it.quantity, 0);
  return { cart, items, subtotal: Number(subtotal.toFixed(2)) };
};

// GET /api/cart  (FR-05)
const getCart = asyncHandler(async (req, res) => {
  const { cart, items, subtotal } = await getCartWithItems(req.user.user_id);
  res.json({ success: true, data: { cart, items, subtotal } });
});

// POST /api/cart/items  { menu_item_id, quantity }  (FR-05)
const addItem = asyncHandler(async (req, res) => {
  const { menu_item_id, quantity = 1 } = req.body;
  if (!menu_item_id) throw new ApiError(400, 'menu_item_id is required');
  if (!Number.isInteger(quantity) || quantity < 1) throw new ApiError(400, 'quantity must be a positive integer');

  const [menuItems] = await pool.query(
    `SELECT m.*, r.is_active AS restaurant_active FROM menu_item m
     JOIN restaurant r ON r.restaurant_id = m.restaurant_id
     WHERE m.menu_item_id = ?`,
    [menu_item_id]
  );
  const item = menuItems[0];
  if (!item || !item.restaurant_active) throw new ApiError(404, 'Menu item not found');
  if (!item.is_available) throw new ApiError(400, 'Menu item is currently unavailable');

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    let [carts] = await conn.query('SELECT * FROM cart WHERE user_id = ? FOR UPDATE', [req.user.user_id]);
    let cart = carts[0];
    if (!cart) {
      const [result] = await conn.query('INSERT INTO cart (user_id, restaurant_id) VALUES (?, ?)', [
        req.user.user_id,
        item.restaurant_id,
      ]);
      cart = { cart_id: result.insertId, restaurant_id: item.restaurant_id };
    } else if (cart.restaurant_id && cart.restaurant_id !== item.restaurant_id) {
      // Single-restaurant cart: switching restaurants clears the cart
      await conn.query('DELETE FROM cart_item WHERE cart_id = ?', [cart.cart_id]);
      await conn.query('UPDATE cart SET restaurant_id = ? WHERE cart_id = ?', [item.restaurant_id, cart.cart_id]);
    } else if (!cart.restaurant_id) {
      await conn.query('UPDATE cart SET restaurant_id = ? WHERE cart_id = ?', [item.restaurant_id, cart.cart_id]);
    }
    await conn.query(
      `INSERT INTO cart_item (cart_id, menu_item_id, quantity) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE quantity = quantity + VALUES(quantity)`,
      [cart.cart_id, menu_item_id, quantity]
    );
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  const data = await getCartWithItems(req.user.user_id);
  res.status(201).json({ success: true, data });
});

// PATCH /api/cart/items/:cartItemId  { quantity }  (FR-05)
const updateItem = asyncHandler(async (req, res) => {
  const { quantity } = req.body;
  if (!Number.isInteger(quantity) || quantity < 0) throw new ApiError(400, 'quantity must be a non-negative integer');

  const [rows] = await pool.query(
    `SELECT ci.cart_item_id FROM cart_item ci JOIN cart c ON c.cart_id = ci.cart_id
     WHERE ci.cart_item_id = ? AND c.user_id = ?`,
    [req.params.cartItemId, req.user.user_id]
  );
  if (!rows[0]) throw new ApiError(404, 'Cart item not found');

  if (quantity === 0) {
    await pool.query('DELETE FROM cart_item WHERE cart_item_id = ?', [req.params.cartItemId]);
  } else {
    await pool.query('UPDATE cart_item SET quantity = ? WHERE cart_item_id = ?', [quantity, req.params.cartItemId]);
  }
  const data = await getCartWithItems(req.user.user_id);
  res.json({ success: true, data });
});

// DELETE /api/cart/items/:cartItemId  (FR-05)
const removeItem = asyncHandler(async (req, res) => {
  const [result] = await pool.query(
    `DELETE ci FROM cart_item ci JOIN cart c ON c.cart_id = ci.cart_id
     WHERE ci.cart_item_id = ? AND c.user_id = ?`,
    [req.params.cartItemId, req.user.user_id]
  );
  if (result.affectedRows === 0) throw new ApiError(404, 'Cart item not found');
  const data = await getCartWithItems(req.user.user_id);
  res.json({ success: true, data });
});

// DELETE /api/cart  (clear)
const clearCart = asyncHandler(async (req, res) => {
  await pool.query(
    'DELETE ci FROM cart_item ci JOIN cart c ON c.cart_id = ci.cart_id WHERE c.user_id = ?',
    [req.user.user_id]
  );
  res.json({ success: true, message: 'Cart cleared' });
});

module.exports = { getCart, addItem, updateItem, removeItem, clearCart, getCartWithItems };
