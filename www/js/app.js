// Fitur tambahan: Dashboard, Riwayat Transaksi, Riwayat Stok, Pengaturan Toko
function views(c) {
  const { db, $, esc, rp, num, toast, modal, lbl, isAdmin } = c;
  const wib = t => new Date(t).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const box = (a, b, cl = '') => `<div class="box"><span class="mut">${a}</span><b class="${cl}">${b}</b></div>`;

  async function dashboard() {
    const el = $('#main'); el.innerHTML = '<p class="empty">Memuat…</p>';
    const [d, s, low, al] = await Promise.all([db.rpc('dashboard_today'), db.from('v_stock_summary').select('*').maybeSingle(), db.from('low_stock_products').select('*').limit(20), isAdmin() ? db.from('v_stock_alerts').select('*').limit(20) : { data: [] }]);
    if (d.error) return toast(d.error.message);
    const x = d.data[0] || {}, p = x.persen_vs_kemarin, S = s.data || {};
    el.innerHTML = `<h3 style="margin:4px 0">Hari ini</h3><div class="grid">${box('Penjualan', rp(x.penjualan_hari_ini), 'or')}${box('vs Kemarin', p == null ? '-' : (p >= 0 ? '+' : '') + p + '%')}${box('Transaksi', num(x.jumlah_transaksi))}${box('Produk keluar', num(x.produk_keluar))}${box('Jenis item', num(x.jenis_item))}${isAdmin() ? box('Est. laba', rp(x.estimasi_laba)) : box('Kemarin', rp(x.penjualan_kemarin))}</div>
    <h3>Status stok</h3><div class="grid">${box('Aman', num(S.stok_aman))}${box('Hampir habis', num(S.hampir_habis))}${box('Habis', num(S.stok_habis))}</div>
    <h3>Perlu restok</h3>${(low.data || []).map(r => `<div class="card"><div class="grow"><b>${esc(r.nama)}</b><div class="mut">Sisa ${r.stok} ${esc(r.satuan)} (min ${r.stok_minimum})</div></div><span class="st ${r.stok == 0 ? 'habis' : 'menipis'}">${r.stok == 0 ? 'Habis' : 'Menipis'}</span></div>`).join('') || '<p class="mut">Semua stok aman.</p>'}
    ${isAdmin() ? `<h3>Perlu dicek (penjualan offline / stok minus)</h3>${(al.data || []).map(r => `<div class="card"><div class="grow"><b>${esc(r.nama_produk)}</b><div class="mut">${esc(r.catatan)} · ${wib(r.created_at)}</div></div><button class="btn ghost sm" data-ck="${r.id}">Sudah dicek</button></div>`).join('') || '<p class="mut">Tidak ada.</p>'}` : ''}`;
    el.onclick = async e => { const id = e.target.dataset.ck; if (!id) return; const { error } = await db.rpc('tandai_sudah_dicek', { p_movement_id: +id }); error ? toast(error.message) : dashboard(); };
  }

  async function transaksi() {
    const el = $('#main'); const { data, error } = await db.from('v_transactions').select('*').order('created_at', { ascending: false }).limit(50);
    if (error) return toast(error.message);
    el.innerHTML = '<b>50 transaksi terakhir</b>' + (data.map(t => `<div class="card" data-t="${t.id}" style="cursor:pointer"><div class="grow"><b>${t.kode}</b><div class="mut">${wib(t.created_at)} · ${t.jumlah_barang} item · ${t.metode_bayar.toUpperCase()}</div></div><div style="text-align:right"><b class="or">${rp(t.total)}</b><div class="mut">Lihat struk ›</div></div></div>`).join('') || '<p class="empty">Belum ada transaksi.</p>');
    el.onclick = async e => { const k = e.target.closest('[data-t]'); if (!k) return; const t = data.find(x => x.id == k.dataset.t);
      const st = await c.getStore(); const { data: it } = await db.from('transaction_items').select('nama_produk,jumlah,harga_satuan,subtotal').eq('transaction_id', t.id);
      const r = { toko: st, kode: t.kode, waktu: wib(t.created_at), metode: t.metode_bayar, items: it || [], total: t.total, bayar: t.bayar, kembalian: t.kembalian, lebar: st.lebar_kertas, rp };
      const m = modal(`<div style="text-align:center"><b>${esc(st.nama_toko || 'KasirKu')}</b><div class="mut">${esc(st.alamat || '')} ${esc(st.telepon || '')}</div></div><h3>${t.kode}</h3><div class="mut">${wib(t.created_at)} · ${t.metode_bayar.toUpperCase()}</div>${(it || []).map(i => `<div class="kv"><span>${esc(i.nama_produk)} ×${i.jumlah}<br><span class="mut">${rp(i.harga_satuan)}</span></span><span>${rp(i.subtotal)}</span></div>`).join('')}<hr><div class="kv"><b>Total</b><b>${rp(t.total)}</b></div><div class="kv"><span>${t.metode_bayar === 'tunai' ? 'Tunai' : 'Dibayar via ' + t.metode_bayar.toUpperCase()}</span><span>${rp(t.bayar)}</span></div><div class="kv"><span>Kembalian</span><span>${rp(t.kembalian)}</span></div><div class="mut" style="text-align:center;margin-top:6px">${esc(st.footer_struk || 'Terima kasih')}</div><br><div class="row"><button class="btn" id="pt">Cetak struk</button><button class="btn ghost" id="pf">Bagikan PDF</button></div><button class="btn ghost full" id="x">Tutup</button>`);
      m.querySelector('#x').onclick = () => m.remove();
      m.querySelector('#pf').onclick = () => c.sharePdf(r);
      m.querySelector('#pt').onclick = async () => { if (await c.printReceiptUI(r)) return; m.classList.add('printme'); window.print(); }; };
  }

  async function history(p) {
    const { data, error } = await db.from('stock_movements').select('*').eq('product_id', p.id).order('created_at', { ascending: false }).limit(50);
    if (error) return toast(error.message);
    modal(`<h3>Riwayat stok: ${esc(p.nama)}</h3>${(data || []).map(r => `<div class="kv"><span>${wib(r.created_at)}<br><span class="mut">${esc(r.catatan || r.tipe)}${r.perlu_dicek ? ' ⚠' : ''}</span></span><span style="text-align:right"><b style="color:var(--${r.jumlah >= 0 && r.tipe !== 'keluar' ? 'g' : 'r'})">${r.tipe === 'keluar' || r.jumlah < 0 ? '−' : r.jumlah > 0 ? '+' : ''}${Math.abs(r.jumlah)}</b><br><span class="mut">${r.stok_sebelum}→${r.stok_sesudah}</span></span></div>`).join('') || '<p class="mut">Belum ada riwayat.</p>'}`);
  }

  async function pengaturan() {
    const el = $('#main'); const { data } = await db.from('store_settings').select('*').maybeSingle(); const s = data || {};
    el.innerHTML = `<h3>Pengaturan toko</h3><label>Nama toko</label><input id="n" value="${esc(s.nama_toko)}"><label>Alamat</label><input id="a" value="${esc(s.alamat)}"><label>Telepon</label><input id="t" value="${esc(s.telepon)}"><br><br><button class="btn full" id="sv">Simpan</button>`;
    $('#sv').onclick = async () => { const nama = $('#n').value.trim(); if (!nama) return toast('Nama toko wajib diisi');
      const { data: r, error } = await db.from('store_settings').update({ nama_toko: nama, alamat: $('#a').value.trim() || null, telepon: $('#t').value.trim() || null, updated_at: new Date().toISOString() }).eq('id', 1).select('id');
      toast(error ? error.message : r.length ? 'Tersimpan' : 'Ditolak. Pastikan login sebagai admin.'); };
  }
  return { dashboard, transaksi, pengaturan, history };
}


const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rp = n => { n = Math.round(+n || 0); return (n < 0 ? '-' : '') + 'Rp' + Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.'); };
const BLN = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
const lbl = d => `${d.getDate()} ${BLN[d.getMonth()]} ${d.getFullYear()}`;
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const num = v => (typeof v === 'number' ? v : Number(v) || 0);

function toast(m) { $('#toast')?.remove(); const t = Object.assign(document.createElement('div'), { id: 'toast', textContent: m }); document.body.append(t); setTimeout(() => t.remove(), 3500); }
function modal(html) { const m = document.createElement('div'); m.className = 'ov'; m.innerHTML = `<div class="sh">${html}</div>`; m.onclick = e => { if (e.target === m) m.remove(); }; document.body.append(m); return m; }
const friendly = e => ({ '23505': /sku/i.test(e.message) ? 'SKU sudah dipakai barang lain.' : /barcode/i.test(e.message) ? 'Barcode sudah dipakai barang lain.' : 'Data yang sama sudah ada.', '42501': 'Hanya admin yang boleh mengubah data ini.', '23514': 'Nilai tidak valid. Harga dan stok tidak boleh negatif.', '23503': 'Data ini masih dipakai di tempat lain.', '42P01': 'Tabel belum ada. Jalankan migrasi database (docs/migrasi_v2.sql).' }[e.code] || e.message);

// ---------- koneksi Supabase ----------
let cfg = window.KASIRKU || {};
if (!cfg.url || !cfg.anonKey) cfg = JSON.parse(localStorage.getItem('kasirku_cfg') || '{}');
if (!cfg.url || !cfg.anonKey) {
  $('#app').innerHTML = `<div class="login"><h2>Setup KasirKu</h2><p class="mut">Isi dari Supabase &gt; Project Settings &gt; API (anon key). Atau isi file config.js.</p>
  <label>Project URL</label><input id="u" placeholder="https://xxxx.supabase.co"><label>Anon key</label><input id="k"><br><br><button class="btn full" id="sv">Simpan</button></div>`;
  $('#sv').onclick = () => { localStorage.setItem('kasirku_cfg', JSON.stringify({ url: $('#u').value.trim(), anonKey: $('#k').value.trim() })); location.reload(); };
  throw new Error('config kosong');
}
const db = supabase.createClient(cfg.url, cfg.anonKey);
// Mode full online: transaksi hanya saat ada internet (antrean offline dimatikan). Ubah di config.js: onlineOnly: false
const ONLINE_ONLY = cfg.onlineOnly !== false;
let me = null, tab = 'kasir', X = {};
const isAdmin = () => me?.role === 'admin';
const wibStr = t => new Date(t).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

// Pengaturan toko disimpan di memori supaya halaman pembayaran/struk tidak menunggu jaringan
let STORE = null;
async function getStore(force) {
  if (STORE && !force) return STORE;
  try { const { data } = await db.from('store_settings').select('*').maybeSingle(); STORE = data || {}; if (STORE.nama_toko) localStorage.setItem('kasirku_toko', STORE.nama_toko); } catch { STORE = STORE || {}; }
  return STORE;
}
async function refreshStore() { await getStore(true); const h = $('#hn'); if (h) h.textContent = STORE.nama_toko || 'KasirKu'; }
async function sharePdf(r) {
  try { await download(`struk-${r.kode}.pdf`, window.KasirPrint.receiptPdf(r, r.lebar || 58)); } catch (e) { toast('Gagal membuat PDF: ' + e.message); }
}
X = views({ db, $, esc, rp, num, toast, modal, lbl, isAdmin, getStore: () => getStore(), printReceiptUI: (...a) => X.printReceiptUI(...a), sharePdf: r => sharePdf(r) });

// ---------- auth & kerangka ----------
async function start() {
  $('#app').innerHTML = `<div class="splash"><div style="font-size:56px">🛍️</div><h1 style="margin:0">${esc(localStorage.getItem('kasirku_toko') || 'KasirKu')}</h1><p>Aplikasi POS &amp; Kelola Stok Praktis untuk UMKM</p><small>Catat Kasir · Stok Real-time · Laporan Untung</small><small id="sp">${ONLINE_ONLY ? 'Mode Online' : 'Mode Offline Siap'}</small></div>`;
  await new Promise(r => setTimeout(r, 900));
  const { data } = await db.auth.getSession();
  if (!data.session) return loginView();
  const uid = data.session.user.id; let p = null;
  try {
    let r = await db.from('profiles').select('nama,role,aktif').eq('id', uid).maybeSingle();
    if (r.error) r = await db.from('profiles').select('nama,role').eq('id', uid).maybeSingle(); // database belum dimigrasi
    p = r.data;
  } catch {}
  if (p) localStorage.setItem('kasirku_me', JSON.stringify(p)); else if (!ONLINE_ONLY && !navigator.onLine) p = JSON.parse(localStorage.getItem('kasirku_me') || 'null');
  if (!p) { toast('Profil tidak ditemukan'); await db.auth.signOut(); return loginView(); }
  if (p.aktif === false) { await db.auth.signOut(); loginView(); return toast('Akun belum aktif atau dinonaktifkan. Hubungi admin.'); }
  me = { ...p, id: uid }; await getStore(); shell(); if (!ONLINE_ONLY) syncQueue();
}
function loginView() {
  $('#app').innerHTML = `
    <div class="login">
      <h2 class="or">${esc(localStorage.getItem('kasirku_toko') || 'KasirKu')}</h2>

      <label>Email</label>
      <input
        id="e"
        type="email"
        autocomplete="username"
        placeholder="Masukkan email"
      >

      <label>Password</label>
      <div style="position:relative; width:100%;">
        <input
          id="p"
          type="password"
          autocomplete="off"
          autocorrect="off"
          autocapitalize="off"
          spellcheck="false"
          placeholder="Masukkan password"
          style="width:100%; box-sizing:border-box; padding-right:50px;"
        >

        <button
          type="button"
          id="togglePassword"
          aria-label="Tampilkan password"
          aria-pressed="false"
          style="
            position:absolute;
            right:8px;
            top:50%;
            transform:translateY(-50%);
            border:none;
            background:transparent;
            cursor:pointer;
            font-size:20px;
            padding:6px;
            width:auto;
          "
        >👁️</button>
      </div>

      <br><br>
      <button class="btn full" id="go">Masuk</button>
    </div>
  `;
  // Tampilkan / sembunyikan password
  const passwordInput = $('#p');
  const toggle = $('#togglePassword');

  toggle.onclick = () => {
    const tampil = passwordInput.type === 'password';

    passwordInput.type = tampil ? 'text' : 'password';
    toggle.textContent = tampil ? '🙈' : '👁️';
    toggle.setAttribute(
      'aria-label',
      tampil ? 'Sembunyikan password' : 'Tampilkan password'
    );
    toggle.setAttribute('aria-pressed', String(tampil));
  };

  // Proses login
  const go = async () => {
    const email = $('#e').value.trim();
    const password = $('#p').value;

    if (!email || !password) {
      toast('Email dan password wajib diisi');
      return;
    }

    const { error } = await db.auth.signInWithPassword({
      email,
      password
    });

    if (error) {
      toast('Login gagal: ' + error.message);
      console.error('Supabase login error:', error);
    } else {
      start();
    }
  };

  $('#go').onclick = go;

  $('#p').onkeydown = e => {
    if (e.key === 'Enter') go();
  };
}
function shell() {
  const NAMA = { hpp: 'HPP', akun: 'Akun' }, tabs = ['dashboard', 'kasir', 'barang', 'transaksi', ...(isAdmin() ? ['laporan', 'hpp', 'akun', 'pengaturan'] : []), 'profil'];
  $('#app').innerHTML = `<header><b class="or" id="hn">${esc(STORE?.nama_toko || localStorage.getItem('kasirku_toko') || 'KasirKu')}</b><span class="mut"><b id="qb"></b> ${esc(me.nama)} (${me.role}) <button class="btn ghost sm" id="out">Keluar</button></span></header>
  <nav>${tabs.map(t => `<button data-t="${t}" class="${t === tab ? 'on' : ''}">${NAMA[t] || t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</nav><div id="main"></div>`;
  $('#out').onclick = async () => { await db.auth.signOut(); me = null; STORE = null; tab = 'kasir'; loginView(); };
  document.querySelectorAll('nav button').forEach(b => b.onclick = () => { tab = b.dataset.t; shell(); });
  ({ kasir, barang, laporan, dashboard: X.dashboard, transaksi: X.transaksi, pengaturan: X.pengaturan, hpp: X.hpp, akun: X.akun, profil })[tab](); badge();
}

// ---------- data barang ----------
async function getProducts(q = '', cat = null, aktif = true) {
  let r = db.from('v_products').select('*').eq('aktif', aktif);
  if (cat) r = r.eq('category_id', cat);
  q = q.trim().replace(/[,()%*]/g, ' ');
  if (q) r = r.or(`nama.ilike.%${q}%,sku.ilike.%${q}%,barcode.ilike.%${q}%`);
  const { data, error } = await r.order('nama'); if (error) throw error; return data;
}
const getCats = async () => (await db.from('categories').select('*').order('nama')).data || [];
const thumb = p => p.gambar_url ? `<img src="${esc(p.gambar_url)}" alt="" onerror="this.outerHTML='<div class=ph>📦</div>'">` : '<div class="ph">📦</div>';

async function scan(cb) {
  if (!navigator.mediaDevices) return toast('Kamera tidak tersedia (butuh HTTPS/localhost). Ketik barcode manual.');
  if (!('BarcodeDetector' in window)) {
    if (!window.Html5Qrcode) return toast('Browser ini belum mendukung scan kamera. Ketik barcode manual.');
    const F = window.Html5QrcodeSupportedFormats, fm = F ? [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.CODE_39, F.CODE_93, F.ITF, F.QR_CODE] : null;
    const mm = modal('<h3>Scan barcode</h3><p class="mut">Arahkan kamera ke barcode batang atau QR. Dekatkan sampai garisnya terlihat jelas.</p><div id="rd"></div>'), h = new Html5Qrcode('rd', fm ? { formatsToSupport: fm, useBarCodeDetectorIfSupported: true, verbose: false } : undefined);
    const iv = setInterval(() => { if (!mm.isConnected) { clearInterval(iv); h.stop().catch(() => {}); } }, 500);
    return h.start({ facingMode: 'environment' }, { fps: 12, qrbox: (w, hh) => ({ width: Math.floor(Math.min(w, 320) * 0.9), height: Math.floor(Math.min(hh, 200) * 0.6) }) }, t => { h.stop().catch(() => {}); mm.remove(); cb(t); }).catch(() => { toast('Kamera tidak bisa diakses'); mm.remove(); });
  }
  const m = modal('<h3>Scan barcode</h3><video id="v" playsinline style="width:100%;border-radius:12px"></video>');
  let stream, on = true;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    const v = m.querySelector('#v'); v.srcObject = stream; await v.play();
    const det = new BarcodeDetector();
    const loop = async () => { if (!on || !m.isConnected) return stop(); try { const r = await det.detect(v); if (r[0]?.rawValue) { stop(); m.remove(); return cb(r[0].rawValue); } } catch {} setTimeout(loop, 250); };
    loop();
  } catch { toast('Kamera tidak bisa diakses'); m.remove(); }
  function stop() { on = false; stream?.getTracks().forEach(t => t.stop()); }
}
function cashDialog(title, label, note) {
  return new Promise(res => {
    const m = modal(`<h3>${title}</h3><label>${label}</label><input id="a" type="number" min="0" value="0">${note ? '<label>Catatan (opsional)</label><input id="n">' : ''}<br><div class="row"><button class="btn ghost" id="x">Batal</button><button class="btn" id="ok">${title}</button></div>`);
    m.querySelector('#x').onclick = () => { m.remove(); res(null); };
    m.querySelector('#ok').onclick = () => { const r = [Math.max(0, parseInt(m.querySelector('#a').value) || 0), m.querySelector('#n')?.value.trim() || null]; m.remove(); res(r); };
  });
}

// ---------- KASIR ----------
async function kasir() {
  const el = $('#main'); let shift, prods = [], q = '', busy = false, timer, cat = null, cats = [], lastNet = false; const cart = {}, known = {};
  const total = () => Object.entries(cart).reduce((s, [id, n]) => s + known[id].harga_jual * n, 0);
  const cnt = () => Object.values(cart).reduce((a, b) => a + b, 0);
  async function load() {
    try {
      const { data, error } = await db.from('shifts').select('id,nama_shift,kas_awal').is('waktu_tutup', null).maybeSingle(); if (error) throw error;
      shift = data; if (shift) { cats = await getCats(); prods = await getProducts(q, cat); prods.forEach(p => known[p.id] = p); if (!ONLINE_ONLY) localStorage.setItem('kasirku_cache', JSON.stringify({ shift, prods })); }
    } catch (e) { const c = ONLINE_ONLY ? null : JSON.parse(localStorage.getItem('kasirku_cache') || 'null'); if (c) { shift = c.shift; prods = c.prods; prods.forEach(p => known[p.id] = p); toast('Mode offline: memakai data tersimpan'); } else toast(navigator.onLine ? 'Gagal memuat: ' + e.message : 'Tidak ada koneksi internet.'); }
    draw();
  }
  function addToCart(p) {
    const c = cart[p.id] || 0;
    if (p.stok <= 0) { toast(`${p.nama} habis.`); return false; }
    if (c >= p.stok) { toast(`Stok ${p.nama} tersisa ${p.stok}.`); return false; }
    cart[p.id] = c + 1; return true;
  }
  // Scan kamera / scanner barcode (mengetik angka lalu Enter): barang yang barcode/SKU-nya sama persis langsung masuk keranjang
  async function scanAdd(code, allowSingle) {
    q = code; $('#q').value = code; await refresh();
    const hit = prods.find(p => p.barcode === code || p.sku === code) || (allowSingle && prods.length === 1 ? prods[0] : null);
    if (hit) { if (addToCart(hit)) toast(`Ditambahkan: ${hit.nama}`); q = ''; $('#q').value = ''; await refresh(); }
    else if (!prods.length) toast('Barang dengan barcode itu tidak ditemukan.');
  }
  function draw() {
    if (!shift) { el.innerHTML = '<div class="empty"><h2>Toko belum dibuka</h2><p>Buka toko dulu supaya transaksi bisa dicatat.</p><button class="btn" id="op">Buka toko</button></div>'; $('#op').onclick = openShift; return; }
    el.innerHTML = `<div class="row" style="align-items:center"><b>Shift ${esc(shift.nama_shift)}</b><button class="btn ghost sm" id="cl" style="flex:0 0 auto">Tutup toko</button></div>
    <div class="row"><input id="q" placeholder="Cari nama, SKU, atau scan barcode" value="${esc(q)}" enterkeyhint="search"><button class="btn sq" id="sc" aria-label="Scan barcode">▦</button></div><div id="kc"></div><div id="list"></div><div id="cart"></div>`;
    $('#cl').onclick = closeShift; kc(); $('#sc').onclick = () => scan(c => scanAdd(c, false));
    $('#q').oninput = e => { q = e.target.value; clearTimeout(timer); timer = setTimeout(refresh, 400); };
    $('#q').onkeydown = e => { if (e.key !== 'Enter') return; e.preventDefault(); clearTimeout(timer); const c = e.target.value.trim(); if (c) scanAdd(c, true); };
    $('#list').onclick = e => { const b = e.target.closest('[data-a]'); if (!b) return; const p = known[b.dataset.id], c = cart[p.id] || 0;
      if (b.dataset.a === 'inc') addToCart(p); else { c <= 1 ? delete cart[p.id] : cart[p.id] = c - 1; } list(); };
    list();
  }
  function kc() { const k = $('#kc'); if (!k) return; k.innerHTML = [`<span class="chip ${cat ? '' : 'on'}" data-c="">Semua</span>`, ...cats.map(c => `<span class="chip ${cat === c.id ? 'on' : ''}" data-c="${c.id}">${esc(c.nama)}</span>`)].join('');
    k.onclick = e => { const c = e.target.closest('.chip'); if (!c) return; cat = c.dataset.c ? +c.dataset.c : null; kc(); refresh(); }; }
  async function refresh() { try { prods = await getProducts(q, cat); prods.forEach(p => known[p.id] = p); list(); } catch (e) { toast(e.message); } }
  function list() {
    if (!$('#list')) return;
    $('#list').innerHTML = prods.length ? prods.map(p => { const n = cart[p.id] || 0;
      return `<div class="card">${thumb(p)}<div class="grow"><b>${esc(p.nama)}</b><div class="or">${rp(p.harga_jual)}</div><div class="mut">${p.stok <= 0 ? 'Stok habis' : `Stok ${p.stok} ${esc(p.satuan)}`}</div></div>
      ${p.stok <= 0 ? '' : n ? `<div class="qty"><button data-a="dec" data-id="${p.id}">−</button><b>${n}</b><button data-a="inc" data-id="${p.id}">+</button></div>` : `<div class="qty"><button data-a="inc" data-id="${p.id}">+</button></div>`}</div>`; }).join('') : '<p class="empty">Tidak ada barang yang cocok.</p>';
    $('#cart').style.display = cnt() ? 'flex' : 'none';
    $('#cart').innerHTML = `<div><div class="mut">${Object.keys(cart).length} barang (${cnt()} item)</div><b style="font-size:18px">${rp(total())}</b></div><button class="btn" id="pay">Bayar</button>`;
    $('#pay').onclick = checkout;
  }
  async function rpc(fn, params) { lastNet = false; busy = true; try { const { data, error } = await db.rpc(fn, params); if (error) throw error; return data; } catch (e) { lastNet = /fetch|network/i.test(e.message); toast(e.message); return null; } finally { busy = false; } }
  async function openShift() { const r = await cashDialog('Buka toko', 'Kas awal (Rp)'); if (!r) return; if ((await rpc('open_shift', { p_kas_awal: r[0] })) !== null) load(); }
  async function closeShift() {
    const r = await cashDialog('Tutup toko', 'Kas akhir / hitungan uang fisik (Rp)', true); if (!r) return;
    const d = await rpc('close_shift', { p_kas_akhir: r[0], p_catatan: r[1] }); if (!d) return; const x = d[0], s = num(x.selisih);
    const m = modal(`<h3>Toko ditutup</h3><div class="kv"><span>Modal awal</span><span>${rp(x.modal_awal)}</span></div><div class="kv"><span>Penjualan tunai</span><span>${rp(x.total_tunai)}</span></div><div class="kv"><span>Kas seharusnya</span><span>${rp(x.kas_seharusnya)}</span></div><div class="kv"><span>Kas dihitung</span><span>${rp(x.kas_hitung)}</span></div><hr><div class="kv"><b>Selisih</b><b style="color:var(--${s === 0 ? 'g' : 'r'})">${rp(s)}</b></div><br><button class="btn full" id="ok">OK</button>`);
    m.querySelector('#ok').onclick = () => { m.remove(); Object.keys(cart).forEach(k => delete cart[k]); load(); };
  }
  // Setelah gagal bayar (mis. stok berubah), samakan keranjang dengan stok terbaru
  async function syncCart() {
    const ids = Object.keys(cart).map(Number); if (!ids.length) return;
    const { data } = await db.from('v_products').select('*').in('id', ids);
    (data || []).forEach(p => { known[p.id] = p; if (p.stok <= 0 || !p.aktif) delete cart[p.id]; else if (cart[p.id] > p.stok) cart[p.id] = p.stok; });
    ids.forEach(id => { if (!(data || []).some(p => p.id === id)) delete cart[id]; });
    list();
  }
  async function checkout() {
    if (!cnt()) return;
    const st = await getStore(); let metode = 'tunai';
    const m = modal(`<h3>Pembayaran</h3><div class="mut" id="sum"></div><div id="ci"></div>
    <div class="kv" style="margin-top:6px"><b>Total</b><b class="or" id="tt" style="font-size:24px"></b></div>
    <div style="margin:10px 0">${['tunai', 'qris', 'transfer'].map(k => `<span class="chip ${k === metode ? 'on' : ''}" data-m="${k}">${k.toUpperCase()}</span>`).join('')}</div>
    <div id="cash"><label>Uang diterima (Rp)</label><input id="b" type="number" min="0" inputmode="numeric"><div style="margin:8px 0" id="quick"></div></div>
    <div id="qr" style="display:none"></div><div id="tf" style="display:none"></div>
    <div id="kb" class="mut"></div><br><button class="btn full" id="go">Bayar sekarang</button><button class="btn ghost full" id="bt" style="margin-top:8px">Kembali ke keranjang</button>`);
    const b = m.querySelector('#b'), go = m.querySelector('#go'), g = x => m.querySelector(x);
    const rekening = Array.isArray(st.rekening) ? st.rekening : [];
    g('#qr').innerHTML = st.qris_url ? `<div class="qris"><img src="${esc(st.qris_url)}" alt="QRIS ${esc(st.nama_toko || '')}"><div class="mut">Minta pembeli scan QRIS ini, lalu pastikan pembayaran sudah masuk sebelum menekan tombol di bawah.</div></div>` : '<div class="warn">QRIS belum diatur. Admin bisa mengunggahnya di Pengaturan &gt; Pembayaran.</div>';
    g('#tf').innerHTML = rekening.length ? rekening.map((r, i) => `<div class="kv bank"><span><b>${esc(r.bank)}</b><br>${esc(r.no)}<br><span class="mut">a.n. ${esc(r.an || '-')}</span></span><button class="btn ghost sm" data-cp="${i}">Salin</button></div>`).join('') + '<div class="mut">Pastikan uang sudah masuk sebelum menekan tombol di bawah.</div>' : '<div class="warn">Rekening belum diatur. Admin bisa menambahkannya di Pengaturan &gt; Pembayaran.</div>';
    const t = () => total();
    const items = () => Object.entries(cart).map(([id, n]) => `<div class="ci" data-id="${id}"><div class="grow"><b>${esc(known[id].nama)}</b><div class="mut">${rp(known[id].harga_jual)} × ${n} = <b>${rp(known[id].harga_jual * n)}</b></div></div><div class="qty"><button data-q="dec" aria-label="Kurangi">−</button><b>${n}</b><button data-q="inc" aria-label="Tambah">+</button><button data-q="del" aria-label="Hapus dari keranjang" style="background:var(--rs);color:var(--r)">✕</button></div></div>`).join('');
    const upd = () => { const tot = t(), v = parseInt(b.value), ok = cnt() > 0 && (metode !== 'tunai' || v >= tot); go.disabled = !ok;
      g('#kb').innerHTML = metode !== 'tunai' ? 'Pembayaran non-tunai dianggap pas.' : isNaN(v) ? 'Masukkan uang yang diterima' : v >= tot ? `<b style="color:var(--g)">Kembalian: ${rp(v - tot)}</b>` : `<b style="color:var(--r)">Uang kurang ${rp(tot - v)}</b>`; };
    const render = () => {
      if (!cnt()) { m.remove(); list(); return toast('Keranjang kosong. Pembayaran dibatalkan.'); }
      g('#sum').textContent = `${Object.keys(cart).length} barang · ${cnt()} item`; g('#ci').innerHTML = items(); g('#tt').textContent = rp(t());
      g('#quick').innerHTML = `<span class="chip" data-v="${t()}">Uang pas</span><span class="chip" data-v="50000">Rp50.000</span><span class="chip" data-v="100000">Rp100.000</span>`; upd(); list();
    };
    const setMetode = k => { metode = k; m.querySelectorAll('[data-m]').forEach(x => x.classList.toggle('on', x.dataset.m === k)); g('#cash').style.display = k === 'tunai' ? '' : 'none'; g('#qr').style.display = k === 'qris' ? '' : 'none'; g('#tf').style.display = k === 'transfer' ? '' : 'none'; go.textContent = k === 'tunai' ? 'Bayar sekarang' : 'Pembayaran sudah diterima'; upd(); };
    m.onclick = e => { if (e.target === m) return m.remove();
      const qb = e.target.closest('[data-q]'); if (qb) { const id = qb.closest('[data-id]').dataset.id, p = known[id], n = cart[id] || 0;
        if (qb.dataset.q === 'inc') addToCart(p); else if (qb.dataset.q === 'dec') { n <= 1 ? delete cart[id] : cart[id] = n - 1; } else delete cart[id]; return render(); }
      const cp = e.target.closest('[data-cp]'); if (cp) { const no = rekening[+cp.dataset.cp].no; (navigator.clipboard?.writeText(no) || Promise.reject()).then(() => toast('Nomor disalin: ' + no)).catch(() => toast('Nomor: ' + no)); return; }
      const c = e.target.closest('.chip'); if (!c) return; if (c.dataset.m) setMetode(c.dataset.m); else if (c.dataset.v) { b.value = c.dataset.v; upd(); } };
    g('#bt').onclick = () => m.remove(); b.oninput = upd; render();
    go.onclick = async () => {
      if (!cnt()) return;
      if (ONLINE_ONLY && !navigator.onLine) return toast('Tidak ada koneksi internet. Transaksi hanya bisa dicatat saat online.');
      go.disabled = true; const tot = t(), bayar = metode === 'tunai' ? parseInt(b.value) : null;
      const snap = Object.entries(cart).map(([k, n]) => ({ nama_produk: known[k].nama, jumlah: n, harga_satuan: known[k].harga_jual, subtotal: known[k].harga_jual * n }));
      const items = Object.entries(cart).map(([k, n]) => ({ product_id: +k, jumlah: n }));
      const id = navigator.onLine ? await rpc('create_sale', { p_items: items, p_bayar: bayar, p_metode: metode }) : null;
      if (id === null) {
        if (ONLINE_ONLY) { await syncCart(); if (m.isConnected) render(); return; } // tetap di halaman pembayaran supaya bisa diperbaiki
        m.remove(); if (navigator.onLine && !lastNet) return refresh();
        enqueue({ p_client_id: crypto.randomUUID(), p_items: items.map(i => ({ ...i, harga_satuan: known[i.product_id].harga_jual })), p_metode: metode, p_bayar: bayar, p_waktu: new Date().toISOString() });
        items.forEach(i => known[i.product_id].stok -= i.jumlah); Object.keys(cart).forEach(k => delete cart[k]); toast('Offline: transaksi disimpan, dikirim otomatis saat online'); return list(); }
      Object.keys(cart).forEach(k => delete cart[k]); m.remove();
      const kode = 'TRK-' + String(id).padStart(5, '0'), r = { toko: st, kode, waktu: wibStr(Date.now()), metode, items: snap, total: tot, bayar: metode === 'tunai' ? bayar : tot, kembalian: metode === 'tunai' ? bayar - tot : 0, lebar: st.lebar_kertas, rp };
      const done = modal(`<h3>Transaksi berhasil</h3><div class="kv"><span>Kode</span><span>${kode}</span></div><div class="kv"><span>Total</span><span>${rp(tot)}</span></div><div class="kv"><span>Metode</span><span>${metode.toUpperCase()}</span></div>${metode === 'tunai' ? `<div class="kv"><b>Kembalian</b><b>${rp(bayar - tot)}</b></div>` : ''}<br><div class="row"><button class="btn" id="pt">Cetak struk</button><button class="btn ghost" id="pf">Bagikan PDF</button></div><button class="btn ghost full" id="ok">Selesai</button>`);
      done.querySelector('#ok').onclick = () => done.remove(); done.querySelector('#pf').onclick = () => sharePdf(r);
      done.querySelector('#pt').onclick = async () => { if (await X.printReceiptUI(r)) return; done.classList.add('printme'); window.print(); };
      refresh();
    };
  }
  load();
}

// ---------- BARANG ----------
async function barang() {
  const el = $('#main'); let cats = await getCats(), q = '', cat = null, aktif = true, timer;
  el.innerHTML = `<div class="row"><input id="q" placeholder="Cari nama, SKU, atau barcode"><button class="btn sq" id="sc">▦</button></div>
  ${isAdmin() ? '<div class="row"><button class="btn" id="add">+ Tambah barang baru</button><button class="btn ghost" id="kat">Kelola kategori</button></div>' : ''}
  <div id="sm"></div><div id="chips"></div><div class="mut" id="cnt" style="margin:4px 0"></div><div id="list"></div>`;
  $('#q').oninput = e => { q = e.target.value; clearTimeout(timer); timer = setTimeout(load, 400); };
  $('#sc').onclick = () => scan(c => { q = c; $('#q').value = c; load(); });
  if (isAdmin()) { $('#add').onclick = () => form(); $('#kat').onclick = manageCats; }
  $('#chips').onclick = e => { const c = e.target.closest('.chip'); if (!c) return; if ('a' in c.dataset) aktif = c.dataset.a === '1'; else cat = c.dataset.c ? +c.dataset.c : null; load(); };
  $('#list').onclick = async e => {
    const b = e.target.closest('[data-act]'); if (!b) return; const p = items.find(x => x.id == b.dataset.id);
    if (b.dataset.act === 'edit') form(p);
    if (b.dataset.act === 'hist') X.history(p);
    if (b.dataset.act === 'label') X.labelModal(p, load);
    if (b.dataset.act === 'tog') { if (!confirm(p.aktif ? `Nonaktifkan ${p.nama}? Barang tidak muncul di Kasir.` : `Aktifkan ${p.nama}?`)) return;
      const { data, error } = await db.from('products').update({ aktif: !p.aktif }).eq('id', p.id).select('id'); if (error) toast(friendly(error)); else if (!data.length) toast('Ditolak. Pastikan login sebagai admin.'); load(); }
    if (b.dataset.act === 'stock') stock(p);
  };
  let items = [];
  async function load() {
    $('#chips').innerHTML = [`<span class="chip ${cat ? '' : 'on'}" data-c="">Semua</span>`, ...cats.map(c => `<span class="chip ${cat === c.id ? 'on' : ''}" data-c="${c.id}">${esc(c.nama)}</span>`),
      ...(isAdmin() ? [`<br><span class="chip ${aktif ? 'on' : ''}" data-a="1">Aktif</span><span class="chip ${aktif ? '' : 'on'}" data-a="0">Nonaktif</span>`] : [])].join('');
    try { items = await getProducts(q, cat, aktif); } catch (e) { return toast('Gagal memuat barang: ' + e.message); }
    const { data: sm } = await db.from('v_stock_summary').select('*').maybeSingle(); const S = sm || {};
    $('#sm').innerHTML = `<div class="mut">Kondisi stok gudang (${num(S.total_item)} item)</div><div class="grid" style="margin:4px 0 8px">${box('Stok aman', num(S.stok_aman))}${box('Hampir habis', num(S.hampir_habis))}${box('Habis', num(S.stok_habis))}</div>`; $('#cnt').textContent = items.length + ' barang';
    $('#list').innerHTML = items.length ? items.map(p => `<div class="card" style="display:block"><div style="display:flex;gap:10px">${thumb(p)}<div class="grow"><b>${esc(p.nama)}</b><div class="mut">SKU ${esc(p.sku || '-')} | Sisa ${p.stok} ${esc(p.satuan)}</div><div class="mut">${esc(p.kategori || '')}</div></div><span class="st ${p.aktif ? p.status_stok : ''}" style="height:fit-content">${p.aktif ? { aman: 'Stok Aman', menipis: 'Hampir Habis', habis: 'Stok Habis!' }[p.status_stok] : 'Nonaktif'}</span></div>
      <div class="grid" style="margin:8px 0"><div class="box"><span class="mut">Modal</span><b>${rp(p.harga_beli)}</b></div><div class="box"><span class="mut">Jual</span><b class="or">${rp(p.harga_jual)}</b></div><div class="box"><span class="mut">Margin</span><b style="color:var(--${p.margin >= 0 ? 'g' : 'r'})">${rp(p.margin)}</b></div></div>
      ${isAdmin() ? `<button class="btn ghost sm" data-act="stock" data-id="${p.id}">+ Stok / Sesuaikan</button> <button class="btn ghost sm" data-act="hist" data-id="${p.id}">Riwayat</button> <button class="btn ghost sm" data-act="label" data-id="${p.id}">Label</button> <button class="btn ghost sm" data-act="edit" data-id="${p.id}">Edit</button> <button class="btn ghost sm" data-act="tog" data-id="${p.id}">${p.aktif ? 'Nonaktifkan' : 'Aktifkan'}</button>` : ''}</div>`).join('') : '<p class="empty">Tidak ada barang.</p>';
  }
  async function stock(p) {
    const m = modal(`<h3>${esc(p.nama)}</h3><p class="mut">Stok sekarang: ${p.stok} ${esc(p.satuan)}</p><label>Tambah stok (barang masuk)</label><input id="in" type="number" min="1"><label>Atau sesuaikan stok menjadi (hasil stok opname)</label><input id="adj" type="number" min="0"><label>Catatan (opsional)</label><input id="n"><br><button class="btn full" id="ok">Simpan</button>`);
    m.querySelector('#ok').onclick = async () => { const i = parseInt(m.querySelector('#in').value), a = parseInt(m.querySelector('#adj').value), n = m.querySelector('#n').value.trim() || null;
      if (!(i > 0) && isNaN(a)) return toast('Isi salah satu kolom');
      const { error } = i > 0 ? await db.rpc('restock_product', { p_product_id: p.id, p_jumlah: i, p_catatan: n }) : await db.rpc('adjust_stock', { p_product_id: p.id, p_stok_baru: a, p_catatan: n });
      if (error) return toast(error.message); m.remove(); load(); };
  }
  function form(p) {
    const SAT = ['Pcs', 'Pack', 'Dus', 'Sak', 'Kg', 'Liter', 'Botol', 'Bungkus', 'Tray'], sat = p?.satuan || 'Pcs';
    const m = modal(`<h3>${p ? 'Edit barang' : 'Tambah barang baru'}</h3>
    <label>Foto barang</label><input id="img" type="file" accept="image/*">
    <label>Nama barang</label><input id="nama" value="${esc(p?.nama)}"><label>SKU (opsional)</label><input id="sku" value="${esc(p?.sku)}">
    <label>Barcode (opsional)</label><div class="row"><input id="bc" value="${esc(p?.barcode)}" inputmode="numeric"><button class="btn sq" id="sb" aria-label="Scan barcode">▦</button><button class="btn sq" id="gb" title="Buat barcode otomatis" aria-label="Buat barcode otomatis">🎲</button></div><div style="text-align:center"><canvas id="bcv" style="max-width:100%;display:none"></canvas></div>
    <label>Kategori</label><select id="cat"><option value="">Tanpa kategori</option>${cats.map(c => `<option value="${c.id}" ${p?.category_id === c.id ? 'selected' : ''}>${esc(c.nama)}</option>`).join('')}</select>
    <label>Satuan</label><select id="sat">${[...new Set([...SAT, sat])].map(s => `<option ${s === sat ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
    <div class="row"><div><label>Harga modal (Rp)</label><input id="beli" type="number" min="0" value="${p ? Math.round(p.harga_beli) : ''}"></div><div><label>Harga jual (Rp)</label><input id="jual" type="number" min="1" value="${p ? Math.round(p.harga_jual) : ''}"></div></div>
    <div id="mg" class="mut"></div><label>Batas stok minimum</label><input id="min" type="number" min="0" value="${p?.stok_minimum ?? 5}">
    <p class="mut" style="background:var(--os);padding:10px;border-radius:12px">Stok tidak diisi di sini. Gunakan tombol "+ Stok" agar tercatat di riwayat stok.</p><button class="btn full" id="ok">${p ? 'Simpan perubahan' : 'Simpan barang'}</button>`);
    const g = s => m.querySelector(s), mg = () => { const b = +g('#beli').value, j = +g('#jual').value; g('#mg').innerHTML = g('#beli').value && g('#jual').value ? (j >= b ? `<b style="color:var(--g)">Margin ${rp(j - b)}</b>` : `<b style="color:var(--r)">Rugi ${rp(b - j)} per unit</b>`) : ''; };
    g('#beli').oninput = g('#jual').oninput = mg; mg(); const pv = () => { const v = g('#bc').value.trim(), cv = g('#bcv'); if (!v || !window.KasirBarcode) { cv.style.display = 'none'; return; } try { KasirBarcode.draw(cv, v, { height: 50, fontSize: 12 }); cv.style.display = ''; } catch { cv.style.display = 'none'; } };
    g('#bc').oninput = pv; g('#gb').onclick = () => { g('#bc').value = KasirBarcode.genEan13(); pv(); }; g('#sb').onclick = () => scan(c => { g('#bc').value = c; pv(); }); pv();
    g('#ok').onclick = async () => {
      const nama = g('#nama').value.trim(), beli = parseInt(g('#beli').value), jual = parseInt(g('#jual').value);
      if (!nama) return toast('Nama barang wajib diisi'); if (isNaN(beli) || !(jual > 0)) return toast('Harga modal & jual wajib diisi (jual > 0)');
      g('#ok').disabled = true;
      try {
        let url = p?.gambar_url || null; let f = g('#img').files[0]; if (f) f = await shrink(f);
        if (f) { const ext = (f.name.split('.').pop() || 'jpg').toLowerCase(), path = `products/${Date.now()}.${ext}`;
          const { error } = await db.storage.from('product-images').upload(path, f, { contentType: f.type, upsert: true }); if (error) throw error; url = db.storage.from('product-images').getPublicUrl(path).data.publicUrl; }
        const row = { nama, sku: g('#sku').value.trim() || null, barcode: g('#bc').value.trim() || null, category_id: g('#cat').value ? +g('#cat').value : null, satuan: g('#sat').value, gambar_url: url, harga_beli: beli, harga_jual: jual, stok_minimum: parseInt(g('#min').value) || 0 };
        const { data, error } = p ? await db.from('products').update(row).eq('id', p.id).select('id') : await db.from('products').insert(row).select('id');
        if (error) throw error; if (!data.length) throw new Error('Perubahan ditolak. Pastikan login sebagai admin.');
        m.remove(); load();
      } catch (e) { toast(friendly(e)); g('#ok').disabled = false; }
    };
  }
  function manageCats() {
    const m = modal('<h3>Kelola kategori</h3><div class="row"><input id="n" placeholder="Nama kategori baru"><button class="btn" id="ad" style="flex:0 0 auto">Tambah</button></div><div id="cl"></div>');
    const draw = () => m.querySelector('#cl').innerHTML = cats.length ? cats.map(c => `<div class="kv"><span>${esc(c.nama)}</span><button class="btn ghost sm" data-d="${c.id}">Hapus</button></div>`).join('') : '<p class="mut">Belum ada kategori.</p>'; draw();
    m.querySelector('#ad').onclick = async () => { const n = m.querySelector('#n').value.trim(); if (!n) return; const { error } = await db.from('categories').insert({ nama: n }); if (error) return toast(error.code === '23505' ? `Kategori "${n}" sudah ada.` : friendly(error)); m.querySelector('#n').value = ''; cats = await getCats(); draw(); load(); };
    m.querySelector('#cl').onclick = async e => { const id = e.target.dataset.d; if (!id || !confirm('Hapus kategori? Barang menjadi "Tanpa kategori".')) return; const { data, error } = await db.from('categories').delete().eq('id', id).select('id'); if (error || !data.length) return toast(error ? friendly(error) : 'Hapus ditolak.'); cats = await getCats(); draw(); load(); };
  }
  load();
}

const box = (x, y, cl = '') => `<div class="box"><span class="mut">${x}</span><b class="${cl}">${y}</b></div>`;
// ---------- OFFLINE (antrean transaksi -> sync_sale) ----------
const QK = 'kasirku_q', getQ = () => JSON.parse(localStorage.getItem(QK) || '[]');
const setQ = v => { localStorage.setItem(QK, JSON.stringify(v)); badge(); };
const enqueue = t => setQ([...getQ(), t]);
function badge() { const b = $('#qb'); if (b) b.textContent = !ONLINE_ONLY && getQ().length ? `⏳ ${getQ().length} menunggu sinkron` : ''; }
let syncing = false;
async function syncQueue() {
  if (ONLINE_ONLY || syncing || !navigator.onLine || !me) return; syncing = true; let n = 0;
  for (const t of getQ()) {
    const { error } = await db.rpc('sync_sale', t);
    if (error) { if (/fetch|network/i.test(error.message)) break; toast('Transaksi offline ditolak: ' + error.message); setQ(getQ().slice(1)); continue; }
    n++; setQ(getQ().slice(1));
  }
  syncing = false; if (n) { toast(`${n} transaksi offline tersinkron`); if (tab === 'dashboard') X.dashboard(); }
}
window.addEventListener('online', syncQueue);

async function shrink(f) { // diperkecil lebar maks 800, JPEG kualitas 75 (sama seperti Flutter)
  try { const bm = await createImageBitmap(f), w = Math.min(800, bm.width), c = document.createElement('canvas'); c.width = w; c.height = Math.round(bm.height * w / bm.width);
    c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height); const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .75));
    return new File([b], f.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }); } catch { return f; }
}
const download = (name, blob) => { if (window.KasirNative?.isNative) return window.KasirNative.shareBlob(name, blob).catch(e => toast('Gagal menyimpan: ' + e.message)); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };

// ---------- PROFIL ----------
async function profil() {
  const s = await getStore();
  $('#main').innerHTML = `<div class="card"><div class="ph">👤</div><div class="grow"><b>${esc(me.nama)}</b><div class="mut">Peran: ${me.role}</div></div></div>
  <div class="card" style="display:block"><b>${esc(s.nama_toko || 'KasirKu')}</b><div class="mut">${esc(s.alamat || '-')} · ${esc(s.telepon || '-')}</div></div>
  <div class="card" style="display:block" id="pc"></div>
  ${ONLINE_ONLY ? '' : `<div class="card"><div class="grow">Transaksi offline menunggu: <b>${getQ().length}</b></div><button class="btn ghost sm" id="sy">Sinkronkan</button></div>`}<br><button class="btn full" id="lo">Keluar</button>`;
  X.printerCard($('#pc')); const sy = $('#sy'); if (sy) sy.onclick = async () => { await syncQueue(); profil(); }; $('#lo').onclick = () => $('#out').click();
}

// ---------- LAPORAN ----------
async function laporan() {
  const el = $('#main'); let per = 'bulanan', L = null; const td = iso(new Date()); let kd = td.slice(0, 8) + '01', ks = td;
  const range = () => { const n = new Date(), t = new Date(n.getFullYear(), n.getMonth(), n.getDate());
    return per === 'kustom' ? [new Date(kd + 'T00:00:00'), new Date(ks + 'T00:00:00')] : per === 'harian' ? [t, t] : per === 'mingguan' ? [new Date(t.getFullYear(), t.getMonth(), t.getDate() - ((t.getDay() + 6) % 7)), t] : [new Date(t.getFullYear(), t.getMonth(), 1), t]; };
  el.innerHTML = '<div class="noprint"><b>Pilih periode laporan</b><div style="margin:10px 0" id="ch"></div><div class="row" id="kr"><input type="date" id="kd"><input type="date" id="ks"></div><div class="row"><button class="btn" id="pdf">Unduh PDF</button><button class="btn ghost" id="csv">Unduh CSV (Excel)</button><button class="btn ghost" id="pr">Cetak</button></div></div><div id="rep"></div>';
  $('#kd').onchange = e => { kd = e.target.value; load(); }; $('#ks').onchange = e => { ks = e.target.value; load(); };
  $('#ch').onclick = e => { const c = e.target.closest('.chip'); if (c) { per = c.dataset.p; load(); } };
  const fname = ext => `laporan-kasirku-${per}-${iso(range()[0])}.${ext}`;
  $('#pr').onclick = () => { if (window.KasirNative?.isNative) return $('#pdf').click(); document.title = fname('').slice(0, -1); window.print(); };
  $('#csv').onclick = () => { if (!L) return; const S = L.S, rows = [['Laporan Penjualan ' + per], [L.periode], [], ['Total Omzet', num(S.total_omzet)], ['Laba Bersih', num(S.laba_bersih)], ['Margin %', num(S.margin_persen)], ['Jumlah Transaksi', num(S.jumlah_transaksi)], ['Produk Terjual', num(S.produk_terjual)], ['Rata-rata/Transaksi', num(S.rata_rata_transaksi)], [], ['Tanggal', 'Transaksi', 'Penjualan'], ...L.days.map(x => [x.tanggal, num(x.jumlah_transaksi), num(x.total_penjualan)]), [], ['Produk', 'Kategori', 'Terjual', 'Penjualan'], ...L.top.map(x => [x.nama_produk, x.nama_kategori, num(x.total_terjual), num(x.total_penjualan)]), [], ['Kategori', 'Omzet', 'Kontribusi %'], ...L.cats.map(x => [x.kategori, num(x.total_omzet), num(x.persen)])];
    download(fname('csv'), new Blob(['\ufeff' + rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n')], { type: 'text/csv;charset=utf-8' })); };
  $('#pdf').onclick = () => { if (!L) return; if (!window.jspdf) return toast('Library PDF belum termuat. Pakai tombol Cetak.'); const S = L.S, d = new window.jspdf.jsPDF(), at = () => (d.lastAutoTable ? d.lastAutoTable.finalY + 8 : 34), hs = { fillColor: [255, 138, 0] };
    d.setFontSize(16); d.text(L.toko, 14, 16); d.setFontSize(11); d.text('Laporan Penjualan ' + per[0].toUpperCase() + per.slice(1), 14, 23); d.setFontSize(9); d.text(L.periode, 14, 29);
    d.autoTable({ startY: at(), head: [['Ringkasan', '']], body: [['Total Omzet', rp(S.total_omzet)], ['Laba Bersih', rp(S.laba_bersih)], ['Margin', num(S.margin_persen) + '%'], ['Jumlah Transaksi', num(S.jumlah_transaksi)], ['Produk Terjual', num(S.produk_terjual) + ' pcs'], ['Rata-rata/Transaksi', rp(S.rata_rata_transaksi)]], headStyles: hs });
    d.autoTable({ startY: at(), head: [['Tanggal', 'Transaksi', 'Penjualan']], body: L.days.map(x => [lbl(new Date(x.tanggal + 'T00:00:00')), num(x.jumlah_transaksi), rp(x.total_penjualan)]), headStyles: hs });
    d.autoTable({ startY: at(), head: [['Produk', 'Kategori', 'Terjual', 'Penjualan']], body: L.top.map(x => [x.nama_produk, x.nama_kategori, num(x.total_terjual), rp(x.total_penjualan)]), headStyles: hs });
    d.autoTable({ startY: at(), head: [['Kategori', 'Omzet', 'Kontribusi']], body: L.cats.map(x => [x.kategori, rp(x.total_omzet), num(x.persen) + '%']), headStyles: hs });
    download(fname('pdf'), d.output('blob')); };
  async function load() {
    $('#ch').innerHTML = ['harian', 'mingguan', 'bulanan', 'kustom'].map(p => `<span class="chip ${p === per ? 'on' : ''}" data-p="${p}">${p[0].toUpperCase() + p.slice(1)}</span>`).join('');
    $('#kr').style.display = per === 'kustom' ? '' : 'none'; $('#kd').value = kd; $('#ks').value = ks;
    const [d, s] = range(); if (!(+d <= +s)) return toast('Tanggal awal harus sebelum tanggal akhir'); const r = { p_dari: iso(d), p_sampai: iso(s) };
    const res = await Promise.all([db.rpc('report_summary', r), db.rpc('report_daily', r), db.rpc('report_top_products', { ...r, p_limit: 5 }), db.rpc('report_top_categories', r), db.from('store_settings').select('nama_toko').maybeSingle()]);
    const bad = res.slice(0, 4).find(x => x.error); if (bad) return toast(bad.error.message);
    const S = res[0].data?.[0] || {}, days = res[1].data, toko = res[4].data?.nama_toko || 'KasirKu', periode = +d === +s ? lbl(d) : `Periode: ${lbl(d)} - ${lbl(s)}`;
    L = { S, days, top: res[2].data, cats: res[3].data, toko, periode };
    const mx = Math.max(1, ...days.map(x => num(x.total_penjualan))), tb = (h, rows) => `<table><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${h.length}">Tidak ada data.</td></tr>`}</table>`;
    $('#rep').innerHTML = `<h2 class="or" style="margin-bottom:0">${esc(toko)}</h2><b>Laporan Penjualan ${per[0].toUpperCase() + per.slice(1)}</b><div class="mut">${periode}</div><hr>
    <h3 class="or">Ringkasan</h3><div class="grid">${[['Total Omzet', rp(S.total_omzet)], ['Laba Bersih', rp(S.laba_bersih)], ['Margin', num(S.margin_persen) + '%'], ['Jumlah Transaksi', num(S.jumlah_transaksi) + ' trx'], ['Produk Terjual', num(S.produk_terjual) + ' pcs'], ['Rata-rata / Transaksi', rp(S.rata_rata_transaksi)]].map(([a, b]) => `<div class="box"><span class="mut">${a}</span><b>${b}</b></div>`).join('')}</div>
    <h3 class="or">Tren Penjualan</h3><div class="bars">${days.map(x => `<i title="${lbl(new Date(x.tanggal + 'T00:00:00'))}: ${rp(x.total_penjualan)}" class="${num(x.total_penjualan) === mx && mx > 1 ? 'top' : ''}" style="height:${Math.round(num(x.total_penjualan) / mx * 100)}%"></i>`).join('')}</div><div class="bl">${days.map(x => `<span>${+x.tanggal.slice(8)}</span>`).join('')}</div>
    <h3 class="or">Penjualan per Hari</h3>${tb(['Tanggal', 'Transaksi', 'Penjualan'], days.map(x => [lbl(new Date(x.tanggal + 'T00:00:00')), num(x.jumlah_transaksi), rp(x.total_penjualan)]))}
    <h3 class="or">5 Produk Terlaris</h3>${tb(['Produk', 'Kategori', 'Terjual', 'Penjualan'], L.top.map(x => [x.nama_produk, x.nama_kategori, num(x.total_terjual), rp(x.total_penjualan)]))}
    <h3 class="or">Kategori Terlaris</h3>${tb(['Kategori', 'Omzet', 'Kontribusi'], L.cats.map(x => [x.kategori, rp(x.total_omzet), num(x.persen) + '%']))}
    <p class="mut">Dicetak otomatis oleh KasirKu pada ${lbl(new Date())}</p>`;
  }
  load();
}

X = { ...X, ...modules({ db, $, esc, rp, num, toast, modal, isAdmin, getMe: () => me, cfg, friendly, loadStore: getStore, refreshStore, download }) };
start();
