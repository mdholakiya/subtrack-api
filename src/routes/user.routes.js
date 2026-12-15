const router = require('express').Router();
const auth = require('../middleware/auth');
const pool = require('../config/db');

router.get('/me', auth, async (req, res) => {
  const { rows } = await pool.query(
    'select id, name, email, is_pro, created_at from users where id = $1',
    [req.user.id]
  );
  if (!rows[0]) return res.status(404).json({ error: 'User not found' });

  // latest real subscription (skip unpaid "created" ones)
  const { rows: subs } = await pool.query(
    `select s.razorpay_subscription_id as id, s.status, s.current_period_end,
            p.name as plan, p.interval
       from subscriptions s join plans p on p.id = s.plan_id
      where s.user_id = $1 and s.status <> 'created'
      order by s.created_at desc
      limit 1`,
    [req.user.id]
  );

  res.json({ user: rows[0], subscription: subs[0] || null });
});

module.exports = router;
