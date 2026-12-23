const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const {
  pool, startServer, resetDb, createUser, subscriptionEvent, sign, sendWebhook,
} = require('./helpers');

let api;
before(async () => { await resetDb(); api = await startServer(); });
after(async () => { await api.close(); await pool.end(); });

// a user with one unpaid subscription
async function userWithSubscription(planId = 1) {
  const u = await createUser(api.request);
  const r = await api.request('POST', '/subscribe', { token: u.token, body: { planId } });
  return { user: u, subId: r.json.subscriptionId };
}
const state = async (userId, subId) => ({
  isPro: (await pool.query('select is_pro from users where id = $1', [userId])).rows[0].is_pro,
  status: subId
    ? (await pool.query('select status from subscriptions where razorpay_subscription_id = $1', [subId])).rows[0].status
    : undefined,
});

test('rejects missing, wrong and tampered signatures without touching the DB', async () => {
  const { user, subId } = await userWithSubscription();
  const event = subscriptionEvent('subscription.activated', subId, 'active');
  const body = JSON.stringify(event);

  assert.equal((await sendWebhook(api.base, event, { signature: null })).status, 400);
  assert.equal((await sendWebhook(api.base, event, { signature: 'deadbeef' })).status, 400);
  const tampered = body.replace(subId, 'sub_someone_else');
  assert.equal((await sendWebhook(api.base, null, { raw: tampered, signature: sign(body) })).status, 400);

  assert.deepEqual(await state(user.id, subId), { isPro: false, status: 'created' });
});

test('signed but invalid JSON returns 400', async () => {
  const r = await sendWebhook(api.base, null, { raw: 'not json', signature: sign('not json') });
  assert.equal(r.status, 400);
});

test('webhook is disabled (503) when the secret is missing', async () => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  delete process.env.RAZORPAY_WEBHOOK_SECRET;
  try {
    const r = await sendWebhook(api.base, {}, { signature: 'x' });
    assert.equal(r.status, 503);
  } finally {
    process.env.RAZORPAY_WEBHOOK_SECRET = secret;
  }
});

test('authenticated is not Pro yet; activated makes the user Pro', async () => {
  const { user, subId } = await userWithSubscription();
  await sendWebhook(api.base, subscriptionEvent('subscription.authenticated', subId, 'authenticated'));
  assert.deepEqual(await state(user.id, subId), { isPro: false, status: 'authenticated' });

  const r = await sendWebhook(api.base, subscriptionEvent('subscription.activated', subId, 'active'));
  assert.equal(r.status, 200);
  assert.deepEqual(await state(user.id, subId), { isPro: true, status: 'active' });
});

test('Pro user sees the plan in /me and can open /pro/reports', async () => {
  const { user, subId } = await userWithSubscription();
  assert.equal((await api.request('GET', '/pro/reports', { token: user.token })).status, 403);

  await sendWebhook(api.base, subscriptionEvent('subscription.activated', subId, 'active'));

  const me = await api.request('GET', '/me', { token: user.token });
  assert.equal(me.json.user.is_pro, true);
  assert.equal(me.json.subscription.status, 'active');
  assert.equal(me.json.subscription.plan, 'Pro Monthly');

  const pro = await api.request('GET', '/pro/reports', { token: user.token });
  assert.equal(pro.status, 200);
  assert.ok(Array.isArray(pro.json.report.data));
  assert.equal((await api.request('GET', '/pro/reports')).status, 401);
});

test('the same event twice is safe', async () => {
  const { user, subId } = await userWithSubscription();
  const event = subscriptionEvent('subscription.activated', subId, 'active');
  assert.equal((await sendWebhook(api.base, event)).status, 200);
  assert.equal((await sendWebhook(api.base, event)).status, 200);
  assert.deepEqual(await state(user.id, subId), { isPro: true, status: 'active' });
});

test('charged moves the renewal date forward', async () => {
  const { subId } = await userWithSubscription();
  await sendWebhook(api.base, subscriptionEvent('subscription.activated', subId, 'active'));
  const newEnd = Math.floor(Date.now() / 1000) + 60 * 86400;
  await sendWebhook(api.base, subscriptionEvent('subscription.charged', subId, 'active', { currentEnd: newEnd }));
  const { rows } = await pool.query(
    'select current_period_end from subscriptions where razorpay_subscription_id = $1', [subId]);
  assert.equal(Math.round(rows[0].current_period_end.getTime() / 1000), newEnd);
});

test('pending keeps Pro; halted and cancelled remove it', async () => {
  const { user, subId } = await userWithSubscription();
  await sendWebhook(api.base, subscriptionEvent('subscription.activated', subId, 'active'));

  await sendWebhook(api.base, subscriptionEvent('subscription.pending', subId, 'pending'));
  assert.deepEqual(await state(user.id, subId), { isPro: true, status: 'pending' });

  await sendWebhook(api.base, subscriptionEvent('subscription.halted', subId, 'halted'));
  assert.deepEqual(await state(user.id, subId), { isPro: false, status: 'halted' });

  await sendWebhook(api.base, subscriptionEvent('subscription.activated', subId, 'active'));
  assert.equal((await state(user.id)).isPro, true);

  await sendWebhook(api.base, subscriptionEvent('subscription.cancelled', subId, 'cancelled'));
  assert.deepEqual(await state(user.id, subId), { isPro: false, status: 'cancelled' });
  assert.equal((await api.request('GET', '/pro/reports', { token: user.token })).status, 403);
});

test('an old event arriving late is ignored', async () => {
  const { user, subId } = await userWithSubscription();
  await sendWebhook(api.base, subscriptionEvent('subscription.activated', subId, 'active'));
  const old = subscriptionEvent('subscription.halted', subId, 'halted', { at: Math.floor(Date.now() / 1000) - 3600 });
  assert.equal((await sendWebhook(api.base, old)).status, 200);
  assert.deepEqual(await state(user.id, subId), { isPro: true, status: 'active' });
});

test('with two subscriptions, cancelling one keeps Pro', async () => {
  const { user, subId: first } = await userWithSubscription(1);
  await sendWebhook(api.base, subscriptionEvent('subscription.activated', first, 'active'));
  // user is Pro now, so add the second subscription row directly
  const second = 'sub_test_second_' + Date.now();
  await pool.query(
    "insert into subscriptions (user_id, plan_id, razorpay_subscription_id, status) values ($1, 2, $2, 'created')",
    [user.id, second]);
  await sendWebhook(api.base, subscriptionEvent('subscription.activated', second, 'active'));

  await sendWebhook(api.base, subscriptionEvent('subscription.cancelled', first, 'cancelled'));
  assert.equal((await state(user.id)).isPro, true);

  await sendWebhook(api.base, subscriptionEvent('subscription.cancelled', second, 'cancelled'));
  assert.equal((await state(user.id)).isPro, false);
});

test('unknown subscriptions, other events and unknown statuses are ignored with 200', async () => {
  const r1 = await sendWebhook(api.base, subscriptionEvent('subscription.activated', 'sub_unknown', 'active'));
  assert.equal(r1.status, 200);

  const r2 = await sendWebhook(api.base, { event: 'payment.captured', payload: { payment: { entity: { id: 'pay_1' } } } });
  assert.equal(r2.status, 200);
  assert.equal(r2.json.ignored, true);

  const { subId } = await userWithSubscription();
  const r3 = await sendWebhook(api.base, subscriptionEvent('subscription.updated', subId, 'weird_status'));
  assert.equal(r3.status, 200);
  assert.equal(r3.json.ignored, true);
});
