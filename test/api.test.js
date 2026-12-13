const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'nobar-test-'));
process.env.ADMIN_PASSWORD = 'rahasia-test';
const app = require('../server');

let base, server;
test.before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

async function call(url, { method = 'GET', body, token, cookie } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['X-Customer-Token'] = token;
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(base + url, { method, headers, body: body && JSON.stringify(body) });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, body: json, headers: res.headers };
}

async function register(name = 'Budi', whatsapp = '0812-3456-7890') {
  const r = await call('/api/customers', { method: 'POST', body: { name, whatsapp } });
  assert.strictEqual(r.status, 201);
  return r.body.token;
}

test('denah kursi: 138 kursi, baris A 1–18, baris lain 3–17', async () => {
  const r = await call('/api/event');
  assert.strictEqual(r.body.totalSeats, 138);
  const A = r.body.layout.find((x) => x.row === 'A');
  const J = r.body.layout.find((x) => x.row === 'J');
  assert.deepStrictEqual([A.seats[0], A.seats.at(-1)], [1, 18]);
  assert.deepStrictEqual([J.seats[0], J.seats.at(-1)], [3, 17]);
  assert.ok(!r.body.layout.some((x) => x.row === 'I'));
});

test('validasi data pemesan', async () => {
  assert.strictEqual((await call('/api/customers', { method: 'POST', body: { name: '', whatsapp: '08123456789' } })).status, 400);
  assert.strictEqual((await call('/api/customers', { method: 'POST', body: { name: 'Ani', whatsapp: '12345' } })).status, 400);
  const ok = await call('/api/customers', { method: 'POST', body: { name: 'Ani', whatsapp: '+62 812 3456 7890' } });
  assert.strictEqual(ok.body.whatsapp, '6281234567890');
});

test('tidak bisa memesan tanpa data pemesan', async () => {
  const r = await call('/api/bookings', { method: 'POST', body: { seats: ['A1'] } });
  assert.strictEqual(r.status, 401);
});

test('alur pemesanan & kursi tidak bisa dipesan dua kali', async () => {
  const t1 = await register('Budi');
  const t2 = await register('Siti', '081298765432');

  const r1 = await call('/api/bookings', { method: 'POST', token: t1, body: { seats: ['E10', 'E9'] } });
  assert.strictEqual(r1.status, 201);
  assert.deepStrictEqual(r1.body.booking.seats, ['E9', 'E10']);
  assert.strictEqual(r1.body.booking.total, 200000);
  assert.match(r1.body.booking.code, /^SG-[A-Z0-9]{6}$/);

  const seats = await call('/api/seats');
  assert.ok(seats.body.booked.includes('E9') && seats.body.booked.includes('E10'));

  const r2 = await call('/api/bookings', { method: 'POST', token: t2, body: { seats: ['E10', 'E11'] } });
  assert.strictEqual(r2.status, 409);
  assert.deepStrictEqual(r2.body.taken, ['E10']);
  // E11 tidak ikut terpesan karena transaksi dibatalkan
  assert.ok(!(await call('/api/seats')).body.booked.includes('E11'));

  // Halaman sukses hanya untuk pemilik
  const code = r1.body.booking.code;
  assert.strictEqual((await call(`/api/bookings/${code}`, { token: t1 })).status, 200);
  assert.strictEqual((await call(`/api/bookings/${code}`, { token: t2 })).status, 404);
});

test('kursi tidak valid & batas maksimal', async () => {
  const t = await register();
  assert.strictEqual((await call('/api/bookings', { method: 'POST', token: t, body: { seats: ['J1'] } })).status, 400);
  assert.strictEqual((await call('/api/bookings', { method: 'POST', token: t, body: { seats: ['I5'] } })).status, 400);
  const many = Array.from({ length: 11 }, (_, i) => `B${i + 3}`);
  assert.strictEqual((await call('/api/bookings', { method: 'POST', token: t, body: { seats: many } })).status, 400);
});

test('pemesanan bersamaan pada kursi yang sama: hanya satu berhasil', async () => {
  const tokens = await Promise.all(Array.from({ length: 8 }, (_, i) => register(`User ${i}`, `0813000000${i}0`)));
  const results = await Promise.all(
    tokens.map((token) => call('/api/bookings', { method: 'POST', token, body: { seats: ['A18'] } }))
  );
  assert.strictEqual(results.filter((r) => r.status === 201).length, 1);
  assert.strictEqual(results.filter((r) => r.status === 409).length, 7);
});

test('dashboard admin terlindungi & pembatalan melepas kursi', async () => {
  assert.strictEqual((await call('/api/admin/bookings')).status, 401);
  assert.strictEqual((await call('/api/admin/export.csv')).status, 401);
  assert.strictEqual((await call('/api/admin/login', { method: 'POST', body: { password: 'salah' } })).status, 401);

  const login = await call('/api/admin/login', { method: 'POST', body: { password: 'rahasia-test' } });
  assert.strictEqual(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];

  const list = await call('/api/admin/bookings', { cookie });
  assert.strictEqual(list.status, 200);
  assert.ok(list.body.bookings.length >= 2);
  assert.strictEqual(list.body.summary.seatsBooked, 3); // E9, E10, A18

  const target = list.body.bookings.find((b) => b.seats.includes('E9'));
  assert.strictEqual((await call(`/api/admin/bookings/${target.id}`, { method: 'PATCH', cookie, body: { status: 'LUNAS' } })).status, 200);
  let s = (await call('/api/admin/bookings', { cookie })).body.summary;
  assert.strictEqual(s.revenuePaid, 200000);

  assert.strictEqual((await call(`/api/admin/bookings/${target.id}`, { method: 'PATCH', cookie, body: { status: 'DIBATALKAN' } })).status, 200);
  assert.ok(!(await call('/api/seats')).body.booked.includes('E9'));
  const after = (await call('/api/admin/bookings', { cookie })).body;
  assert.deepStrictEqual(after.bookings.find((b) => b.id === target.id).seats, ['E9', 'E10']);
  assert.strictEqual(after.summary.seatsBooked, 1);

  const csv = await call('/api/admin/export.csv', { cookie });
  assert.strictEqual(csv.status, 200);
  assert.match(csv.body, /Kode/);

  await call('/api/admin/logout', { method: 'POST', cookie });
  assert.strictEqual((await call('/api/admin/bookings', { cookie })).status, 401);
});
