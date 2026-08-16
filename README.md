# Online Food Ordering System

Backend implementation of the Online Food Ordering System SRS (BCA Software Engineering project).

## Stack
- Node.js + Express (REST API)
- MySQL 8.0 (InnoDB, FK constraints, CHECK constraints)
- JWT authentication with role-based access control (bcrypt password hashing)

## Structure
```
database/
  schema.sql        # 15 tables, 25 FKs, indexes
  seed.sql          # demo users, restaurants, menus, orders, coupons
backend/
  src/
    config/db.js          # mysql2 connection pool
    middleware/auth.js    # JWT authenticate + role authorize
    middleware/errorHandler.js
    controllers/          # auth, user, restaurant, menu, cart, order, payment, delivery, review
    routes/               # /api/* route definitions
    utils/                # ApiError, asyncHandler, notify
    app.js / server.js
  scripts/smoke-test.sh   # end-to-end API test (24 checks)
```

## Setup
1. Start MySQL and load the schema + seed data:
   ```bash
   mysql -uroot -p < database/schema.sql
   mysql -uroot -p < database/seed.sql
   ```
2. Configure and run the backend:
   ```bash
   cd backend
   cp .env.example .env   # edit DB credentials + JWT_SECRET
   npm install
   npm start              # http://localhost:4000
   ```
3. Run the smoke test (server must be running):
   ```bash
   ./scripts/smoke-test.sh
   ```

## Seeded logins (password: `Password@123`)
| Role | Email |
|---|---|
| Admin | admin@foodorder.local |
| Restaurant staff | ravi@spicehub.local, meena@pizzapalace.local |
| Delivery partner | arjun@delivery.local, sunil@delivery.local |
| Customer | priya@example.com, amit@example.com, neha@example.com |

## API overview
| Area | Endpoints |
|---|---|
| Auth | POST /api/auth/register, /login, /logout; GET /me |
| Users (admin) | GET /api/users; PATCH /api/users/:id/role, /:id/status |
| Addresses | GET/POST /api/users/me/addresses; DELETE /api/users/me/addresses/:id |
| Restaurants | GET /api/restaurants?search=&city=; GET /:id; POST (admin); PATCH /:id (admin/owner) |
| Menu | GET /api/restaurants/:rid/menu; POST/PATCH/DELETE (staff/admin) |
| Cart | GET /api/cart; POST /items; PATCH/DELETE /items/:id; DELETE / |
| Orders | POST /api/orders; GET /; GET /:id; GET /restaurant/:rid; PATCH /:id/status; POST /:id/cancel |
| Payments | POST /api/payments/:orderId/confirm; GET /:orderId; POST /:orderId/refund (admin) |
| Deliveries | GET /api/deliveries/unassigned, /my; POST /:id/assign; PATCH /:id/status |
| Reviews | POST /api/reviews; GET /api/reviews/restaurant/:rid |
