/* Utilitas bersama untuk semua halaman. */
const TOKEN_KEY = 'nobar_customer_token';

const App = {
  getToken: () => localStorage.getItem(TOKEN_KEY),
  setToken: (t) => localStorage.setItem(TOKEN_KEY, t),
  clearToken: () => localStorage.removeItem(TOKEN_KEY),

  async api(url, { method = 'GET', body, auth = false } = {}) {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (auth && App.getToken()) headers['X-Customer-Token'] = App.getToken();
    const res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    });
    let data = {};
    try { data = await res.json(); } catch {}
    if (!res.ok) {
      const err = new Error(data.error || `Terjadi kesalahan (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  },

  rupiah: (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID'),

  prettyWa(wa) {
    // 6281234567890 -> 0812-3456-7890
    const local = String(wa || '').replace(/^62/, '0');
    return local.replace(/(\d{4})(\d{4})(\d+)/, '$1-$2-$3');
  },

  formatDate(sqlUtc) {
    if (!sqlUtc) return '-';
    const d = new Date(sqlUtc.replace(' ', 'T') + 'Z');
    return d.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });
  },

  esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  },

  _eventPromise: null,
  event() {
    if (!App._eventPromise) App._eventPromise = App.api('/api/event');
    return App._eventPromise;
  },

  /**
   * Membuat elemen denah kursi sesuai gambar denah.
   * @param {object} opts { layout, columns, onClick(seatId, btn), interactive }
   * @returns {{ el: HTMLElement, buttons: Map<string, HTMLButtonElement> }}
   */
  buildSeatMap({ layout, columns, onClick, interactive = true }) {
    const totalCols = columns + 2; // label kiri + kursi + label kanan
    const wrap = document.createElement('div');
    wrap.className = 'seatmap';
    wrap.innerHTML = `
      <div class="screen">
        <div class="screen-bar">SCREEN</div>
        <div class="stage-bar">STAGE</div>
      </div>`;

    const grid = document.createElement('div');
    grid.className = 'seat-grid';
    grid.style.gridTemplateColumns = `repeat(${totalCols}, var(--cell))`;

    // Baris penanda IN/OUT (pojok kiri atas, sesuai gambar)
    const blank = () => { const d = document.createElement('div'); d.className = 'cell'; return d; };
    const inout = document.createElement('div');
    inout.className = 'inout';
    inout.textContent = 'IN/OUT';
    inout.title = 'Pintu masuk / keluar';
    grid.appendChild(blank());
    grid.appendChild(inout);
    for (let i = 2; i < totalCols; i++) grid.appendChild(blank());

    const buttons = new Map();
    for (const { row, seats } of layout) {
      const label = () => { const d = document.createElement('div'); d.className = 'cell row-label'; d.textContent = row; return d; };
      grid.appendChild(label());
      const has = new Set(seats);
      for (let n = 1; n <= columns; n++) {
        if (!has.has(n)) { grid.appendChild(blank()); continue; }
        const id = `${row}${n}`;
        const b = document.createElement(interactive ? 'button' : 'div');
        if (interactive) b.type = 'button';
        b.className = 'cell seat';
        b.textContent = n;
        b.dataset.seat = id;
        b.title = `Kursi ${id}`;
        b.setAttribute('aria-label', `Kursi ${id}`);
        if (interactive && onClick) b.addEventListener('click', () => onClick(id, b));
        buttons.set(id, b);
        grid.appendChild(b);
      }
      grid.appendChild(label());
    }

    // Baris paling bawah: label kosong + pintu di pojok kanan bawah (sesuai gambar)
    const foot = () => { const d = document.createElement('div'); d.className = 'cell row-label'; d.textContent = ''; return d; };
    grid.appendChild(foot());
    for (let n = 1; n < columns; n++) grid.appendChild(blank());
    const door = document.createElement('div');
    door.className = 'cell door';
    door.title = 'Pintu';
    grid.appendChild(door);
    grid.appendChild(foot());

    wrap.appendChild(grid);
    return { el: wrap, buttons };
  },
};

/* Header & footer bersama */
(function layout() {
  const header = document.getElementById('site-header');
  if (header) {
    header.outerHTML = `
      <div class="topbar"><div class="wrap">
        <span>Nobar Amal untuk Palestina 🇵🇸</span>
        <span>Info: <a href="https://wa.me/6281110117070" target="_blank" rel="noopener">0811 1011 7070</a></span>
      </div></div>
      <header class="site-header"><div class="wrap">
        <a class="brand" href="/">
          <span class="brand-mark">SU</span>
          <span><strong>NOBAR AMAL</strong><small>Satu Umat &middot; Silah Ukhuwah Majelis 70</small></span>
        </a>
        <nav class="nav">
          <a href="/#film">Film</a>
          <a href="/#pesan">Pesan Tiket</a>
          <a href="/#info">Info Donasi</a>
        </nav>
      </div></header>`;
  }
  const footer = document.getElementById('site-footer');
  if (footer) {
    footer.outerHTML = `
      <footer class="site-footer"><div class="wrap">
        <div><h4>Nobar Amal "The Sun Gazer"</h4>CGV fX Sudirman<br>Sabtu, 26 Desember 2026 &middot; 09.30 WIB</div>
        <div><h4>Penyelenggara</h4>Satu Umat &amp; Silah Ukhuwah Majelis 70<br>Instagram <a href="https://instagram.com/satu_umat" target="_blank" rel="noopener">@satu_umat</a> &middot; Facebook <a href="https://facebook.com/satuumat70" target="_blank" rel="noopener">satuumat70</a></div>
        <div><h4>Rekening Donasi</h4>Bank Muamalat Indonesia (147)<br>303 911 7070 a.n. Yayasan Satu Umat</div>
      </div></footer>`;
  }
})();
