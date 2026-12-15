require('dotenv').config();
const pool = require('../src/config/db');

(async () => {
  try {
    const { rows } = await pool.query('select count(*)::int as plans from plans');
    console.log('✅ Connected! Plans in DB:', rows[0].plans);
  } catch (err) {
    console.error('❌ DB connection failed:', err.message);
  } finally {
    await pool.end();
  }
})();
