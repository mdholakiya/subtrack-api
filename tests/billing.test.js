const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { pool, fakeRazorpay, startServer, resetDb, createUser } = require('./helpers');

let api;
before(async () => { await resetDb(); api = await startServer(); });
after(async () => { await api.close(); await pool.end(); });
beforeEach(() => { fakeRazorpay.mode = 'ok'; });

test('GET /plans lists active plans in INR and hides the Razorpay plan id', async () => {
  const r = await api.request('GET', '/plans');
  assert.equal(r.status, 200);
  assert.equal(r.json.plans.length, 2);
  assert.deepEqual(r.json.plans.map((p) => [p.interval, p.amount, p.currency]),
    [['month', 49900, 'inr'], ['year', 499900, 'inr']]);
  assert.ok(!r.text.includes('razorpay_plan_id'));
});

test('subscribe needs a login', async () => {
  const r = await api.request('POST', '/subscribe', { body: { planId: 1 } });
  assert.equal(r.status, 401);
});

test('subscribe rejects bad planId without calling Razorpay', async () => {
  const u = await createUser(api.request);
  const before = fakeRazorpay.calls.length;
  for (const body of [{}, { planId: '1' }, { planId: 1.5 }, { planId: 0 }, { planId: -1 }]) {
    const r = await api.request('POST', '/subscribe', { token: u.token, body });
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.equal(r.json.details[0].field, 'planId');
  }
  assert.equal(fakeRazorpay.calls.length, before);
});

test('subscribe to a missing plan returns 404', async () => {
  const u = await createUser(api.request);
  const r = await api.request('POST', '/subscribe', { token: u.token, body: { planId: 9999 } });
  assert.equal(r.status, 404);
});

test('subscribe monthly creates a Razorpay subscription and saves a row', async () => {
  const u = await createUser(api.request);
  const r = await api.request('POST', '/subscribe', { token: u.token, body: { planId: 1 } });
  assert.equal(r.status, 201);
  assert.match(r.json.paymentUrl, /^https:\/\/rzp\.io\//);
  assert.equal(r.json.status, 'created');

  const call = fakeRazorpay.calls.at(-1);
  assert.equal(call.plan_id, 'plan_REPLACE_MONTHLY');
  assert.equal(call.total_count, 12);
  assert.deepEqual(call.notes, { userId: u.id, planId: '1' });

  const { rows } = await pool.query(
    'select user_id, plan_id, status from subscriptions where razorpay_subscription_id = $1',
    [r.json.subscriptionId]
  );
  assert.deepEqual(rows[0], { user_id: u.id, plan_id: 1, status: 'created' });
});

test('subscribe yearly sends total_count 5', async () => {
  const u = await createUser(api.request);
  const r = await api.request('POST', '/subscribe', { token: u.token, body: { planId: 2 } });
  assert.equal(r.status, 201);
  assert.equal(fakeRazorpay.calls.at(-1).total_count, 5);
});

test('Razorpay error returns 502 and saves nothing', async () => {
  const u = await createUser(api.request);
  fakeRazorpay.mode = 'razorpay-error';
  const original = console.error;
  console.error = () => {}; // keep the expected error out of the test output
  let r;
  try {
    r = await api.request('POST', '/subscribe', { token: u.token, body: { planId: 1 } });
  } finally {
    console.error = original;
  }
  assert.equal(r.status, 502);
  const { rows } = await pool.query('select count(*)::int as c from subscriptions where user_id = $1', [u.id]);
  assert.equal(rows[0].c, 0);
});

test('a Pro user cannot subscribe again (409)', async () => {
  const u = await createUser(api.request);
  await pool.query('update users set is_pro = true where id = $1', [u.id]);
  const before = fakeRazorpay.calls.length;
  const r = await api.request('POST', '/subscribe', { token: u.token, body: { planId: 1 } });
  assert.equal(r.status, 409);
  assert.equal(fakeRazorpay.calls.length, before);
});
