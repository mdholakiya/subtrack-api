const { z } = require('zod');

// trim + lowercase first, then check the email format
const email = z.string({ error: 'Valid email is required' })
  .trim().toLowerCase()
  .pipe(z.email({ error: 'Valid email is required' }));

exports.registerSchema = z.object({
  name: z.string({ error: 'Name is required' })
    .trim().min(1, 'Name is required').max(100, 'Name is too long'),
  email,
  password: z.string({ error: 'Password is required' })
    .min(8, 'Password must be at least 8 characters')
    // bcrypt only uses the first 72 bytes; anything longer would be silently ignored
    .refine((p) => Buffer.byteLength(p) <= 72, 'Password is too long (max 72 bytes)'),
});

exports.loginSchema = z.object({
  email,
  password: z.string({ error: 'Password is required' }).min(1, 'Password is required'),
});

exports.subscribeSchema = z.object({
  planId: z.number({ error: 'planId must be a number' })
    .int('planId must be a whole number')
    .positive('planId must be positive'),
});
