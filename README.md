# NOBAR-AMAL-YSU-Sabtu-26-des-2026

Aplikasi pemesanan tiket acara **Nobar Amal film "The Sun Gazer"** di **CGV fX Sudirman**,
**Sabtu, 26 Desember 2026 pukul 09.30 WIB**. Harga **Rp 100.000 / kursi** (termasuk tiket + donasi Palestina).

Alur pemesanan dibuat mirip pemesanan tiket bioskop online:

1. **Data Pemesan** (`/`) – info film & acara dari poster, lalu pemesan mengisi **nama** dan **nomor WhatsApp**.
2. **Pilih Kursi** (`/pilih-kursi`) – denah kursi sesuai gambar denah (SCREEN/STAGE di atas,
   baris J–B kursi 3–17, baris A kursi 1–18, total **138 kursi**). Nomor kursi bisa diklik langsung.
   Kursi yang sudah dipesan berwarna abu muda dan **tidak bisa diklik**. Status kursi diperbarui otomatis tiap 5 detik.
3. **Pemesanan Berhasil** (`/berhasil?kode=...`) – notifikasi berhasil, kode pemesanan, daftar kursi, total,
   instruksi transfer (Bank Muamalat 303 911 7070 a.n. Yayasan Satu Umat) dan tombol konfirmasi via WhatsApp panitia.

**Dashboard Admin** (`/admin`) – hanya bisa diakses dengan password admin:

- Ringkasan: kursi terpesan / sisa, jumlah pemesanan, kursi lunas, potensi dana & dana diterima.
- Peta kursi terisi (oranye = menunggu pembayaran, hijau = lunas).
- Tabel laporan pemesanan dengan pencarian (nama, WA, kode, kursi) dan filter status.
- Aksi: **Tandai Lunas**, **Batal Lunas**, **Batalkan** (kursi dilepas dan bisa dipesan orang lain).
- **Unduh CSV** (bisa dibuka di Excel / Google Sheets).

## Teknologi

- Node.js **≥ 22.13** + Express (satu-satunya dependensi).
- Database SQLite bawaan Node (`node:sqlite`), file di `data/nobar.db` — tanpa instalasi database terpisah.
- Frontend HTML/CSS/JS biasa (tanpa build step), responsif untuk HP.

Kursi tidak bisa dipesan ganda: setiap kursi adalah `PRIMARY KEY` di tabel `booked_seats` dan pemesanan
dijalankan dalam satu transaksi. Bila dua orang memesan kursi yang sama bersamaan, hanya satu yang berhasil;
yang lain mendapat pesan bahwa kursi baru saja dipesan dan denahnya diperbarui.

## Menjalankan secara lokal

```bash
npm install
```

```bash
ADMIN_PASSWORD='password-admin-yang-kuat' npm start
```

Buka http://localhost:3000 (pemesan) dan http://localhost:3000/admin (admin).
Jika `ADMIN_PASSWORD` tidak di-set, password sementara acak akan dicetak di console saat server start.

Variabel lingkungan (lihat `.env.example`):

| Variabel | Keterangan | Default |
|---|---|---|
| `PORT` | Port server | `3000` |
| `ADMIN_PASSWORD` | Password dashboard admin | acak (dicetak di console) |
| `DATA_DIR` | Folder file database SQLite | `./data` |

## Tes

```bash
npm test
```

Tes mencakup: denah 138 kursi, validasi nama/WA, pemesanan & penolakan kursi ganda, pemesanan
bersamaan pada kursi yang sama, batas maksimal kursi, proteksi dashboard admin, pembatalan yang melepas kursi, dan ekspor CSV.

## Struktur

```
config.js            Info acara (dari poster) & denah kursi
db.js                Skema database SQLite
server.js            API + server halaman
public/
  index.html         Beranda + form data pemesan
  pilih-kursi.html   Denah & pemilihan kursi
  berhasil.html      Notifikasi pemesanan berhasil
  admin.html         Dashboard admin
  css/style.css
  js/common.js       Utilitas bersama + pembuat denah kursi
  js/seats.js        Logika halaman pilih kursi
  js/admin.js        Logika dashboard admin
  img/               Poster & gambar denah asli
test/api.test.js     Tes otomatis
```

## Catatan sebelum dipakai

- Belum di-deploy ke mana pun. Untuk produksi, jalankan di server yang menyimpan folder `data/` secara permanen
  (VPS / layanan dengan persistent disk), gunakan HTTPS, dan set `ADMIN_PASSWORD` yang kuat.
- Sesi login admin disimpan di memori: restart server berarti admin perlu login ulang.
- Mengubah harga, maksimal kursi per pemesanan, atau info acara cukup di `config.js`.
