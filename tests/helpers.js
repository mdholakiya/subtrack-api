const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
require('dotenv').config({ quiet: true });

// ---- safety lock: tests only ever use TEST_DATABASE_URL ----
if (!process.env.TEST_DATABASE_URL) {
  console.error('TEST_DATABASE_URL is not set. Tests refuse to run (they would delete data).');
  process.exit(1);
}
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.DATABASE_SSL = process.env.TEST_DATABASE_SSL || 'false';
process.env.JWT_SECRET = 'test_jwt_secret_that_is_long_enough_123456';
process.env.RAZORPAY_WEBHOOK_SECRET = 'test_webhook_secret';

// ---- fake Razorpay (no real keys, no network) ----
const fakeRazorpay = {
  calls: [],
  mode: 'ok', // 'ok' | 'razorpay-error' | 'crash'
  subscriptions: {
    create: async (args) => {
      fakeRazorpay.calls.push(args);
      if (fakeRazorpay.mode === 'razorpay-error')
        throw { statusCode: 400, error: { description: 'The id provided does not exist' } };
      if (fakeRazorpay.mode === 'crash') throw new Error('INTERNAL_SECRET_DETAIL');
      const id = `sub_test_${crypto.randomUUID()}`;
      return { id, status: 'created', short_url: `https://rzp.io/i/${id}` };
    },
  },
};
const rzpPath = require.resolve('../src/config/razorpay');
require.cache[rzpPath] = { id: rzpPath, filename: rzpPath, loaded: true, exports: fakeRazorpay };

// ---- rate limit switch: off by default, so normal tests aren't blocked ----
const rlPath = require.resolve('../src/middleware/rateLimit');
const realLimiter = require(rlPath).authLimiter;
const rateLimitSwitch = { on: false };
require.cache[rlPath].exports = {
  authLimiter: (req, res, next) => (rateLimitSwitch.on ? realLimiter(req, res, next) : next()),
};

const app = require('../src/app');
const pool = require('../src/config/db');

// ---- start the app on a free port ----
async function startServer() {
  const server = await new Promise((ok) => { const s = app.listen(0, () => ok(s)); });
  const base = `http://localhost:${server.address().port}`;

  const request = async (method, url, { body, raw, token, headers = {} } = {}) => {
    const h = { 'Content-Type': 'application/json', ...headers };
    if (token) h.Authorization = `Bearer ${token}`;
    const res = await fetch(base + url, {
      method, headers: h,
      body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch { json = null; }
    return { status: res.status, json, text, headers: res.headers };
  };

  return { server, base, request, close: () => new Promise((ok) => server.close(ok)) };
}

// ---- fresh test database: create tables, empty users/subscriptions ----
async function resetDb() {
  await pool.query(fs.readFileSync(path.join(__dirname, '../db/schema.sql'), 'utf8'));
  await pool.query('truncate subscriptions, users restart identity cascade');
  fakeRazorpay.calls.length = 0;
  fakeRazorpay.mode = 'ok';
}

// ---- make a user and return its token ----
let counter = 0;
async function createUser(request, overrides = {}) {
  const email = `user${++counter}_${Date.now()}@example.com`;
  const r = await request('POST', '/auth/register', {
    body: { name: 'Test User', email, password: 'Secret123!', ...overrides },
  });
  return { ...r.json.user, token: r.json.token, email, password: 'Secret123!' };
}

// ---- build and send a signed webhook, like Razorpay does ----
let clock = Math.floor(Date.now() / 1000);
function subscriptionEvent(type, subId, status, { at, currentEnd } = {}) {
  return {
    event: type,
    created_at: at ?? ++clock,
    payload: { subscription: { entity: { id: subId, status, current_end: currentEnd ?? clock + 30 * 86400 } } },
  };
}
const sign = (body) =>
  crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(body).digest('hex');

// signature: undefined = sign correctly, null = send no signature, string = send this one
async function sendWebhook(base, event, { signature, raw } = {}) {
  const body = raw ?? JSON.stringify(event);
  const headers = { 'Content-Type': 'application/json' };
  const sig = signature === undefined ? sign(body) : signature;
  if (sig !== null) headers['X-Razorpay-Signature'] = sig;
  const res = await fetch(`${base}/webhook`, { method: 'POST', headers, body });
  return { status: res.status, json: await res.json().catch(() => null) };
}

module.exports = {
  app, pool, fakeRazorpay, rateLimitSwitch, startServer, resetDb, createUser, subscriptionEvent, sign, sendWebhook,
};
