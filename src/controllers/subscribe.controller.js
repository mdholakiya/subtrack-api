const pool = require('../config/db');
const razorpay = require('../config/razorpay');

// Razorpay needs to know how many billing cycles to run
const TOTAL_COUNT = { month: 12, year: 5 };

exports.subscribe = async (req, res) => {
  if (!razorpay)
    return res.status(503).json({ error: 'Payments are not set up yet' });

  const { planId } = req.body; // already checked by validate(subscribeSchema)

  // 1. find the plan
  const { rows: planRows } = await pool.query(
    'select id, interval, razorpay_plan_id from plans where id = $1 and is_active = true',
    [planId]
  );
  const plan = planRows[0];
  if (!plan) return res.status(404).json({ error: 'Plan not found' });

  // 2. find the user
  const { rows: userRows } = await pool.query(
    'select id, is_pro from users where id = $1',
    [req.user.id]
  );
  const user = userRows[0];
  if (!user) return res.status(404).json({ error: 'User not found' });
  if (user.is_pro) return res.status(409).json({ error: 'You are already Pro' });

  // 3. create the subscription in Razorpay
  const sub = await razorpay.subscriptions.create({
    plan_id: plan.razorpay_plan_id,
    total_count: TOTAL_COUNT[plan.interval],
    customer_notify: 1,
    notes: { userId: user.id, planId: String(plan.id) },
  });

  // 4. save it so the webhook (Step 5) can find it
  await pool.query(
    `insert into subscriptions (user_id, plan_id, razorpay_subscription_id, status)
     values ($1, $2, $3, $4)`,
    [user.id, plan.id, sub.id, sub.status]
  );

  res.status(201).json({ subscriptionId: sub.id, paymentUrl: sub.short_url, status: sub.status });
};
