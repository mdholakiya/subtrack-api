require('dotenv').config();

const required = ['DATABASE_URL', 'JWT_SECRET'];
const missing = required.filter((k) => !process.env[k]);
if (missing.length) {
  console.error('Missing in .env:', missing.join(', '));
  process.exit(1);
}

const keyId = process.env.RAZORPAY_KEY_ID;
if (!keyId || !process.env.RAZORPAY_KEY_SECRET)
  console.warn('⚠️  Razorpay keys missing: /subscribe is disabled until you add them.');
else if (!keyId.startsWith('rzp_test_'))
  console.warn('⚠️  RAZORPAY_KEY_ID is not a test key. Real money will be charged!');

if (!process.env.RAZORPAY_WEBHOOK_SECRET)
  console.warn('⚠️  RAZORPAY_WEBHOOK_SECRET missing: /webhook is disabled until you add it.');

const app = require('./app');

const PORT = process.env.PORT || 5000;
const server = app.listen(PORT, () => console.log(`Server running on port ${PORT}`));

// Docker sends SIGTERM when stopping the container: finish requests, close DB, then exit
const pool = require('./config/db');
const shutdown = (signal) => {
  console.log(`${signal} received, shutting down...`);
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref(); // force exit after 10s
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
