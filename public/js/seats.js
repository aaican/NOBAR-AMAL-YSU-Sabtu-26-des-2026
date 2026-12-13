(async function () {
  const $ = (id) => document.getElementById(id);
  const errBox = $('page-error');
  const showError = (msg) => { errBox.textContent = msg; errBox.classList.remove('hidden'); errBox.scrollIntoView({ behavior: 'smooth', block: 'center' }); };

  if (!App.getToken()) { location.replace('/#pesan'); return; }

  let customer, cfg;
  try {
    [customer, cfg] = await Promise.all([App.api('/api/customers/me', { auth: true }), App.event()]);
  } catch (err) {
    if (err.status === 401) { App.clearToken(); location.replace('/#pesan'); return; }
    showError(err.message);
    return;
  }

  const { event, layout, columns } = cfg;
  $('cust-name').textContent = customer.name;
  $('cust-wa').textContent = App.prettyWa(customer.whatsapp);
  $('max').textContent = event.maxSeatsPerOrder;
  $('unit-price').textContent = App.rupiah(event.price);

  const selected = new Set();
  let booked = new Set();

  const { el, buttons } = App.buildSeatMap({ layout, columns, onClick: toggle });
  $('seatmap-holder').replaceChildren(el);

  function toggle(id, btn) {
    if (booked.has(id)) return;
    if (selected.has(id)) {
      selected.delete(id);
    } else {
      if (selected.size >= event.maxSeatsPerOrder) {
        showError(`Maksimal ${event.maxSeatsPerOrder} kursi per pemesanan.`);
        return;
      }
      selected.add(id);
    }
    errBox.classList.add('hidden');
    btn.classList.toggle('selected', selected.has(id));
    btn.setAttribute('aria-pressed', selected.has(id));
    renderSummary();
  }

  const order = (a, b) => layout.findIndex((r) => r.row === b[0]) - layout.findIndex((r) => r.row === a[0]) || a.slice(1) - b.slice(1);
  const sortedSelection = () => [...selected].sort(order);

  function chipsHtml(list) {
    return list.map((s) => `<span class="chip">${App.esc(s)}</span>`).join('');
  }

  function renderSummary() {
    const list = sortedSelection();
    $('sel-count').textContent = $('sel-count2').textContent = list.length;
    $('chips').innerHTML = list.length ? chipsHtml(list) : '<span class="muted" style="font-size:13px">Belum ada kursi dipilih</span>';
    $('total').textContent = App.rupiah(list.length * event.price);
    $('book-btn').disabled = list.length === 0;
  }

  function applyBooked(list, highlight = []) {
    booked = new Set(list);
    const lost = [];
    for (const [id, btn] of buttons) {
      const isBooked = booked.has(id);
      btn.disabled = isBooked;
      btn.classList.toggle('booked', isBooked);
      btn.title = isBooked ? `Kursi ${id} – sudah dipesan` : `Kursi ${id}`;
      if (isBooked && selected.has(id)) { selected.delete(id); btn.classList.remove('selected'); lost.push(id); }
      if (highlight.includes(id)) { btn.classList.remove('just-taken'); void btn.offsetWidth; btn.classList.add('just-taken'); }
    }
    if (lost.length) showError(`Kursi ${lost.sort(order).join(', ')} baru saja dipesan orang lain dan dihapus dari pilihan Anda.`);
    renderSummary();
  }

  async function refreshSeats(highlight) {
    try {
      const { booked: list } = await App.api('/api/seats');
      applyBooked(list, highlight);
    } catch { /* abaikan, coba lagi nanti */ }
  }

  await refreshSeats();
  // Perbarui status kursi secara berkala agar kursi yang dipesan orang lain langsung terkunci.
  setInterval(refreshSeats, 5000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshSeats(); });

  // ----- Konfirmasi & pemesanan -----
  const modal = $('confirm-modal');
  $('book-btn').addEventListener('click', () => {
    const list = sortedSelection();
    if (!list.length) return;
    $('confirm-chips').innerHTML = chipsHtml(list);
    $('confirm-total').textContent = App.rupiah(list.length * event.price);
    modal.classList.remove('hidden');
    $('confirm-ok').focus();
  });
  $('confirm-cancel').addEventListener('click', () => modal.classList.add('hidden'));
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.add('hidden'); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') modal.classList.add('hidden'); });

  $('confirm-ok').addEventListener('click', async () => {
    const ok = $('confirm-ok');
    ok.disabled = true;
    ok.textContent = 'Memproses…';
    try {
      const { booking } = await App.api('/api/bookings', { method: 'POST', auth: true, body: { seats: sortedSelection() } });
      location.href = `/berhasil?kode=${encodeURIComponent(booking.code)}`;
    } catch (err) {
      modal.classList.add('hidden');
      if (err.status === 401) { App.clearToken(); location.replace('/#pesan'); return; }
      if (err.status === 409) await refreshSeats(err.data.taken || []);
      showError(err.message);
    } finally {
      ok.disabled = false;
      ok.textContent = 'Ya, Pesan';
    }
  });

  $('change-data').addEventListener('click', () => App.clearToken());
})();
