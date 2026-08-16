#!/usr/bin/env bash
# End-to-end smoke test against a running API + seeded database.
set -u
BASE=${BASE:-http://localhost:4000/api}
PASS=0; FAIL=0

check() { # name expected_substring actual
  if echo "$3" | grep -q "$2"; then PASS=$((PASS+1)); echo "PASS: $1";
  else FAIL=$((FAIL+1)); echo "FAIL: $1 -> $3"; fi
}

TS=$(date +%s)

# --- Auth ---
R=$(curl -s -X POST $BASE/auth/register -H 'Content-Type: application/json' \
  -d "{\"full_name\":\"Smoke Test\",\"email\":\"smoke$TS@example.com\",\"phone\":\"9$(echo $TS | tail -c 10)\",\"password\":\"Password@123\"}")
check "register new customer" '"role":"CUSTOMER"' "$R"
CUST_TOKEN=$(echo "$R" | python3 -c 'import sys,json;print(json.load(sys.stdin)["data"]["token"])')

R=$(curl -s -X POST $BASE/auth/login -H 'Content-Type: application/json' -d '{"email":"smoke-bad@example.com","password":"wrong"}')
check "invalid login rejected (TC-01 negative)" 'Invalid email or password' "$R"

login() { curl -s -X POST $BASE/auth/login -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"Password@123\"}" | python3 -c 'import sys,json;print(json.load(sys.stdin)["data"]["token"])'; }
ADMIN_TOKEN=$(login admin@foodorder.local)
STAFF_TOKEN=$(login ravi@spicehub.local)
PARTNER_TOKEN=$(login arjun@delivery.local)
check "seeded admin login" 'ey' "$ADMIN_TOKEN"

# --- Restaurants & menu ---
R=$(curl -s "$BASE/restaurants?search=Spice")
check "restaurant search (TC-02)" 'Spice Hub' "$R"
R=$(curl -s $BASE/restaurants/1/menu)
check "menu browse" 'Paneer Tikka' "$R"

# --- Address ---
R=$(curl -s -X POST $BASE/users/me/addresses -H "Authorization: Bearer $CUST_TOKEN" -H 'Content-Type: application/json' \
  -d '{"label":"Home","address_line1":"1 Test Lane","city":"Bengaluru","state":"Karnataka","postal_code":"560001","is_default":true}')
check "add address" '"address_id"' "$R"
ADDR_ID=$(echo "$R" | python3 -c 'import sys,json;print(json.load(sys.stdin)["data"]["address_id"])')

# --- Cart ---
R=$(curl -s -X POST $BASE/cart/items -H "Authorization: Bearer $CUST_TOKEN" -H 'Content-Type: application/json' -d '{"menu_item_id":1,"quantity":1}')
check "add item to cart (TC-03)" 'Paneer Tikka' "$R"
R=$(curl -s -X POST $BASE/cart/items -H "Authorization: Bearer $CUST_TOKEN" -H 'Content-Type: application/json' -d '{"menu_item_id":4,"quantity":1}')
CART_ITEM_ID=$(echo "$R" | python3 -c 'import sys,json;d=json.load(sys.stdin)["data"]["items"];print([i for i in d if i["menu_item_id"]==4][0]["cart_item_id"])')
R=$(curl -s -X PATCH $BASE/cart/items/$CART_ITEM_ID -H "Authorization: Bearer $CUST_TOKEN" -H 'Content-Type: application/json' -d '{"quantity":2}')
check "update cart quantity" '"quantity":2' "$R"

# --- Coupon validation (invalid) ---
R=$(curl -s -X POST $BASE/orders -H "Authorization: Bearer $CUST_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"address_id\":$ADDR_ID,\"payment_method\":\"UPI\",\"coupon_code\":\"EXPIRED10\"}")
check "expired coupon rejected" 'not currently valid' "$R"

# --- Place order (with valid coupon) ---
R=$(curl -s -X POST $BASE/orders -H "Authorization: Bearer $CUST_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"address_id\":$ADDR_ID,\"payment_method\":\"UPI\",\"coupon_code\":\"SAVE20\"}")
check "place order (TC-04)" '"order_number"' "$R"
ORDER_ID=$(echo "$R" | python3 -c 'import sys,json;print(json.load(sys.stdin)["data"]["order_id"])')
# subtotal 220 + 2*240 = 700; 20% = 140 capped at 150 -> 140; tax 35; delivery 40; total 635
check "totals computed (FR-07)" '"discount_amount":140' "$R"

# --- Payment ---
R=$(curl -s -X POST $BASE/payments/$ORDER_ID/confirm -H "Authorization: Bearer $CUST_TOKEN" -H 'Content-Type: application/json' -d '{"outcome":"SUCCESS"}')
check "payment success" '"status":"SUCCESS"' "$R"
R=$(curl -s -X POST $BASE/payments/$ORDER_ID/confirm -H "Authorization: Bearer $CUST_TOKEN" -H 'Content-Type: application/json' -d '{"outcome":"SUCCESS"}')
check "duplicate payment idempotent (TC-05)" '"status":"SUCCESS"' "$R"

# --- Restaurant accepts & prepares ---
R=$(curl -s -X PATCH $BASE/orders/$ORDER_ID/status -H "Authorization: Bearer $STAFF_TOKEN" -H 'Content-Type: application/json' -d '{"status":"ACCEPTED"}')
check "staff accepts order (TC-06)" '"status":"ACCEPTED"' "$R"
curl -s -X PATCH $BASE/orders/$ORDER_ID/status -H "Authorization: Bearer $STAFF_TOKEN" -H 'Content-Type: application/json' -d '{"status":"PREPARING"}' > /dev/null
R=$(curl -s -X PATCH $BASE/orders/$ORDER_ID/status -H "Authorization: Bearer $STAFF_TOKEN" -H 'Content-Type: application/json' -d '{"status":"READY_FOR_PICKUP"}')
check "order ready for pickup" 'READY_FOR_PICKUP' "$R"

# --- Delivery assignment & updates ---
DELIVERY_ID=$(curl -s $BASE/deliveries/unassigned -H "Authorization: Bearer $ADMIN_TOKEN" | python3 -c "import sys,json;d=json.load(sys.stdin)['data'];print([x for x in d if x['order_id']==$ORDER_ID][0]['delivery_id'])")
R=$(curl -s -X POST $BASE/deliveries/$DELIVERY_ID/assign -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' -d '{"partner_user_id":4}')
check "assign delivery (FR-11)" '"status":"ASSIGNED"' "$R"
R=$(curl -s $BASE/deliveries/my -H "Authorization: Bearer $PARTNER_TOKEN")
check "partner sees assigned delivery" 'drop_address' "$R"
curl -s -X PATCH $BASE/deliveries/$DELIVERY_ID/status -H "Authorization: Bearer $PARTNER_TOKEN" -H 'Content-Type: application/json' -d '{"status":"PICKED_UP"}' > /dev/null
curl -s -X PATCH $BASE/deliveries/$DELIVERY_ID/status -H "Authorization: Bearer $PARTNER_TOKEN" -H 'Content-Type: application/json' -d '{"status":"OUT_FOR_DELIVERY"}' > /dev/null
R=$(curl -s -X PATCH $BASE/deliveries/$DELIVERY_ID/status -H "Authorization: Bearer $PARTNER_TOKEN" -H 'Content-Type: application/json' -d '{"status":"DELIVERED"}')
check "delivery status updates (TC-07)" '"status":"DELIVERED"' "$R"

# --- Tracking ---
R=$(curl -s $BASE/orders/$ORDER_ID -H "Authorization: Bearer $CUST_TOKEN")
check "customer tracks order (FR-12)" '"status":"DELIVERED"' "$R"

# --- Review ---
R=$(curl -s -X POST $BASE/reviews -H "Authorization: Bearer $CUST_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"order_id\":$ORDER_ID,\"rating\":5,\"comment\":\"Excellent!\"}")
check "review delivered order (FR-15)" '"review_id"' "$R"
R=$(curl -s -X POST $BASE/reviews -H "Authorization: Bearer $CUST_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"order_id\":$ORDER_ID,\"rating\":4}")
check "duplicate review rejected" 'already reviewed' "$R"

# --- RBAC ---
R=$(curl -s $BASE/users -H "Authorization: Bearer $CUST_TOKEN")
check "unauthorized admin access denied (TC-08)" 'Access denied' "$R"

# --- Logout ---
R=$(curl -s -X POST $BASE/auth/logout -H "Authorization: Bearer $CUST_TOKEN")
check "logout (FR-23)" 'Logged out' "$R"
R=$(curl -s $BASE/auth/me -H "Authorization: Bearer $CUST_TOKEN")
check "token invalidated after logout" 'Session expired' "$R"

echo
echo "RESULTS: $PASS passed, $FAIL failed"
exit $FAIL
