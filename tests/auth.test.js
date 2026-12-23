const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { pool, startServer, resetDb, createUser } = require('./helpers');

let api;
before(async () => { await resetDb(); api = await startServer(); });
after(async () => { await api.close(); await pool.end(); });

test('register returns 201 with a token and no password hash', async () => {
  const r = await api.request('POST', '/auth/register', {
    body: { name: '  Asha  ', email: '  ASHA@Example.com ', password: 'Secret123!' },
  });
  assert.equal(r.status, 201);
  assert.ok(r.json.token);
  assert.equal(r.json.user.email, 'asha@example.com');
  assert.equal(r.json.user.name, 'Asha');
  assert.equal(r.json.user.is_pro, false);
  assert.ok(!r.text.includes('password_hash'));
});

test('password is stored as a bcrypt hash, not plain text', async () => {
  const u = await createUser(api.request);
  const { rows } = await pool.query('select password_hash from users where id = $1', [u.id]);
  assert.match(rows[0].password_hash, /^\$2[aby]\$10\$/);
  assert.notEqual(rows[0].password_hash, u.password);
});

test('register with the same email returns 409', async () => {
  const u = await createUser(api.request);
  const r = await api.request('POST', '/auth/register', {
    body: { name: 'Again', email: u.email.toUpperCase(), password: 'Secret123!' },
  });
  assert.equal(r.status, 409);
  assert.equal(r.json.error, 'Email already registered');
});

test('login works with messy email casing and spaces', async () => {
  const u = await createUser(api.request);
  const r = await api.request('POST', '/auth/login', {
    body: { email: ` ${u.email.toUpperCase()} `, password: u.password },
  });
  assert.equal(r.status, 200);
  assert.ok(r.json.token);
  assert.ok(!r.text.includes('password_hash'));
});

test('wrong password and unknown email give the same 401', async () => {
  const u = await createUser(api.request);
  const wrong = await api.request('POST', '/auth/login', { body: { email: u.email, password: 'WrongPass1' } });
  const unknown = await api.request('POST', '/auth/login', { body: { email: 'nobody@example.com', password: 'WrongPass1' } });
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.deepEqual(wrong.json, unknown.json);
});

test('/me returns the user with a valid token', async () => {
  const u = await createUser(api.request);
  const r = await api.request('GET', '/me', { token: u.token });
  assert.equal(r.status, 200);
  assert.equal(r.json.user.id, u.id);
  assert.equal(r.json.subscription, null);
});

test('/me rejects missing, fake, edited and non-Bearer tokens', async () => {
  const u = await createUser(api.request);
  assert.equal((await api.request('GET', '/me')).status, 401);
  assert.equal((await api.request('GET', '/me', { token: 'abc.def.ghi' })).status, 401);
  assert.equal((await api.request('GET', '/me', { token: u.token.slice(0, -2) + 'xx' })).status, 401);
  assert.equal((await api.request('GET', '/me', { headers: { Authorization: u.token } })).status, 401);
});
