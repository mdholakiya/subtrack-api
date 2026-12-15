const Razorpay = require('razorpay');

// If keys are missing (e.g. KYC pending), export null so the app still runs
// and /subscribe can answer "payments not set up" instead of crashing.
const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET } = process.env;

module.exports = RAZORPAY_KEY_ID && RAZORPAY_KEY_SECRET
  ? new Razorpay({ key_id: RAZORPAY_KEY_ID, key_secret: RAZORPAY_KEY_SECRET })
  : null;
