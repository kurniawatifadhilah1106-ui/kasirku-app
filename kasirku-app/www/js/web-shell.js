// KasirKu Web: kerangka UI baru (navigasi bawah 4 menu + submenu).
// File ini hanya MENAMBAH: dimuat setelah app.js lalu menimpa shell() saat runtime. Tidak ada file lama yang diubah.
(function () {
  const IC = {
    dashboard: '<svg viewBox="0 0 24 24"><path d="M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z"/></svg>',
    kasir: '<svg viewBox="0 0 24 24"><path d="M6 2h12v20l-3-2-3 2-3-2-3 2zM9 7h6M9 11h6M9 15h4"/></svg>',
    persediaan: '<svg viewBox="0 0 24 24"><path d="M3 7l9-4 9 4-9 4zM3 7v10l9 4 9-4V7M12 11v10"/></svg>',
    manajemen: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/></svg>'
  };
  const any = (...k) => k.some(x => can(x));
  const MENU = [
    { id: 'dashboard', t: 'Dashboard', d: 'Ringkasan aktivitas dan kondisi toko', ok: () => true },
    { id: 'kasir', t: 'Kasir', d: 'Melakukan transaksi penjualan', ok: () => can('transaksi.buat') },
    { id: 'persediaan', t: 'Persediaan', d: 'Mengelola barang dan ketersediaan stok', ok: () => any('barang.lihat', 'stok.lihat'), subs: [
      { id: 'barang', t: 'Data Barang', ok: () => can('barang.lihat') },
      { id: 'kategori', t: 'Kategori Barang', ok: () => can('barang.lihat') },
      { id: 'stok', t: 'Manajemen Stok', ok: () => can('stok.lihat'), segs: [['stok', 'Stok'], ['riwayat', 'Riwayat pergerakan']] },
      { id: 'barcode', t: 'Barcode', ok: () => can('barang.lihat') }] },
    { id: 'manajemen', t: 'Manajemen', d: 'Mengelola aktivitas operasional dan administrasi toko', ok: () => true, subs: [
      { id: 'transaksi', t: 'Transaksi', ok: () => any('transaksi.lihat', 'transaksi.buat', 'transaksi.semua') },
      { id: 'laporan', t: 'Laporan', ok: () => can('laporan.lihat') },
      { id: 'hpp', t: 'HPP & Produksi', ok: () => any('hpp.lihat', 'produksi.lihat'), segs: [['hpp', 'HPP', () => can('hpp.lihat')], ['produksi', 'Produksi', () => can('produksi.lihat')]] },
      { id: 'pengguna', t: 'Pengguna & Keamanan', ok: () => any('akun.lihat', 'audit.lihat'), segs: [['akun', 'Akun', () => can('akun.lihat')], ['audit', 'Riwayat aktivitas', () => can('audit.lihat')]] },
      { id: 'toko', t: 'Pengaturan Toko', ok: () => can('toko.lihat') },
      { id: 'profil', t: 'Profil', ok: () => true }] }
  ];
  const segOk = g => !g[2] || g[2]();
  const R = {
    dashboard: () => dashboard(), kasir: () => kasir(),
    'persediaan/barang': () => barang(), 'persediaan/kategori': () => kategori(),
    'persediaan/stok/stok': () => stok(), 'persediaan/stok/riwayat': () => riwayat(), 'persediaan/barcode': () => barcode(),
    'manajemen/transaksi': () => X.transaksi(), 'manajemen/laporan': () => X.laporan(),
    'manajemen/hpp/hpp': () => X.hpp(), 'manajemen/hpp/produksi': () => X.produksi(),
    'manajemen/pengguna/akun': () => X.akun(), 'manajemen/pengguna/audit': () => X.audit(),
    'manajemen/toko': () => X.pengaturan(), 'manajemen/profil': () => profil()
  };
  const S = { m: 'dashboard', s: null, g: null, uid: null, last: {} };

  // ---------- navigasi ----------
  function go(m, s, g, push = true) {
    const M = MENU.find(x => x.id === m && x.ok()) || MENU[0], mem = S.last[M.id] || {};
    if (s === undefined || s === '') { s = mem.s; if (g === undefined) g = mem.g; }
    const sub = M.subs && (M.subs.find(x => x.id === s && x.ok()) || M.subs.find(x => x.ok()));
    const seg = sub?.segs && (sub.segs.find(x => x[0] === g && segOk(x)) || sub.segs.find(segOk));
    S.m = M.id; S.s = sub?.id; S.g = seg?.[0]; S.last[M.id] = { s: S.s, g: S.g };
    const key = [S.m, S.s, S.g].filter(Boolean).join('/'), h = '#' + key;
    if (location.hash !== h) history[push ? 'pushState' : 'replaceState'](null, '', h);
    paint(M, sub, seg);
    const old = $('#main'), el = document.createElement('div'); el.id = 'main'; old.replaceWith(el);   // #main baru: handler lama tidak ikut terbawa
    window.scrollTo(0, 0);
    Promise.resolve().then(() => R[key]()).catch(e => toast(e.message || 'Gagal memuat halaman'));
  }
  function paint(M, sub, seg) {
    const A = MENU.filter(x => x.ok()), on = (c) => c ? 'on' : '';
    document.title = `${sub ? sub.t : M.t} · ${STORE?.nama_toko || 'KasirKu'}`;
    $('#sdn').innerHTML = A.map(x => `<button class="sm ${on(x.id === S.m)}" data-go="${x.id}">${IC[x.id]}<span>${x.t}</span></button>` +
      (x.subs ? `<div class="ss">${x.subs.filter(y => y.ok()).map(y => `<button class="${on(x.id === S.m && y.id === S.s)}" data-go="${x.id}/${y.id}">${y.t}</button>`).join('')}</div>` : '')).join('');
    $('#bn').innerHTML = A.map(x => `<button class="${on(x.id === S.m)}" data-go="${x.id}">${IC[x.id]}<span>${x.t}</span></button>`).join('');
    $('#subbar').innerHTML = M.subs ? M.subs.filter(y => y.ok()).map(y => `<button class="${on(y.id === S.s)}" data-go="${M.id}/${y.id}">${y.t}</button>`).join('') : '';
    const sg = sub?.segs ? sub.segs.filter(segOk) : [];
    $('#segbar').innerHTML = sg.length > 1 ? sg.map(x => `<button class="${on(x[0] === S.g)}" data-go="${M.id}/${sub.id}/${x[0]}">${x[1]}</button>`).join('') : '';
    $('#pgh').innerHTML = `<h2>${M.t}${sub ? ' › ' + sub.t : ''}</h2><p>${M.d}</p>`;
  }
  window.shell = function () {   // dipanggil app.js setelah login / hak akses berubah
    if (S.uid !== me.id) { S.uid = me.id; S.m = 'dashboard'; S.s = S.g = null; S.last = {}; }
    $('#app').innerHTML = `<div class="wk"><aside class="side"><div class="brand">🛍️ <b>KasirKu</b></div><div id="sdn"></div></aside>
      <div class="wb"><header><b class="or" id="hn">${esc(STORE?.nama_toko || localStorage.getItem('kasirku_toko') || 'KasirKu')}</b><span class="mut">${esc(me.nama)} (${ROLE_LBL[me.role] || me.role}) <button class="btn ghost sm" id="out">Keluar</button></span></header>
      <div class="subbar" id="subbar"></div><div class="subbar seg" id="segbar"></div><div class="pgh" id="pgh"></div><div id="main"></div></div>
      <div class="bnav" id="bn" role="navigation" aria-label="Menu utama"></div></div>`;
    $('#out').onclick = async () => { await db.auth.signOut(); me = null; STORE = null; tab = 'kasir'; loginView(); };
    $('.wk').onclick = e => { const b = e.target.closest('[data-go]'); if (b) { const [m, s, g] = b.dataset.go.split('/'); go(m, s, g); } };
    const [hm, hs, hg] = location.hash.slice(1).split('/');
    MENU.some(x => x.id === hm) ? go(hm, hs, hg, false) : go(S.m, S.s, S.g, false);
  };
  window.addEventListener('popstate', () => { if (me && $('.wk')) { const [m, s, g] = location.hash.slice(1).split('/'); go(m, s, g, false); } });

  // ---------- Dashboard: tambah grafik penjualan & transaksi terbaru di atas tampilan lama ----------
  async function extras() {
    const t = new Date(), days = [...Array(7)].map((_, i) => { const d = new Date(t); d.setDate(t.getDate() - 6 + i); return d; });
    let rows = null;
    if (can('laporan.lihat')) { const r = await db.rpc('report_daily', { p_dari: iso(days[0]), p_sampai: iso(days[6]) }); if (!r.error) rows = r.data; }
    const T = (await db.from('v_transactions').select('kode,total,metode_bayar,status,created_at').order('created_at', { ascending: false }).limit(200)).data || [], sum = {};
    if (rows) rows.forEach(x => sum[x.tanggal] = num(x.total_penjualan)); else T.filter(a => a.status !== 'batal').forEach(a => { const k = iso(new Date(a.created_at)); sum[k] = (sum[k] || 0) + num(a.total); });
    const v = days.map(d => ({ l: d.getDate() + '/' + (d.getMonth() + 1), v: sum[iso(d)] || 0 })), mx = Math.max(...v.map(a => a.v));
    return {
      chart: `<h3>Grafik penjualan 7 hari</h3><div class="bars">${v.map(a => `<i class="${a.v && a.v === mx ? 'top' : ''}" style="height:${mx ? Math.max(2, Math.round(a.v / mx * 100)) : 2}%" title="${a.l}: ${rp(a.v)}"></i>`).join('')}</div><div class="bl">${v.map(a => `<span>${a.l}</span>`).join('')}</div>`,
      recent: '<h3>Transaksi terbaru</h3>' + (T.slice(0, 5).map(a => `<div class="card"><div class="grow"><b>${esc(a.kode)}</b>${a.status === 'batal' ? ' <span class="st habis">Batal</span>' : ''}<div class="mut">${wibStr(a.created_at)} · ${esc(String(a.metode_bayar || '').toUpperCase())}</div></div><b class="or">${rp(a.total)}</b></div>`).join('') || '<p class="mut">Belum ada transaksi.</p>')
    };
  }
  async function dashboard() {
    const el = $('#main'), ex = any('transaksi.lihat', 'transaksi.buat', 'transaksi.semua', 'laporan.lihat') ? extras().catch(() => null) : Promise.resolve(null);
    await X.dashboard(); const x = await ex; if (!x || !el.isConnected) return;
    const h = [...el.querySelectorAll('h3')].find(n => n.textContent === 'Status stok');
    h ? h.insertAdjacentHTML('beforebegin', x.chart) : el.insertAdjacentHTML('beforeend', x.chart);
    el.insertAdjacentHTML('beforeend', x.recent);
  }

  // ---------- Persediaan › Kategori Barang ----------
  async function kategori() {
    const el = $('#main'), ed = any('barang.tambah', 'barang.edit'); let cats = [];
    async function load() {
      const [c, ps] = await Promise.all([getCats(), getProducts('', null, true).catch(() => [])]), n = {}; cats = c;
      ps.forEach(p => { const k = p.category_id ?? 0; n[k] = (n[k] || 0) + 1; });
      if (!el.isConnected) return;
      el.innerHTML = (ed ? '<div class="row"><input id="kn" placeholder="Nama kategori baru" maxlength="60"><button class="btn" id="ka" style="flex:0 0 auto">+ Tambah</button></div>' : '') + `<div class="mut">${cats.length} kategori</div><div class="lst">` +
        cats.map(k => `<div class="card"><div class="grow"><b>${esc(k.nama)}</b><div class="mut">${n[k.id] || 0} barang aktif</div></div>${ed ? `<button class="btn ghost sm" data-e="${k.id}">Ubah</button><button class="btn ghost sm" data-d="${k.id}">Hapus</button>` : ''}</div>`).join('') + `</div><p class="mut">Tanpa kategori: ${n[0] || 0} barang</p>`;
      const kn = $('#kn'); if (kn) kn.onkeydown = e => { if (e.key === 'Enter') $('#ka').click(); };
    }
    el.onclick = async e => {
      if (e.target.id === 'ka') { const v = $('#kn').value.trim(); if (!v) return; const { error } = await db.from('categories').insert({ nama: v }); if (error) return toast(error.code === '23505' ? `Kategori "${v}" sudah ada.` : friendly(error)); return load(); }
      const d = e.target.dataset.d, u = e.target.dataset.e;
      if (d) { if (!confirm('Hapus kategori? Barang menjadi "Tanpa kategori".')) return; const { data, error } = await db.from('categories').delete().eq('id', d).select('id'); if (error || !data.length) return toast(error ? friendly(error) : 'Hapus ditolak.'); load(); }
      if (u) { const k = cats.find(x => x.id == u), m = modal(`<h3>Ubah kategori</h3><label>Nama kategori</label><input id="nm" value="${esc(k.nama)}" maxlength="60"><br><div class="row"><button class="btn ghost" id="x">Batal</button><button class="btn" id="ok">Simpan</button></div>`);
        m.querySelector('#x').onclick = () => m.remove();
        m.querySelector('#ok').onclick = async () => { const v = m.querySelector('#nm').value.trim(); if (!v) return toast('Nama wajib diisi'); const { data, error } = await db.from('categories').update({ nama: v }).eq('id', u).select('id'); if (error) return toast(friendly(error)); if (!data.length) return toast('Ditolak. Kamu tidak punya izin untuk ini.'); m.remove(); load(); }; }
    };
    load();
  }

  // ---------- Persediaan › Manajemen Stok ----------
  const STL = { aman: 'Stok Aman', menipis: 'Hampir Habis', habis: 'Stok Habis!', rakitan: 'Rakitan' };
  const canAdd = p => !p.is_rakitan && can('stok.tambah'), canAdj = p => can('stok.koreksi') && (!p.is_rakitan || !tanpaStok(p));
  function stokModal(p, reload) {
    const m = modal(`<h3>${esc(p.nama)}</h3><p class="mut">Stok sekarang: ${p.stok} ${esc(p.satuan)}</p>${canAdd(p) ? '<label>Stok masuk (boleh pecahan: 0,5)</label><input id="in" type="number" min="0" step="any" inputmode="decimal">' : ''}${canAdj(p) ? '<label>Sesuaikan stok menjadi (stok opname)</label><input id="adj" type="number" min="0" step="any" inputmode="decimal">' : ''}<label>Catatan (opsional)</label><input id="n"><br><button class="btn full" id="ok">Simpan</button>`);
    m.querySelector('#ok').onclick = async () => {
      const i = dec(m.querySelector('#in')?.value), a = dec(m.querySelector('#adj')?.value), n = m.querySelector('#n').value.trim() || null;
      if (!(i > 0) && isNaN(a)) return toast('Isi salah satu kolom');
      const { error } = i > 0 ? await db.rpc('restock_product', { p_product_id: p.id, p_jumlah: i, p_catatan: n }) : await db.rpc('adjust_stock', { p_product_id: p.id, p_stok_baru: a, p_catatan: n });
      if (error) return toast(error.message); m.remove(); reload();
    };
  }
  function minModal(p, reload) {
    const m = modal(`<h3>Stok minimum</h3><b>${esc(p.nama)}</b><label>Batas stok minimum (${esc(p.satuan)})</label><input id="mn" type="number" min="0" value="${num(p.stok_minimum)}"><br><div class="row"><button class="btn ghost" id="x">Batal</button><button class="btn" id="ok">Simpan</button></div>`);
    m.querySelector('#x').onclick = () => m.remove();
    m.querySelector('#ok').onclick = async () => {
      const v = parseInt(m.querySelector('#mn').value); if (!(v >= 0)) return toast('Isi angka 0 atau lebih');
      const { data, error } = await db.from('products').update({ stok_minimum: v }).eq('id', p.id).select('id'); if (error) return toast(friendly(error)); if (!data.length) return toast('Ditolak. Kamu tidak punya izin untuk ini.'); m.remove(); reload();
    };
  }
  async function stok() {
    const el = $('#main'); let f = 'semua', q = '', items = [], S2 = {}, timer, seq = 0;
    el.innerHTML = '<div id="sm"></div><div class="row"><input id="q" placeholder="Cari nama, SKU, atau barcode"><button class="btn sq" id="sc" aria-label="Scan barcode">▦</button></div><div id="fc"></div><div id="list" class="lst"></div>';
    $('#q').oninput = e => { q = e.target.value; clearTimeout(timer); timer = setTimeout(load, 400); };
    $('#sc').onclick = () => scan(c => { q = c; $('#q').value = c; load(); });
    $('#fc').onclick = e => { const c = e.target.closest('[data-f]'); if (c) { f = c.dataset.f; draw(); } };
    $('#list').onclick = e => { const b = e.target.closest('[data-a]'); if (!b) return; const p = items.find(x => x.id == b.dataset.id);
      if (b.dataset.a === 'stk') stokModal(p, load); else if (b.dataset.a === 'min') minModal(p, load); else X.history(p); };
    function draw() {
      $('#sm').innerHTML = `<div class="grid" style="margin-bottom:8px">${box('Stok aman', num(S2.stok_aman))}${box('Hampir habis', num(S2.hampir_habis))}${box('Habis', num(S2.stok_habis))}</div>`;
      $('#fc').innerHTML = [['semua', 'Semua'], ['aman', 'Aman'], ['menipis', 'Hampir habis'], ['habis', 'Habis']].map(([k, t]) => `<span class="chip ${f === k ? 'on' : ''}" data-f="${k}">${t}</span>`).join('');
      const L = items.filter(p => f === 'semua' || p.status_stok === f);
      $('#list').innerHTML = L.length ? L.map(p => `<div class="card" style="display:block"><div style="display:flex;gap:10px">${thumb(p)}<div class="grow"><b>${esc(p.nama)}</b><div class="mut">${tanpaStok(p) ? 'Stok tidak dihitung (bahan dipotong saat dijual)' : `Sisa ${p.stok} ${esc(p.satuan)} · Min ${num(p.stok_minimum)}`}</div></div><span class="st ${p.status_stok}" style="height:fit-content">${STL[p.status_stok] || ''}</span></div>
        <div style="margin-top:8px">${canAdd(p) || canAdj(p) ? `<button class="btn ghost sm" data-a="stk" data-id="${p.id}">+ Stok / Sesuaikan</button> ` : ''}${can('barang.edit') && !tanpaStok(p) ? `<button class="btn ghost sm" data-a="min" data-id="${p.id}">Stok minimum</button> ` : ''}<button class="btn ghost sm" data-a="his" data-id="${p.id}">Riwayat</button></div></div>`).join('') : '<p class="empty">Tidak ada barang.</p>';
    }
    async function load() {
      const my = ++seq; let got; try { got = await getProducts(q, null, true); } catch (e) { return toast('Gagal memuat barang: ' + e.message); }
      const { data: s } = await db.from('v_stock_summary').select('*').maybeSingle(); if (my !== seq || !el.isConnected) return; items = got; S2 = s || {}; draw();
    }
    load();
  }
  async function riwayat() {
    const el = $('#main'); el.innerHTML = '<p class="empty">Memuat…</p>';
    const [m, p] = await Promise.all([db.from('stock_movements').select('*').order('created_at', { ascending: false }).limit(100), db.from('products').select('id,nama')]);
    if (m.error) return toast(m.error.message); if (!el.isConnected) return;
    const nm = Object.fromEntries((p.data || []).map(a => [a.id, a.nama]));
    el.innerHTML = '<div class="mut">100 pergerakan stok terakhir</div><div class="lst">' + ((m.data || []).map(r => `<div class="card"><div class="grow"><b>${esc(nm[r.product_id] || 'Barang #' + r.product_id)}</b><div class="mut">${wibStr(r.created_at)} · ${esc(r.catatan || r.tipe)}${r.perlu_dicek ? ' ⚠' : ''}</div></div><div style="text-align:right"><b style="color:var(--${r.jumlah >= 0 && r.tipe !== 'keluar' ? 'g' : 'r'})">${r.tipe === 'keluar' || r.jumlah < 0 ? '−' : r.jumlah > 0 ? '+' : ''}${Math.abs(r.jumlah)}</b><div class="mut">${r.stok_sebelum}→${r.stok_sesudah}</div></div></div>`).join('') || '<p class="empty">Belum ada riwayat.</p>') + '</div>';
  }

  // ---------- Persediaan › Barcode ----------
  async function barcode() {
    const el = $('#main'), ed = can('barang.edit'); let f = 'semua', q = '', items = [], timer, seq = 0;
    el.innerHTML = '<div class="row"><input id="q" placeholder="Cari nama, SKU, atau barcode"><button class="btn sq" id="sc" aria-label="Pindai barcode">▦</button></div><div id="fc"></div><div class="row"><button class="btn ghost" id="pdf">Unduh PDF label (semua yang tampil)</button></div><div id="list" class="lst"></div>';
    const vis = () => items.filter(p => f === 'semua' || (f === 'ada' ? p.barcode : !p.barcode));
    $('#q').oninput = e => { q = e.target.value; clearTimeout(timer); timer = setTimeout(load, 400); };
    $('#sc').onclick = () => scan(c => { q = c; $('#q').value = c; load(); });
    $('#fc').onclick = e => { const c = e.target.closest('[data-f]'); if (c) { f = c.dataset.f; draw(); } };
    $('#pdf').onclick = async () => { const L = vis().filter(p => p.barcode); if (!L.length) return toast('Tidak ada barang berbarcode.'); try { await download('label-barang.pdf', KasirBarcode.labelPdf(L.map(p => ({ p, qty: 1 })), rp)); } catch (e) { toast('Gagal membuat PDF: ' + e.message); } };
    $('#list').onclick = async e => {
      const b = e.target.closest('[data-a]'); if (!b) return; const p = items.find(x => x.id == b.dataset.id);
      if (b.dataset.a === 'lbl') return X.labelModal(p, load);
      const d = '20' + String(p.id).padStart(10, '0'), code = d + KasirBarcode.ean13Check(d);   // EAN-13 internal toko (prefix 20)
      const { data, error } = await db.from('products').update({ barcode: code }).eq('id', p.id).select('id');
      if (error) return toast(friendly(error)); if (!data.length) return toast('Ditolak. Kamu tidak punya izin untuk ini.'); toast('Barcode dibuat: ' + code); load();
    };
    function draw() {
      $('#fc').innerHTML = [['semua', 'Semua'], ['ada', 'Sudah ada barcode'], ['belum', 'Belum ada']].map(([k, t]) => `<span class="chip ${f === k ? 'on' : ''}" data-f="${k}">${t}</span>`).join('');
      const L = vis().slice(0, 60);
      $('#list').innerHTML = L.length ? L.map(p => `<div class="card" style="display:block"><div style="display:flex;gap:10px">${thumb(p)}<div class="grow"><b>${esc(p.nama)}</b><div class="mut">SKU ${esc(p.sku || '-')} · ${rp(p.harga_jual)}</div>${p.barcode ? `<canvas data-bc="${esc(p.barcode)}" style="max-width:100%"></canvas>` : '<div class="mut">Belum ada barcode</div>'}</div></div>
        <div style="margin-top:8px">${p.barcode ? `<button class="btn ghost sm" data-a="lbl" data-id="${p.id}">Label</button>` : ed ? `<button class="btn ghost sm" data-a="new" data-id="${p.id}">Buat barcode</button>` : ''}</div></div>`).join('') : '<p class="empty">Tidak ada barang.</p>';
      $('#list').querySelectorAll('canvas[data-bc]').forEach(c => { try { KasirBarcode.draw(c, c.dataset.bc, { height: 40, width: 1.6, fontSize: 11 }); } catch { c.remove(); } });
    }
    async function load() { const my = ++seq; let got; try { got = await getProducts(q, null, true); } catch (e) { return toast('Gagal memuat barang: ' + e.message); } if (my !== seq || !el.isConnected) return; items = got; draw(); }
    load();
  }
})();
