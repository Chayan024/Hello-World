// FR-13: persists notifications; a real email/SMS/push provider can hook in here.
const createNotification = async (conn, { userId, orderId = null, type = 'GENERAL', title, message }) => {
  await conn.query(
    'INSERT INTO notification (user_id, order_id, type, title, message) VALUES (?, ?, ?, ?, ?)',
    [userId, orderId, type, title, message]
  );
};

module.exports = { createNotification };
