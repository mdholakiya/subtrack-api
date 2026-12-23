const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { pool, rateLimitSwitch, startServer, resetDb, createUser } = require('./helpers');

let api;
before(async () => { await resetDb(); api = await startServer(); });
after(async () => { await api.close(); await pool.end(); });

// ---- helmet ----
test('helmet adds security headers and hides Express', async () => {
  const r = await api.request('GET', '/health');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.ok(r.headers.get('strict-transport-security'));
  assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(r.headers.get('x-powered-by'), null);
});

test('security headers are also on error responses', async () => {
  const r = await api.request('GET', '/nope');
  assert.equal(r.status, 404);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
});

test('Swagger /docs still works with helmet (no inline scripts blocked)', async () => {
  const page = await api.request('GET', '/docs/');
  assert.equal(page.status, 200);
  const scripts = [...page.text.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)];
  assert.ok(scripts.length > 0);
  for (const [, attrs, body] of scripts) {
    assert.match(attrs, /src=/);          // every script is a file from our own server
    assert.equal(body.trim(), '');        // no inline code that CSP would block
  }
  const init = await api.request('GET', '/docs/swagger-ui-init.js');
  assert.equal(init.status, 200);
});

// ---- rate limit (switched on only in this file) ----
test('login: 10 tries allowed, the 11th gets 429', async () => {
  const user = await createUser(api.request); // made while the limit is off
  rateLimitSwitch.on = true;

  for (let i = 1; i <= 10; i++) {
    const r = await api.request('POST', '/auth/login', { body: { email: user.email, password: 'wrong-pass' } });
    assert.equal(r.status, 401, `try ${i}`);
    assert.ok(r.headers.get('ratelimit'), 'tells the client tries left');
  }

  const blocked = await api.request('POST', '/auth/login', { body: { email: user.email, password: 'wrong-pass' } });
  assert.equal(blocked.status, 429);
  assert.deepEqual(blocked.json, { error: 'Too many attempts, please try again later' });
  assert.ok(blocked.headers.get('retry-after'));

  // even the correct password is blocked now (a guesser can't keep going)
  const right = await api.request('POST', '/auth/login', { body: { email: user.email, password: user.password } });
  assert.equal(right.status, 429);
});

test('register shares the same /auth limit', async () => {
  const r = await api.request('POST', '/auth/register', {
    body: { name: 'X', email: 'new@example.com', password: 'Secret123!' },
  });
  assert.equal(r.status, 429);
});

test('other routes are not limited', async () => {
  assert.equal((await api.request('GET', '/plans')).status, 200);
  assert.equal((await api.request('GET', '/health')).status, 200);
  assert.equal((await api.request('GET', '/me')).status, 401); // normal answer, not 429
});
