(async function () {
  const $ = (id) => document.getElementById(id);
  const STATUS = {
    MENUNGGU_PEMBAYARAN: { label: 'Menunggu Pembayaran', cls: 'badge-gold' },
    LUNAS: { label: 'Lunas', cls: 'badge-green' },
    DIBATALKAN: { label: 'Dibatalkan', cls: 'badge-gray' },
  };

  let data = { bookings: [], summary: {} };
  let seatButtons = null;
  let timer = null;

  async function init() {
    const { admin } = await App.api('/api/admin/me');
    if (admin) showDashboard();
    else showLogin();
  }

  function showLogin() {
    clearInterval(timer);
    $('dash-view').classList.add('hidden');
    $('login-view').classList.remove('hidden');
    $('password').focus();
  }

  async function showDashboard() {
    $('login-view').classList.add('hidden');
    $('dash-view').classList.remove('hidden');
    if (!seatButtons) {
      const { layout, columns } = await App.event();
      const map = App.buildSeatMap({ layout, columns, interactive: false });
      $('admin-seatmap').replaceChildren(map.el);
      seatButtons = map.buttons;
    }
    await load();
    clearInterval(timer);
    timer = setInterval(load, 15000);
  }

  $('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('login-error').classList.add('hidden');
    try {
      await App.api('/api/admin/login', { method: 'POST', body: { password: $('password').value } });
      $('password').value = '';
      showDashboard();
    } catch (err) {
      $('login-error').textContent = err.message;
      $('login-error').classList.remove('hidden');
    }
  });

  $('logout-btn').addEventListener('click', async () => {
    await App.api('/api/admin/logout', { method: 'POST' }).catch(() => {});
    showLogin();
  });
  $('refresh-btn').addEventListener('click', load);
  $('search').addEventListener('input', renderTable);
  $('status-filter').addEventListener('change', renderTable);

  async function load() {
    try {
      data = await App.api('/api/admin/bookings');
      $('dash-error').classList.add('hidden');
      $('updated-at').textContent = new Date().toLocaleTimeString('id-ID');
      renderStats();
      renderSeatMap();
      renderTable();
    } catch (err) {
      if (err.status === 401) return showLogin();
      $('dash-error').textContent = err.message;
      $('dash-error').classList.remove('hidden');
    }
  }

  function renderStats() {
    const s = data.summary;
    const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
    $('stats').innerHTML = `
      <div class="stat"><div class="label">Kursi Terpesan</div><div class="value">${s.seatsBooked} / ${s.totalSeats}</div>
        <div class="bar"><i style="width:${pct(s.seatsBooked, s.totalSeats)}%"></i></div></div>
      <div class="stat"><div class="label">Sisa Kursi</div><div class="value">${s.totalSeats - s.seatsBooked}</div></div>
      <div class="stat"><div class="label">Pemesanan Aktif</div><div class="value">${s.bookingsActive}</div>
        <div class="muted" style="font-size:12px">${s.bookingsPaid} lunas</div></div>
      <div class="stat"><div class="label">Kursi Lunas</div><div class="value">${s.seatsPaid}</div></div>
      <div class="stat"><div class="label">Potensi Dana</div><div class="value" style="font-size:20px">${App.rupiah(s.revenueExpected)}</div></div>
      <div class="stat"><div class="label">Dana Diterima (Lunas)</div><div class="value price" style="font-size:20px">${App.rupiah(s.revenuePaid)}</div></div>`;
  }

  function renderSeatMap() {
    const owner = new Map();
    for (const b of data.bookings) {
      if (b.status === 'DIBATALKAN') continue;
      for (const s of b.seats) owner.set(s, b);
    }
    for (const [id, el] of seatButtons) {
      const b = owner.get(id);
      el.classList.toggle('booked', !!b && b.status !== 'LUNAS');
      el.classList.toggle('paid', !!b && b.status === 'LUNAS');
      el.title = b ? `${id} – ${b.name} (${b.code})` : `${id} – kosong`;
    }
  }

  function renderTable() {
    const q = $('search').value.trim().toLowerCase();
    const st = $('status-filter').value;
    const rows = data.bookings.filter((b) => {
      if (st && b.status !== st) return false;
      if (!q) return true;
      const hay = [b.code, b.name, b.whatsapp, App.prettyWa(b.whatsapp), b.seats.join(' ')].join(' ').toLowerCase();
      return q.split(/\s+/).every((t) => hay.includes(t));
    });
    const total = data.bookings.length;
    $('rows').innerHTML = rows.length
      ? rows.map((b) => {
          const s = STATUS[b.status] || { label: b.status, cls: 'badge-gray' };
          const actions = b.status === 'DIBATALKAN' ? '<span class="muted">-</span>' : `
            <div class="actions">
              ${b.status === 'LUNAS'
                ? `<button class="btn btn-ghost btn-sm" data-act="MENUNGGU_PEMBAYARAN" data-id="${b.id}">Batal Lunas</button>`
                : `<button class="btn btn-success btn-sm" data-act="LUNAS" data-id="${b.id}">Tandai Lunas</button>`}
              <button class="btn btn-danger btn-sm" data-act="DIBATALKAN" data-id="${b.id}">Batalkan</button>
            </div>`;
          return `<tr>
            <td>${total - data.bookings.indexOf(b)}</td>
            <td class="mono">${App.esc(b.code)}</td>
            <td>${App.esc(b.name)}</td>
            <td><a href="https://wa.me/${App.esc(b.whatsapp)}" target="_blank" rel="noopener">${App.esc(App.prettyWa(b.whatsapp))}</a></td>
            <td>${b.seats.map(App.esc).join(', ')}</td>
            <td>${b.seatCount}</td>
            <td style="white-space:nowrap">${App.rupiah(b.total)}</td>
            <td><span class="badge ${s.cls}">${s.label}</span></td>
            <td style="white-space:nowrap">${App.formatDate(b.createdAt)}</td>
            <td>${actions}</td>
          </tr>`;
        }).join('')
      : `<tr><td colspan="10" class="muted" style="text-align:center;padding:24px">${total ? 'Tidak ada data yang cocok.' : 'Belum ada pemesanan.'}</td></tr>`;
    $('row-info').textContent = `Menampilkan ${rows.length} dari ${total} pemesanan.`;
  }

  $('rows').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const b = data.bookings.find((x) => String(x.id) === btn.dataset.id);
    const act = btn.dataset.act;
    const question = {
      LUNAS: `Tandai pemesanan ${b.code} (${b.name}) sebagai LUNAS?`,
      MENUNGGU_PEMBAYARAN: `Kembalikan status ${b.code} menjadi Menunggu Pembayaran?`,
      DIBATALKAN: `Batalkan pemesanan ${b.code} (${b.name})?\nKursi ${b.seats.join(', ')} akan dilepas dan bisa dipesan orang lain.`,
    }[act];
    if (!confirm(question)) return;
    btn.disabled = true;
    try {
      await App.api(`/api/admin/bookings/${b.id}`, { method: 'PATCH', body: { status: act } });
      await load();
    } catch (err) {
      if (err.status === 401) return showLogin();
      alert(err.message);
      btn.disabled = false;
    }
  });

  init().catch((err) => {
    $('login-view').classList.remove('hidden');
    $('login-error').textContent = err.message;
    $('login-error').classList.remove('hidden');
  });
})();
