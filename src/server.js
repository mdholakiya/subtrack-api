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
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
