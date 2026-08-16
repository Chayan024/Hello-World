require('dotenv').config();
const app = require('./app');
const pool = require('./config/db');

const PORT = Number(process.env.PORT || 4000);

pool
  .query('SELECT 1')
  .then(() => {
    app.listen(PORT, () => console.log(`Food Ordering API listening on port ${PORT}`));
  })
  .catch((err) => {
    console.error('Failed to connect to database:', err.message);
    process.exit(1);
  });
