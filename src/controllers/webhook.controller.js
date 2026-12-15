const crypto = require('crypto');
const pool = require('../config/db');

// statuses that give Pro access
// ("pending" = Razorpay is retrying a failed payment; keep access for now)
const PRO_STATUSES = ['active', 'pending'];
const KNOWN_STATUSES = ['created', 'authenticated', 'active', 'pending', 'halted',
                        'cancelled', 'completed', 'expired', 'paused'];

// Razorpay signs the raw body with our webhook secret (HMAC SHA256)
const isValidSignature = (rawBody, signature, secret) => {
  if (typeof signature !== 'string') return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

exports.handleWebhook = async (req, res) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return res.status(503).json({ error: 'Webhook is not set up yet' });

  // req.body is the raw bytes here (express.raw), needed for the signature check
  if (!Buffer.isBuffer(req.body) ||
      !isValidSignature(req.body, req.headers['x-razorpay-signature'], secret))
    return res.status(400).json({ error: 'Invalid signature' });

  let event;
  try { event = JSON.parse(req.body.toString('utf8')); }
  catch { return res.status(400).json({ error: 'Invalid JSON' }); }

  // we only handle subscription events; say "ok" to the rest so Razorpay doesn't retry
  const sub = event.payload?.subscription?.entity;
  if (!event.event?.startsWith('subscription.') || !sub?.id || !KNOWN_STATUSES.includes(sub.status))
    return res.json({ received: true, ignored: true });

  const eventTime = new Date((event.created_at || Date.now() / 1000) * 1000);
  const periodEnd = sub.current_end ? new Date(sub.current_end * 1000) : null;

  const client = await pool.connect();
  try {
    await client.query('begin');

    // 1. update the subscription (skip if this event is older than the last one we applied)
    const { rows } = await client.query(
      `update subscriptions
          set status = $1,
              current_period_end = coalesce($2, current_period_end),
              last_event_at = $3,
              updated_at = now()
        where razorpay_subscription_id = $4
          and (last_event_at is null or last_event_at <= $3)
        returning user_id`,
      [sub.status, periodEnd, eventTime, sub.id]
    );

    // 2. user is Pro if ANY of their subscriptions gives Pro access
    if (rows[0]) {
      await client.query(
        `update users set is_pro = exists (
           select 1 from subscriptions where user_id = $1 and status = any($2)
         ) where id = $1`,
        [rows[0].user_id, PRO_STATUSES]
      );
    }

    await client.query('commit');
    res.json({ received: true });
  } catch (err) {
    await client.query('rollback');
    throw err; // 500, so Razorpay will retry later
  } finally {
    client.release();
  }
};
