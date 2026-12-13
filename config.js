// Konfigurasi acara & denah kursi.
// Semua informasi diambil dari poster acara.

const EVENT = {
  title: 'NOBAR AMAL "The Sun Gazer"',
  movie: 'The Sun Gazer',
  tagline: 'Cinta Dari Langit',
  director: 'Jastis Arimba',
  venue: 'CGV fX Sudirman',
  studio: 'Auditorium Nobar',
  dateLabel: 'Sabtu, 26 Desember 2026',
  timeLabel: '09.30 WIB',
  startsAt: '2026-12-26T09:30:00+07:00',
  price: 100000,
  priceNote: 'Termasuk TIKET + DONASI PALESTINA',
  maxSeatsPerOrder: 10,
  organizers: ['Satu Umat', 'Silah Ukhuwah Majelis 70'],
  payment: {
    bank: 'Bank Muamalat Indonesia',
    bankCode: '147',
    accountNumber: '303 911 7070',
    accountName: 'Yayasan Satu Umat',
    qris: true,
  },
  contact: {
    whatsapp: '0811 1011 7070',
    whatsappIntl: '6281110117070',
    instagram: 'satu_umat',
    facebook: 'satuumat70',
  },
};

// Denah kursi sesuai gambar: layar di atas, urutan baris dari atas ke bawah
// J, H, G, F, E, D, C, B, A (tidak ada baris I).
// Baris J–B: kursi 3–17. Baris A: kursi 1–18.
const ROWS = ['J', 'H', 'G', 'F', 'E', 'D', 'C', 'B', 'A'];
const COLUMNS = 18;

function seatsInRow(row) {
  const from = row === 'A' ? 1 : 3;
  const to = row === 'A' ? 18 : 17;
  const list = [];
  for (let n = from; n <= to; n++) list.push(n);
  return list;
}

const LAYOUT = ROWS.map((row) => ({ row, seats: seatsInRow(row) }));
const ALL_SEATS = new Set(LAYOUT.flatMap((r) => r.seats.map((n) => `${r.row}${n}`)));

module.exports = { EVENT, LAYOUT, COLUMNS, ALL_SEATS };
