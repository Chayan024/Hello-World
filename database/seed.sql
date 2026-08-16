-- =====================================================================
-- Online Food Ordering System - Seed Data
-- Passwords are bcrypt hashes of "Password@123"
-- =====================================================================
USE food_ordering;

-- Users: 1 admin, 2 restaurant owners, 2 delivery partners, 3 customers
INSERT INTO `user` (user_id, full_name, email, phone, password_hash, role) VALUES
  (1, 'System Admin',   'admin@foodorder.local',    '9000000001', '$2a$10$WxB7a6NX7kvHVLAotncrxOS64vB6QiHAE1zDwFbi/SI/gez68CPUu', 'ADMIN'),
  (2, 'Ravi Sharma',    'ravi@spicehub.local',      '9000000002', '$2a$10$WxB7a6NX7kvHVLAotncrxOS64vB6QiHAE1zDwFbi/SI/gez68CPUu', 'RESTAURANT_STAFF'),
  (3, 'Meena Patel',    'meena@pizzapalace.local',  '9000000003', '$2a$10$WxB7a6NX7kvHVLAotncrxOS64vB6QiHAE1zDwFbi/SI/gez68CPUu', 'RESTAURANT_STAFF'),
  (4, 'Arjun Kumar',    'arjun@delivery.local',     '9000000004', '$2a$10$WxB7a6NX7kvHVLAotncrxOS64vB6QiHAE1zDwFbi/SI/gez68CPUu', 'DELIVERY_PARTNER'),
  (5, 'Sunil Yadav',    'sunil@delivery.local',     '9000000005', '$2a$10$WxB7a6NX7kvHVLAotncrxOS64vB6QiHAE1zDwFbi/SI/gez68CPUu', 'DELIVERY_PARTNER'),
  (6, 'Priya Singh',    'priya@example.com',        '9000000006', '$2a$10$WxB7a6NX7kvHVLAotncrxOS64vB6QiHAE1zDwFbi/SI/gez68CPUu', 'CUSTOMER'),
  (7, 'Amit Verma',     'amit@example.com',         '9000000007', '$2a$10$WxB7a6NX7kvHVLAotncrxOS64vB6QiHAE1zDwFbi/SI/gez68CPUu', 'CUSTOMER'),
  (8, 'Neha Gupta',     'neha@example.com',         '9000000008', '$2a$10$WxB7a6NX7kvHVLAotncrxOS64vB6QiHAE1zDwFbi/SI/gez68CPUu', 'CUSTOMER');

-- Addresses for customers
INSERT INTO address (address_id, user_id, label, address_line1, address_line2, city, state, postal_code, latitude, longitude, is_default) VALUES
  (1, 6, 'Home',   '12 MG Road',        'Flat 3B',  'Bengaluru', 'Karnataka',   '560001', 12.9752000, 77.6068000, 1),
  (2, 6, 'Office', '88 Residency Road',  NULL,      'Bengaluru', 'Karnataka',   '560025', 12.9698000, 77.6100000, 0),
  (3, 7, 'Home',   '45 Park Street',     NULL,      'Bengaluru', 'Karnataka',   '560002', 12.9634000, 77.5855000, 1),
  (4, 8, 'Home',   '7 Lake View Colony', 'Near Park','Bengaluru','Karnataka',   '560003', 12.9915000, 77.5921000, 1);

-- Categories
INSERT INTO category (category_id, name, description) VALUES
  (1, 'Starters',      'Appetizers and small bites'),
  (2, 'Main Course',   'Full meals and entrees'),
  (3, 'Pizza',         'Pizzas of all kinds'),
  (4, 'Beverages',     'Drinks and refreshments'),
  (5, 'Desserts',      'Sweets and desserts');

-- Restaurants
INSERT INTO restaurant (restaurant_id, owner_user_id, name, description, phone, email, address_line1, city, state, postal_code, latitude, longitude, opening_time, closing_time, rating_avg, rating_count) VALUES
  (1, 2, 'Spice Hub',    'Authentic Indian cuisine',       '8000000001', 'contact@spicehub.local',     '101 Brigade Road', 'Bengaluru', 'Karnataka', '560001', 12.9718000, 77.6070000, '10:00:00', '23:00:00', 4.50, 2),
  (2, 3, 'Pizza Palace', 'Wood-fired pizzas and Italian',  '8000000002', 'contact@pizzapalace.local',  '22 Church Street', 'Bengaluru', 'Karnataka', '560001', 12.9754000, 77.6045000, '11:00:00', '23:30:00', 4.00, 1);

-- Menu items
INSERT INTO menu_item (menu_item_id, restaurant_id, category_id, name, description, price, is_veg, is_available) VALUES
  (1, 1, 1, 'Paneer Tikka',        'Char-grilled cottage cheese cubes',      220.00, 1, 1),
  (2, 1, 1, 'Chicken 65',          'Spicy deep-fried chicken bites',         260.00, 0, 1),
  (3, 1, 2, 'Butter Chicken',      'Creamy tomato chicken curry',            340.00, 0, 1),
  (4, 1, 2, 'Dal Makhani',         'Slow-cooked black lentils',              240.00, 1, 1),
  (5, 1, 4, 'Masala Chaas',        'Spiced buttermilk',                       60.00, 1, 1),
  (6, 1, 5, 'Gulab Jamun',         'Milk dumplings in sugar syrup',           90.00, 1, 0),
  (7, 2, 3, 'Margherita Pizza',    'Classic tomato, basil, mozzarella',      299.00, 1, 1),
  (8, 2, 3, 'Pepperoni Pizza',     'Pepperoni with extra cheese',            449.00, 0, 1),
  (9, 2, 1, 'Garlic Breadsticks',  'Baked with herb butter',                 149.00, 1, 1),
  (10, 2, 4, 'Cold Coffee',        'Iced blended coffee',                    120.00, 1, 1),
  (11, 2, 5, 'Choco Lava Cake',    'Molten chocolate cake',                  110.00, 1, 1);

-- Coupons
INSERT INTO coupon (coupon_id, code, description, discount_type, discount_value, max_discount, min_order_amount, valid_from, valid_until, usage_limit) VALUES
  (1, 'WELCOME50',  'Flat 50 off on first order',      'FLAT',    50.00,  NULL,   199.00, '2026-01-01 00:00:00', '2026-12-31 23:59:59', 1000),
  (2, 'SAVE20',     '20% off up to 150',               'PERCENT', 20.00,  150.00, 499.00, '2026-01-01 00:00:00', '2026-12-31 23:59:59', NULL),
  (3, 'EXPIRED10',  'Expired test coupon',             'PERCENT', 10.00,  100.00, 0.00,   '2025-01-01 00:00:00', '2025-12-31 23:59:59', NULL);

-- Active cart for customer Neha (user 8) at Spice Hub
INSERT INTO cart (cart_id, user_id, restaurant_id) VALUES (1, 8, 1);
INSERT INTO cart_item (cart_item_id, cart_id, menu_item_id, quantity) VALUES
  (1, 1, 1, 1),
  (2, 1, 4, 2);

-- Orders: one delivered (Priya), one preparing (Amit), one cancelled (Priya)
INSERT INTO `order` (order_id, order_number, user_id, restaurant_id, address_id, coupon_id, status, subtotal, tax_amount, delivery_charge, discount_amount, total_amount, placed_at) VALUES
  (1, 'ORD-20260810-0001', 6, 1, 1, 1, 'DELIVERED', 560.00, 28.00, 40.00, 50.00, 578.00, '2026-08-10 12:15:00'),
  (2, 'ORD-20260816-0002', 7, 2, 3, NULL, 'PREPARING', 598.00, 29.90, 40.00, 0.00, 667.90, '2026-08-16 11:40:00'),
  (3, 'ORD-20260812-0003', 6, 2, 1, NULL, 'CANCELLED', 299.00, 14.95, 40.00, 0.00, 353.95, '2026-08-12 19:05:00');

INSERT INTO order_item (order_item_id, order_id, menu_item_id, item_name, unit_price, quantity, line_total) VALUES
  (1, 1, 1, 'Paneer Tikka',       220.00, 1, 220.00),
  (2, 1, 3, 'Butter Chicken',     340.00, 1, 340.00),
  (3, 2, 7, 'Margherita Pizza',   299.00, 1, 299.00),
  (4, 2, 9, 'Garlic Breadsticks', 149.00, 2, 298.00),
  (5, 3, 7, 'Margherita Pizza',   299.00, 1, 299.00);

-- Payments (1:1 with orders)
INSERT INTO payment (payment_id, order_id, method, status, amount, gateway_txn_ref, paid_at, refunded_at) VALUES
  (1, 1, 'UPI',  'SUCCESS',  578.00, 'TXN-UPI-951753', '2026-08-10 12:16:10', NULL),
  (2, 2, 'CARD', 'SUCCESS',  667.90, 'TXN-CARD-846203', '2026-08-16 11:40:45', NULL),
  (3, 3, 'UPI',  'REFUNDED', 353.95, 'TXN-UPI-118842', '2026-08-12 19:05:50', '2026-08-13 10:00:00');

-- Deliveries
INSERT INTO delivery (delivery_id, order_id, partner_user_id, status, assigned_at, picked_up_at, delivered_at) VALUES
  (1, 1, 4, 'DELIVERED', '2026-08-10 12:20:00', '2026-08-10 12:45:00', '2026-08-10 13:10:00'),
  (2, 2, 5, 'ASSIGNED',  '2026-08-16 11:50:00', NULL, NULL);

-- Reviews (for delivered order)
INSERT INTO review (review_id, order_id, user_id, restaurant_id, rating, comment) VALUES
  (1, 1, 6, 1, 5, 'Great food, on-time delivery!');

-- Update coupon usage
UPDATE coupon SET used_count = 1 WHERE coupon_id = 1;

-- Complaint (resolved)
INSERT INTO complaint (complaint_id, user_id, order_id, subject, description, status, resolved_by, resolution_note, resolved_at) VALUES
  (1, 6, 3, 'Order cancelled but refund delayed', 'My cancelled order refund took longer than expected.', 'RESOLVED', 1, 'Refund processed on 13 Aug.', '2026-08-13 10:05:00');

-- Notifications
INSERT INTO notification (notification_id, user_id, order_id, type, title, message, is_read) VALUES
  (1, 6, 1, 'DELIVERED',       'Order Delivered',  'Your order ORD-20260810-0001 has been delivered. Enjoy!', 1),
  (2, 7, 2, 'ORDER_PREPARING', 'Order Update',     'Pizza Palace is preparing your order ORD-20260816-0002.', 0),
  (3, 6, 3, 'REFUND',          'Refund Processed', 'Refund of Rs. 353.95 for ORD-20260812-0003 completed.', 1);
