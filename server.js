const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const db = require('./db');
const { EVENT, LAYOUT, COLUMNS, ALL_SEATS } = require('./config');

const PORT = Number(process.env.PORT) || 3000;
let ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
if (!ADMIN_PASSWORD) {
  ADMIN_PASSWORD = crypto.randomBytes(9).toString('base64url');
  console.warn(`[!] ADMIN_PASSWORD belum di-set. Password admin sementara: ${ADMIN_PASSWORD}`);
}

const STATUS = {
  PENDING: 'MENUNGGU_PEMBAYARAN',
  PAID: 'LUNAS',
  CANCELLED: 'DIBATALKAN',
};

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '20kb' }));
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'DENY');
  res.set('Referrer-Policy', 'same-origin');
  next();
});

// ---------- Helper ----------
function normalizeWhatsapp(input) {
  let digits = String(input || '').replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  digits = digits.replace(/\D/g, '');
  if (digits.startsWith('0')) digits = '62' + digits.slice(1);
  else if (digits.startsWith('8')) digits = '62' + digits;
  if (!/^628\d{7,12}$/.test(digits)) return null;
  return digits;
}

function cleanName(input) {
  const name = String(input || '').replace(/\s+/g, ' ').trim();
  if (name.length < 2 || name.length > 80) return null;
  return name;
}

function newBookingCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  const bytes = crypto.randomBytes(6);
  for (const b of bytes) code += alphabet[b % alphabet.length];
  return `SG-${code}`;
}

function seatSort(a, b) {
  const ra = LAYOUT.findIndex((r) => r.row === a[0]);
  const rb = LAYOUT.findIndex((r) => r.row === b[0]);
  return rb - ra || Number(a.slice(1)) - Number(b.slice(1));
}

function bookingView(b) {
  return {
    id: b.id,
    code: b.code,
    name: b.name,
    whatsapp: b.whatsapp,
    seats: b.seats.split(',').sort(seatSort),
    seatCount: b.seat_count,
    total: b.total,
    status: b.status,
    createdAt: b.created_at,
    updatedAt: b.updated_at,
  };
}

// ---------- API publik ----------
app.get('/api/event', (req, res) => {
  res.json({ event: EVENT, layout: LAYOUT, columns: COLUMNS, totalSeats: ALL_SEATS.size });
});

app.get('/api/seats', (req, res) => {
  const booked = db.prepare('SELECT seat FROM booked_seats').all().map((r) => r.seat);
  res.set('Cache-Control', 'no-store');
  res.json({ booked, totalSeats: ALL_SEATS.size });
});

// Langkah 1: pemesan mengisi nama & nomor WhatsApp.
app.post('/api/customers', (req, res) => {
  const name = cleanName(req.body?.name);
  const whatsapp = normalizeWhatsapp(req.body?.whatsapp);
  if (!name) return res.status(400).json({ error: 'Nama wajib diisi (2–80 karakter).' });
  if (!whatsapp) {
    return res.status(400).json({ error: 'Nomor WhatsApp tidak valid. Contoh: 0812 3456 7890' });
  }
  const token = crypto.randomBytes(24).toString('base64url');
  db.prepare('INSERT INTO customers (token, name, whatsapp) VALUES (?, ?, ?)').run(token, name, whatsapp);
  res.status(201).json({ token, name, whatsapp });
});

function findCustomer(token) {
  if (typeof token !== 'string' || token.length < 10) return null;
  return db.prepare('SELECT * FROM customers WHERE token = ?').get(token) || null;
}

app.get('/api/customers/me', (req, res) => {
  const customer = findCustomer(req.get('X-Customer-Token'));
  if (!customer) return res.status(401).json({ error: 'Silakan isi data pemesan terlebih dahulu.' });
  res.json({ name: customer.name, whatsapp: customer.whatsapp });
});

// Langkah 2: memesan kursi. Dijalankan dalam satu transaksi agar kursi
// tidak bisa dipesan dua kali.
app.post('/api/bookings', (req, res) => {
  const customer = findCustomer(req.get('X-Customer-Token'));
  if (!customer) return res.status(401).json({ error: 'Silakan isi data pemesan terlebih dahulu.' });

  const seats = [...new Set(Array.isArray(req.body?.seats) ? req.body.seats.map(String) : [])];
  if (seats.length === 0) return res.status(400).json({ error: 'Pilih minimal 1 kursi.' });
  if (seats.length > EVENT.maxSeatsPerOrder) {
    return res.status(400).json({ error: `Maksimal ${EVENT.maxSeatsPerOrder} kursi per pemesanan.` });
  }
  const invalid = seats.filter((s) => !ALL_SEATS.has(s));
  if (invalid.length) return res.status(400).json({ error: `Kursi tidak dikenal: ${invalid.join(', ')}` });

  const isTaken = db.prepare('SELECT 1 FROM booked_seats WHERE seat = ?');
  const insertBooking = db.prepare(
    'INSERT INTO bookings (code, customer_id, name, whatsapp, seats, seat_count, total) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  const insertSeat = db.prepare('INSERT INTO booked_seats (seat, booking_id) VALUES (?, ?)');

  db.exec('BEGIN IMMEDIATE');
  try {
    const taken = seats.filter((s) => isTaken.get(s));
    if (taken.length) {
      db.exec('ROLLBACK');
      return res.status(409).json({
        error: `Maaf, kursi ${taken.sort(seatSort).join(', ')} baru saja dipesan orang lain. Silakan pilih kursi lain.`,
        taken,
      });
    }
    let code;
    do code = newBookingCode();
    while (db.prepare('SELECT 1 FROM bookings WHERE code = ?').get(code));

    const result = insertBooking.run(
      code,
      customer.id,
      customer.name,
      customer.whatsapp,
      [...seats].sort(seatSort).join(','),
      seats.length,
      seats.length * EVENT.price
    );
    for (const seat of seats) insertSeat.run(seat, result.lastInsertRowid);
    db.exec('COMMIT');

    const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json({ booking: bookingView(booking) });
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    console.error(err);
    res.status(500).json({ error: 'Terjadi kesalahan, silakan coba lagi.' });
  }
});

// Halaman sukses: hanya pemilik token yang dapat melihat detail pemesanannya.
app.get('/api/bookings/:code', (req, res) => {
  const customer = findCustomer(req.get('X-Customer-Token'));
  const booking = db.prepare('SELECT * FROM bookings WHERE code = ?').get(req.params.code);
  if (!customer || !booking || booking.customer_id !== customer.id) {
    return res.status(404).json({ error: 'Pemesanan tidak ditemukan.' });
  }
  res.json({ booking: bookingView(booking) });
});

// ---------- Admin ----------
const adminSessions = new Map(); // token -> expiresAt
const SESSION_TTL = 12 * 60 * 60 * 1000;
const loginAttempts = new Map(); // ip -> { count, resetAt }

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function isAdmin(req) {
  const token = parseCookies(req.headers.cookie).admin_session;
  const exp = token && adminSessions.get(token);
  if (!exp) return false;
  if (exp < Date.now()) {
    adminSessions.delete(token);
    return false;
  }
  return true;
}

function requireAdmin(req, res, next) {
  if (!isAdmin(req)) return res.status(401).json({ error: 'Akses khusus admin. Silakan login.' });
  next();
}

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

app.post('/api/admin/login', (req, res) => {
  const ip = req.ip;
  const now = Date.now();
  const attempt = loginAttempts.get(ip) || { count: 0, resetAt: now + 15 * 60 * 1000 };
  if (attempt.resetAt < now) Object.assign(attempt, { count: 0, resetAt: now + 15 * 60 * 1000 });
  if (attempt.count >= 10) {
    return res.status(429).json({ error: 'Terlalu banyak percobaan. Coba lagi 15 menit lagi.' });
  }
  if (!safeEqual(req.body?.password || '', ADMIN_PASSWORD)) {
    attempt.count++;
    loginAttempts.set(ip, attempt);
    return res.status(401).json({ error: 'Password salah.' });
  }
  loginAttempts.delete(ip);
  const token = crypto.randomBytes(32).toString('base64url');
  adminSessions.set(token, now + SESSION_TTL);
  const secure = req.secure || req.get('X-Forwarded-Proto') === 'https' ? '; Secure' : '';
  res.set(
    'Set-Cookie',
    `admin_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL / 1000}${secure}`
  );
  res.json({ ok: true });
});

app.post('/api/admin/logout', (req, res) => {
  adminSessions.delete(parseCookies(req.headers.cookie).admin_session);
  res.set('Set-Cookie', 'admin_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
  res.json({ ok: true });
});

app.get('/api/admin/me', (req, res) => res.json({ admin: isAdmin(req) }));

function allBookings() {
  return db.prepare('SELECT * FROM bookings ORDER BY id DESC').all();
}

app.get('/api/admin/bookings', requireAdmin, (req, res) => {
  const rows = allBookings();
  const bookings = rows.map(bookingView);
  const active = bookings.filter((b) => b.status !== STATUS.CANCELLED);
  const paid = bookings.filter((b) => b.status === STATUS.PAID);
  res.set('Cache-Control', 'no-store');
  res.json({
    bookings,
    summary: {
      totalSeats: ALL_SEATS.size,
      seatsBooked: active.reduce((n, b) => n + b.seatCount, 0),
      seatsPaid: paid.reduce((n, b) => n + b.seatCount, 0),
      bookingsActive: active.length,
      bookingsPaid: paid.length,
      revenueExpected: active.reduce((n, b) => n + b.total, 0),
      revenuePaid: paid.reduce((n, b) => n + b.total, 0),
    },
  });
});

app.patch('/api/admin/bookings/:id', requireAdmin, (req, res) => {
  const status = req.body?.status;
  const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(Number(req.params.id));
  if (!booking) return res.status(404).json({ error: 'Pemesanan tidak ditemukan.' });
  if (booking.status === STATUS.CANCELLED) {
    return res.status(400).json({ error: 'Pemesanan yang sudah dibatalkan tidak dapat diubah.' });
  }
  if (![STATUS.PENDING, STATUS.PAID, STATUS.CANCELLED].includes(status)) {
    return res.status(400).json({ error: 'Status tidak valid.' });
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare("UPDATE bookings SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, booking.id);
    // Pembatalan melepaskan kursi agar bisa dipesan orang lain.
    if (status === STATUS.CANCELLED) db.prepare('DELETE FROM booked_seats WHERE booking_id = ?').run(booking.id);
    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    console.error(err);
    return res.status(500).json({ error: 'Gagal memperbarui status.' });
  }
  res.json({ ok: true });
});

app.get('/api/admin/export.csv', requireAdmin, (req, res) => {
  const esc = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@]/.test(s)) s = `'${s}`; // cegah formula injection di Excel
    return `"${s.replace(/"/g, '""')}"`;
  };
  const lines = [['No', 'Kode', 'Nama', 'WhatsApp', 'Kursi', 'Jumlah', 'Total (Rp)', 'Status', 'Waktu Pesan (UTC)']];
  allBookings()
    .map(bookingView)
    .reverse()
    .forEach((b, i) =>
      lines.push([i + 1, b.code, b.name, b.whatsapp, b.seats.join(' '), b.seatCount, b.total, b.status, b.createdAt])
    );
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="laporan-pemesanan-nobar.csv"');
  res.send('﻿' + lines.map((l) => l.map(esc).join(',')).join('\r\n'));
});

// ---------- Halaman ----------
const pub = path.join(__dirname, 'public');
app.use(express.static(pub, { extensions: ['html'] }));
app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint tidak ditemukan.' }));
app.use((req, res) => res.status(404).sendFile(path.join(pub, 'index.html')));

if (require.main === module) {
  app.listen(PORT, () => console.log(`Nobar Amal berjalan di http://localhost:${PORT}`));
}

module.exports = app;
