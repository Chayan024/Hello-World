-- =====================================================================
-- Online Food Ordering System - MySQL 8.0 Schema
-- Derived from SRS core entities (Section 6.3) and ER diagram (Appendix D):
--   User, Restaurant, MenuItem, Cart, CartItem, Order, OrderItem,
--   Payment, Delivery, Review, Coupon
-- Plus supporting tables: address, category, complaint, notification
-- =====================================================================

CREATE DATABASE IF NOT EXISTS food_ordering
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
USE food_ordering;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS notification, complaint, review, delivery, payment,
  order_item, `order`, cart_item, cart, coupon, menu_item, category,
  restaurant, address, `user`;
SET FOREIGN_KEY_CHECKS = 1;

-- ---------------------------------------------------------------------
-- user: all actors (FR-01, FR-02, FR-18) with role-based access
-- ---------------------------------------------------------------------
CREATE TABLE `user` (
  user_id        BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  full_name      VARCHAR(100)    NOT NULL,
  email          VARCHAR(255)    NOT NULL,
  phone          VARCHAR(20)     NOT NULL,
  password_hash  VARCHAR(255)    NOT NULL,
  role           ENUM('CUSTOMER','RESTAURANT_STAFF','DELIVERY_PARTNER','ADMIN')
                                 NOT NULL DEFAULT 'CUSTOMER',
  is_active      TINYINT(1)      NOT NULL DEFAULT 1,
  token_version  INT UNSIGNED    NOT NULL DEFAULT 0,  -- bump to invalidate JWTs (logout-all)
  created_at     DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP
                                 ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_user_email (email),
  UNIQUE KEY uq_user_phone (phone),
  KEY idx_user_role (role)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- address: customer delivery addresses (FR-06)
-- ---------------------------------------------------------------------
CREATE TABLE address (
  address_id    BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id       BIGINT UNSIGNED NOT NULL,
  label         VARCHAR(50)     NOT NULL DEFAULT 'Home',
  address_line1 VARCHAR(255)    NOT NULL,
  address_line2 VARCHAR(255)    NULL,
  city          VARCHAR(100)    NOT NULL,
  state         VARCHAR(100)    NOT NULL,
  postal_code   VARCHAR(20)     NOT NULL,
  latitude      DECIMAL(10,7)   NULL,
  longitude     DECIMAL(10,7)   NULL,
  is_default    TINYINT(1)      NOT NULL DEFAULT 0,
  created_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (address_id),
  KEY idx_address_user (user_id),
  CONSTRAINT fk_address_user FOREIGN KEY (user_id)
    REFERENCES `user` (user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- category: restaurant/menu categories managed by admin (FR-16)
-- ---------------------------------------------------------------------
CREATE TABLE category (
  category_id  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name         VARCHAR(100)    NOT NULL,
  description  VARCHAR(255)    NULL,
  is_active    TINYINT(1)      NOT NULL DEFAULT 1,
  PRIMARY KEY (category_id),
  UNIQUE KEY uq_category_name (name)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- restaurant: managed by admin/staff (FR-03, FR-16)
-- ---------------------------------------------------------------------
CREATE TABLE restaurant (
  restaurant_id  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  owner_user_id  BIGINT UNSIGNED NOT NULL,
  name           VARCHAR(150)    NOT NULL,
  description    TEXT            NULL,
  phone          VARCHAR(20)     NOT NULL,
  email          VARCHAR(255)    NULL,
  address_line1  VARCHAR(255)    NOT NULL,
  city           VARCHAR(100)    NOT NULL,
  state          VARCHAR(100)    NOT NULL,
  postal_code    VARCHAR(20)     NOT NULL,
  latitude       DECIMAL(10,7)   NULL,
  longitude      DECIMAL(10,7)   NULL,
  opening_time   TIME            NOT NULL DEFAULT '09:00:00',
  closing_time   TIME            NOT NULL DEFAULT '23:00:00',
  is_open        TINYINT(1)      NOT NULL DEFAULT 1,
  is_active      TINYINT(1)      NOT NULL DEFAULT 1,
  rating_avg     DECIMAL(3,2)    NOT NULL DEFAULT 0.00,
  rating_count   INT UNSIGNED    NOT NULL DEFAULT 0,
  created_at     DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP
                                 ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (restaurant_id),
  KEY idx_restaurant_city (city),
  KEY idx_restaurant_name (name),
  KEY idx_restaurant_owner (owner_user_id),
  CONSTRAINT fk_restaurant_owner FOREIGN KEY (owner_user_id)
    REFERENCES `user` (user_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- menu_item: restaurant menus (FR-04, FR-17)
-- ---------------------------------------------------------------------
CREATE TABLE menu_item (
  menu_item_id   BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  restaurant_id  BIGINT UNSIGNED NOT NULL,
  category_id    BIGINT UNSIGNED NULL,
  name           VARCHAR(150)    NOT NULL,
  description    TEXT            NULL,
  price          DECIMAL(10,2)   NOT NULL,
  is_veg         TINYINT(1)      NOT NULL DEFAULT 1,
  is_available   TINYINT(1)      NOT NULL DEFAULT 1,
  image_url      VARCHAR(500)    NULL,
  created_at     DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP
                                 ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (menu_item_id),
  KEY idx_menu_item_restaurant (restaurant_id),
  KEY idx_menu_item_category (category_id),
  KEY idx_menu_item_name (name),
  CONSTRAINT fk_menu_item_restaurant FOREIGN KEY (restaurant_id)
    REFERENCES restaurant (restaurant_id) ON DELETE CASCADE,
  CONSTRAINT fk_menu_item_category FOREIGN KEY (category_id)
    REFERENCES category (category_id) ON DELETE SET NULL,
  CONSTRAINT chk_menu_item_price CHECK (price >= 0)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- coupon: offers managed by admin (FR-19)
-- ---------------------------------------------------------------------
CREATE TABLE coupon (
  coupon_id        BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code             VARCHAR(30)     NOT NULL,
  description      VARCHAR(255)    NULL,
  discount_type    ENUM('PERCENT','FLAT') NOT NULL,
  discount_value   DECIMAL(10,2)   NOT NULL,
  max_discount     DECIMAL(10,2)   NULL,
  min_order_amount DECIMAL(10,2)   NOT NULL DEFAULT 0.00,
  valid_from       DATETIME        NOT NULL,
  valid_until      DATETIME        NOT NULL,
  usage_limit      INT UNSIGNED    NULL,
  used_count       INT UNSIGNED    NOT NULL DEFAULT 0,
  is_active        TINYINT(1)      NOT NULL DEFAULT 1,
  created_at       DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (coupon_id),
  UNIQUE KEY uq_coupon_code (code),
  KEY idx_coupon_validity (is_active, valid_from, valid_until),
  CONSTRAINT chk_coupon_value CHECK (discount_value > 0)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- cart / cart_item: one active cart per customer (FR-05)
-- ---------------------------------------------------------------------
CREATE TABLE cart (
  cart_id       BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id       BIGINT UNSIGNED NOT NULL,
  restaurant_id BIGINT UNSIGNED NULL,
  created_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP
                                ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (cart_id),
  UNIQUE KEY uq_cart_user (user_id),
  CONSTRAINT fk_cart_user FOREIGN KEY (user_id)
    REFERENCES `user` (user_id) ON DELETE CASCADE,
  CONSTRAINT fk_cart_restaurant FOREIGN KEY (restaurant_id)
    REFERENCES restaurant (restaurant_id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE cart_item (
  cart_item_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  cart_id      BIGINT UNSIGNED NOT NULL,
  menu_item_id BIGINT UNSIGNED NOT NULL,
  quantity     INT UNSIGNED    NOT NULL DEFAULT 1,
  added_at     DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (cart_item_id),
  UNIQUE KEY uq_cart_item (cart_id, menu_item_id),
  KEY idx_cart_item_menu (menu_item_id),
  CONSTRAINT fk_cart_item_cart FOREIGN KEY (cart_id)
    REFERENCES cart (cart_id) ON DELETE CASCADE,
  CONSTRAINT fk_cart_item_menu FOREIGN KEY (menu_item_id)
    REFERENCES menu_item (menu_item_id) ON DELETE CASCADE,
  CONSTRAINT chk_cart_item_qty CHECK (quantity > 0)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- order / order_item: order lifecycle (FR-06..FR-14, FR-22)
-- ---------------------------------------------------------------------
CREATE TABLE `order` (
  order_id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_number     VARCHAR(30)     NOT NULL,
  user_id          BIGINT UNSIGNED NOT NULL,
  restaurant_id    BIGINT UNSIGNED NOT NULL,
  address_id       BIGINT UNSIGNED NOT NULL,
  coupon_id        BIGINT UNSIGNED NULL,
  status           ENUM('PLACED','ACCEPTED','REJECTED','PREPARING',
                        'READY_FOR_PICKUP','OUT_FOR_DELIVERY','DELIVERED',
                        'CANCELLED','REFUNDED')
                                   NOT NULL DEFAULT 'PLACED',
  subtotal         DECIMAL(10,2)   NOT NULL,
  tax_amount       DECIMAL(10,2)   NOT NULL DEFAULT 0.00,
  delivery_charge  DECIMAL(10,2)   NOT NULL DEFAULT 0.00,
  discount_amount  DECIMAL(10,2)   NOT NULL DEFAULT 0.00,
  total_amount     DECIMAL(10,2)   NOT NULL,
  special_note     VARCHAR(500)    NULL,
  cancelled_reason VARCHAR(255)    NULL,
  placed_at        DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP
                                   ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (order_id),
  UNIQUE KEY uq_order_number (order_number),
  KEY idx_order_user (user_id, placed_at),
  KEY idx_order_restaurant (restaurant_id, status),
  KEY idx_order_status (status),
  KEY idx_order_coupon (coupon_id),
  KEY idx_order_address (address_id),
  CONSTRAINT fk_order_user FOREIGN KEY (user_id)
    REFERENCES `user` (user_id),
  CONSTRAINT fk_order_restaurant FOREIGN KEY (restaurant_id)
    REFERENCES restaurant (restaurant_id),
  CONSTRAINT fk_order_address FOREIGN KEY (address_id)
    REFERENCES address (address_id),
  CONSTRAINT fk_order_coupon FOREIGN KEY (coupon_id)
    REFERENCES coupon (coupon_id),
  CONSTRAINT chk_order_amounts CHECK (subtotal >= 0 AND total_amount >= 0)
) ENGINE=InnoDB;

CREATE TABLE order_item (
  order_item_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id      BIGINT UNSIGNED NOT NULL,
  menu_item_id  BIGINT UNSIGNED NOT NULL,
  item_name     VARCHAR(150)    NOT NULL,  -- snapshot at order time
  unit_price    DECIMAL(10,2)   NOT NULL,  -- snapshot at order time
  quantity      INT UNSIGNED    NOT NULL,
  line_total    DECIMAL(10,2)   NOT NULL,
  PRIMARY KEY (order_item_id),
  KEY idx_order_item_order (order_id),
  KEY idx_order_item_menu (menu_item_id),
  CONSTRAINT fk_order_item_order FOREIGN KEY (order_id)
    REFERENCES `order` (order_id) ON DELETE CASCADE,
  CONSTRAINT fk_order_item_menu FOREIGN KEY (menu_item_id)
    REFERENCES menu_item (menu_item_id),
  CONSTRAINT chk_order_item_qty CHECK (quantity > 0)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- payment: 1:1 with order (FR-08, FR-09, FR-22)
-- ---------------------------------------------------------------------
CREATE TABLE payment (
  payment_id      BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id        BIGINT UNSIGNED NOT NULL,
  method          ENUM('UPI','CARD','WALLET','COD') NOT NULL,
  status          ENUM('PENDING','SUCCESS','FAILED','REFUND_INITIATED','REFUNDED')
                                  NOT NULL DEFAULT 'PENDING',
  amount          DECIMAL(10,2)   NOT NULL,
  gateway_txn_ref VARCHAR(100)    NULL,   -- safe payment-reference handling (8.1)
  paid_at         DATETIME        NULL,
  refunded_at     DATETIME        NULL,
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP
                                  ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (payment_id),
  UNIQUE KEY uq_payment_order (order_id),
  UNIQUE KEY uq_payment_gateway_ref (gateway_txn_ref),
  KEY idx_payment_status (status),
  CONSTRAINT fk_payment_order FOREIGN KEY (order_id)
    REFERENCES `order` (order_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- delivery: 0..1 per order, assigned partner (FR-11, FR-12)
-- ---------------------------------------------------------------------
CREATE TABLE delivery (
  delivery_id      BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id         BIGINT UNSIGNED NOT NULL,
  partner_user_id  BIGINT UNSIGNED NULL,
  status           ENUM('PENDING_ASSIGNMENT','ASSIGNED','PICKED_UP',
                        'OUT_FOR_DELIVERY','DELIVERED','FAILED')
                                   NOT NULL DEFAULT 'PENDING_ASSIGNMENT',
  assigned_at      DATETIME        NULL,
  picked_up_at     DATETIME        NULL,
  delivered_at     DATETIME        NULL,
  created_at       DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP
                                   ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (delivery_id),
  UNIQUE KEY uq_delivery_order (order_id),
  KEY idx_delivery_partner (partner_user_id, status),
  CONSTRAINT fk_delivery_order FOREIGN KEY (order_id)
    REFERENCES `order` (order_id) ON DELETE CASCADE,
  CONSTRAINT fk_delivery_partner FOREIGN KEY (partner_user_id)
    REFERENCES `user` (user_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- review: one per user per completed order (FR-15)
-- ---------------------------------------------------------------------
CREATE TABLE review (
  review_id     BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id      BIGINT UNSIGNED NOT NULL,
  user_id       BIGINT UNSIGNED NOT NULL,
  restaurant_id BIGINT UNSIGNED NOT NULL,
  rating        TINYINT UNSIGNED NOT NULL,
  comment       TEXT            NULL,
  created_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (review_id),
  UNIQUE KEY uq_review_order_user (order_id, user_id),
  KEY idx_review_restaurant (restaurant_id, rating),
  KEY idx_review_user (user_id),
  CONSTRAINT fk_review_order FOREIGN KEY (order_id)
    REFERENCES `order` (order_id) ON DELETE CASCADE,
  CONSTRAINT fk_review_user FOREIGN KEY (user_id)
    REFERENCES `user` (user_id),
  CONSTRAINT fk_review_restaurant FOREIGN KEY (restaurant_id)
    REFERENCES restaurant (restaurant_id),
  CONSTRAINT chk_review_rating CHECK (rating BETWEEN 1 AND 5)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- complaint: customer complaints and resolution (FR-20)
-- ---------------------------------------------------------------------
CREATE TABLE complaint (
  complaint_id     BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id          BIGINT UNSIGNED NOT NULL,
  order_id         BIGINT UNSIGNED NULL,
  subject          VARCHAR(200)    NOT NULL,
  description      TEXT            NOT NULL,
  status           ENUM('OPEN','IN_PROGRESS','RESOLVED','CLOSED')
                                   NOT NULL DEFAULT 'OPEN',
  resolved_by      BIGINT UNSIGNED NULL,
  resolution_note  TEXT            NULL,
  created_at       DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at      DATETIME        NULL,
  PRIMARY KEY (complaint_id),
  KEY idx_complaint_user (user_id),
  KEY idx_complaint_status (status),
  KEY idx_complaint_order (order_id),
  CONSTRAINT fk_complaint_user FOREIGN KEY (user_id)
    REFERENCES `user` (user_id),
  CONSTRAINT fk_complaint_order FOREIGN KEY (order_id)
    REFERENCES `order` (order_id) ON DELETE SET NULL,
  CONSTRAINT fk_complaint_resolver FOREIGN KEY (resolved_by)
    REFERENCES `user` (user_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- notification: order/payment event notifications (FR-13)
-- ---------------------------------------------------------------------
CREATE TABLE notification (
  notification_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id         BIGINT UNSIGNED NOT NULL,
  order_id        BIGINT UNSIGNED NULL,
  type            ENUM('ORDER_PLACED','ORDER_ACCEPTED','ORDER_REJECTED',
                       'ORDER_PREPARING','OUT_FOR_DELIVERY','DELIVERED',
                       'PAYMENT_SUCCESS','PAYMENT_FAILED','REFUND',
                       'PROMO','GENERAL') NOT NULL DEFAULT 'GENERAL',
  title           VARCHAR(150)    NOT NULL,
  message         VARCHAR(500)    NOT NULL,
  is_read         TINYINT(1)      NOT NULL DEFAULT 0,
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (notification_id),
  KEY idx_notification_user (user_id, is_read, created_at),
  KEY idx_notification_order (order_id),
  CONSTRAINT fk_notification_user FOREIGN KEY (user_id)
    REFERENCES `user` (user_id) ON DELETE CASCADE,
  CONSTRAINT fk_notification_order FOREIGN KEY (order_id)
    REFERENCES `order` (order_id) ON DELETE SET NULL
) ENGINE=InnoDB;
