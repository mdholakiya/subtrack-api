const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { pool, fakeRazorpay, startServer, resetDb, createUser } = require('./helpers');

let api;
before(async () => { await resetDb(); api = await startServer(); });
after(async () => { await api.close(); await pool.end(); });

const fields = (r) => r.json.details.map((d) => d.field).sort();

test('GET /health returns ok', async () => {
  const r = await api.request('GET', '/health');
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { status: 'ok' });
});

test('validation lists every problem at once', async () => {
  const r = await api.request('POST', '/auth/register', { body: { name: '', email: 'bad', password: 'short' } });
  assert.equal(r.status, 400);
  assert.equal(r.json.error, 'Validation failed');
  assert.deepEqual(fields(r), ['email', 'name', 'password']);

  const empty = await api.request('POST', '/auth/register', {});
  assert.deepEqual(fields(empty), ['email', 'name', 'password']);
});

test('wrong types and non-object bodies are rejected', async () => {
  const r = await api.request('POST', '/auth/register', { body: { name: 1, email: ['a@b.com'], password: 12345678 } });
  assert.equal(r.status, 400);
  assert.equal((await api.request('POST', '/auth/register', { raw: '[1,2,3]' })).status, 400);
});

test('passwords over 72 bytes are rejected (bcrypt limit)', async () => {
  const long = await api.request('POST', '/auth/register', { body: { name: 'A', email: 'a@b.com', password: 'x'.repeat(73) } });
  assert.equal(long.status, 400);
  const unicode = await api.request('POST', '/auth/register', { body: { name: 'A', email: 'a@b.com', password: 'é'.repeat(40) } });
  assert.equal(unicode.status, 400); // 40 characters but 80 bytes
});

test('extra fields like is_pro are ignored (mass assignment blocked)', async () => {
  const u = await createUser(api.request, { is_pro: true, id: '00000000-0000-0000-0000-000000000000' });
  assert.equal(u.is_pro, false);
  assert.notEqual(u.id, '00000000-0000-0000-0000-000000000000');
  const { rows } = await pool.query('select is_pro from users where id = $1', [u.id]);
  assert.equal(rows[0].is_pro, false);
});

test('broken JSON returns 400', async () => {
  const r = await api.request('POST', '/auth/login', { raw: '{"email": ' });
  assert.equal(r.status, 400);
  assert.equal(r.json.error, 'Invalid JSON body');
});

test('body over 100kb returns 413', async () => {
  const r = await api.request('POST', '/auth/register', { raw: JSON.stringify({ name: 'x'.repeat(200 * 1024) }) });
  assert.equal(r.status, 413);
});

test('unknown routes return JSON 404', async () => {
  const r = await api.request('GET', '/nope');
  assert.equal(r.status, 404);
  assert.equal(r.json.error, 'Route not found: GET /nope');
});

test('unexpected errors return a safe 500 without internal details', async () => {
  const u = await createUser(api.request);
  fakeRazorpay.mode = 'crash';
  const original = console.error;
  console.error = () => {}; // keep the expected error out of the test output
  try {
    const r = await api.request('POST', '/subscribe', { token: u.token, body: { planId: 1 } });
    assert.equal(r.status, 500);
    assert.deepEqual(r.json, { error: 'Something went wrong' });
    assert.ok(!r.text.includes('INTERNAL_SECRET_DETAIL'));
  } finally {
    console.error = original;
    fakeRazorpay.mode = 'ok';
  }
});

test('Swagger docs are served at /docs and /docs.json', async () => {
  const page = await fetch(`${api.base}/docs/`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /swagger-ui/);

  const spec = await api.request('GET', '/docs.json');
  assert.equal(spec.status, 200);
  assert.equal(spec.json.info.title, 'SubTrack SaaS API');
  assert.ok(spec.json.paths['/subscribe']);
});
