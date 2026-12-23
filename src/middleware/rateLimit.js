const rateLimit = require('express-rate-limit');

// max 10 login/register tries per 15 minutes from one IP (stops password guessing)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8', // tells the client how many tries are left
  legacyHeaders: false,
  message: { error: 'Too many attempts, please try again later' },
});

module.exports = { authLimiter };
