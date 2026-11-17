// Fitur tambahan: Dashboard, Riwayat Transaksi, Riwayat Stok, Pengaturan Toko
function views(c) {
  const { db, $, esc, rp, num, toast, modal, lbl, isAdmin, can } = c;
  const wib = t => new Date(t).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const box = (a, b, cl = '') => `<div class="box"><span class="mut">${a}</span><b class="${cl}">${b}</b></div>`;

  async function dashboard() {
    const el = $('#main'); el.innerHTML = '<p class="empty">Memuat…</p>';
    const [d, s, low, bhn] = await Promise.all([db.rpc('dashboard_today'), db.from('v_stock_summary').select('*').maybeSingle(), db.from('low_stock_products').select('*').limit(20), can('hpp.lihat') ? db.from('hpp_bahan').select('nama,satuan,stok,stok_minimum') : { data: [] }]);
    if (d.error) return toast(d.error.message);
    const x = d.data[0] || {}, p = x.persen_vs_kemarin, S = s.data || {}, fq = n => (Math.round(num(n) * 100) / 100).toLocaleString('id-ID');
    const bahanRendah = (bhn.data || []).filter(b => num(b.stok_minimum) > 0 && num(b.stok) <= num(b.stok_minimum));
    const adm = can('modal.lihat'), bisaJual = can('transaksi.lihat') || can('transaksi.buat') || can('transaksi.semua') || can('laporan.lihat');   // Petugas Stok dll: tanpa angka penjualan
    el.innerHTML = `${bisaJual ? `<h3 style="margin:4px 0">Hari ini</h3><div class="grid">${box('Total Penjualan', rp(x.penjualan_hari_ini), 'or')}${adm ? box('Modal Barang Terjual', rp(x.modal_terjual)) + box('Laba Kotor', rp(x.estimasi_laba)) : box('vs Kemarin', p == null ? '-' : (p >= 0 ? '+' : '') + p + '%')}${box('Jumlah Transaksi', num(x.jumlah_transaksi))}${box('Produk Terjual', num(x.produk_keluar))}${adm ? box('Margin Laba Kotor', num(x.margin_persen) + '%') : box('Kemarin', rp(x.penjualan_kemarin))}</div>` : '<h3 style="margin:4px 0">Ringkasan stok</h3>'}
    <h3>Status stok</h3><div class="grid">${box('Aman', num(S.stok_aman))}${box('Hampir habis', num(S.hampir_habis))}${box('Habis', num(S.stok_habis))}</div>
    <h3>Perlu restok</h3>${(low.data || []).map(r => `<div class="card"><div class="grow"><b>${esc(r.nama)}</b><div class="mut">Sisa ${r.stok} ${esc(r.satuan)} (min ${r.stok_minimum})</div></div><span class="st ${r.stok == 0 ? 'habis' : 'menipis'}">${r.stok == 0 ? 'Habis' : 'Menipis'}</span></div>`).join('') + bahanRendah.map(r => `<div class="card"><div class="grow"><b>${esc(r.nama)}</b> <span class="mut">(bahan)</span><div class="mut">Sisa ${fq(r.stok)} ${esc(r.satuan)} (min ${fq(r.stok_minimum)})</div></div><span class="st ${num(r.stok) <= 0 ? 'habis' : 'menipis'}">${num(r.stok) <= 0 ? 'Habis' : 'Menipis'}</span></div>`).join('') || '<p class="mut">Semua stok aman.</p>'}`;
  }

  async function history(p) {
    const { data, error } = await db.from('stock_movements').select('*').eq('product_id', p.id).order('created_at', { ascending: false }).limit(50);
    if (error) return toast(error.message);
    modal(`<h3>Riwayat stok: ${esc(p.nama)}</h3>${(data || []).map(r => `<div class="kv"><span>${wib(r.created_at)}<br><span class="mut">${esc(r.catatan || r.tipe)}${r.perlu_dicek ? ' ⚠' : ''}</span></span><span style="text-align:right"><b style="color:var(--${r.jumlah >= 0 && r.tipe !== 'keluar' ? 'g' : 'r'})">${r.tipe === 'keluar' || r.jumlah < 0 ? '−' : r.jumlah > 0 ? '+' : ''}${Math.abs(r.jumlah)}</b><br><span class="mut">${r.stok_sebelum}→${r.stok_sesudah}</span></span></div>`).join('') || '<p class="mut">Belum ada riwayat.</p>'}`);
  }

  return { dashboard, history };
}


const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rp = n => { n = Math.round(+n || 0); return (n < 0 ? '-' : '') + 'Rp' + Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.'); };
const BLN = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
const lbl = d => `${d.getDate()} ${BLN[d.getMonth()]} ${d.getFullYear()}`;
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const uuid4 = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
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
// Full online: transaksi hanya saat ada internet (antrean offline sudah dihapus).
let me = null, tab = 'kasir', X = {};
const isAdmin = () => me?.role === 'admin';
const can = k => !!me && (me.role === 'admin' || (me.perms || []).includes(k));
const ROLE_LBL = { admin: 'Admin', kasir: 'Kasir', gudang: 'Petugas Stok', custom: 'Custom' };
const wibStr = t => new Date(t).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

// Pengaturan toko disimpan di memori supaya halaman pembayaran/struk tidak menunggu jaringan
let STORE = null;
async function getStore(force) {
  if (STORE && !force) return STORE;
  try { const { data } = await db.from('store_settings').select('*').maybeSingle(); STORE = data || {}; if (STORE.nama_toko) localStorage.setItem('kasirku_toko', STORE.nama_toko); } catch { STORE = STORE || {}; }
  return STORE;
}
async function refreshStore() { await getStore(true); const h = $('#hn'); if (h) h.textContent = STORE.nama_toko || 'KasirKu'; }
async function sharePdf(r) {   // Bagikan: menu Share Android
  try { const blob = window.KasirPrint.receiptPdf(r, r.lebar || 58), name = `struk-${r.kode}.pdf`; if (window.KasirNative?.isNative) await window.KasirNative.shareBlob(name, blob); else download(name, blob); } catch (e) { toast('Gagal membagikan: ' + e.message); }
}
async function savePdf(r) {     // Unduh: simpan ke HP
  try { await download(`struk-${r.kode}.pdf`, window.KasirPrint.receiptPdf(r, r.lebar || 58)); } catch (e) { toast('Gagal membuat PDF: ' + e.message); }
}
X = views({ db, $, esc, rp, num, toast, modal, lbl, isAdmin, can, getStore: () => getStore(), printReceiptUI: (...a) => X.printReceiptUI(...a), sharePdf: r => sharePdf(r), savePdf: r => savePdf(r) });

// ---------- auth & kerangka ----------
async function start() {
  $('#app').innerHTML = `<div class="splash"><div style="font-size:56px">🛍️</div><h1 style="margin:0">${esc(localStorage.getItem('kasirku_toko') || 'KasirKu')}</h1><p>Aplikasi POS &amp; Kelola Stok Praktis untuk UMKM</p><small>Catat Kasir · Stok Real-time · Laporan Untung</small><small id="sp">Mode Online</small></div>`;
  await new Promise(r => setTimeout(r, 900));
  const { data } = await db.auth.getSession();
  if (!data.session) return loginView();
  const uid = data.session.user.id; let p = null;
  try {
    let r = await db.from('profiles').select('nama,role,aktif,perms').eq('id', uid).maybeSingle();
    if (r.error) r = await db.from('profiles').select('nama,role,aktif').eq('id', uid).maybeSingle(); // database belum dimigrasi tahap 2
    if (r.error) r = await db.from('profiles').select('nama,role').eq('id', uid).maybeSingle();
    p = r.data;
  } catch {}
    if (!p) { toast('Profil tidak ditemukan'); await db.auth.signOut(); return loginView(); }
  if (p.aktif === false) { await db.auth.signOut(); loginView(); return toast('Akun belum aktif atau dinonaktifkan. Hubungi admin.'); }
  me = { ...p, id: uid }; if (!Array.isArray(me.perms)) me.perms = []; await getStore(); shell(); jagaSesi();
}
// Akun yang dinonaktifkan / hak aksesnya diubah admin berlaku TANPA menunggu login ulang (server sudah menolak; ini menyamakan tampilan)
let sesiTimer = null, sesiListener = false;
function jagaSesi() {
  clearInterval(sesiTimer);
  const cek = async () => {
    if (!me) return;
    let r; try { r = await db.from('profiles').select('nama,role,aktif,perms').eq('id', me.id).maybeSingle(); } catch { return; }
    if (r.error) return;   // koneksi/galat sementara: jangan mengeluarkan paksa
    const p = r.data;
    if (!p || p.aktif === false) { clearInterval(sesiTimer); await db.auth.signOut(); me = null; STORE = null; tab = 'kasir'; loginView(); return toast('Akun dinonaktifkan. Hubungi admin.'); }
    const perms = Array.isArray(p.perms) ? p.perms : [];
    if (p.role !== me.role || JSON.stringify(perms) !== JSON.stringify(me.perms)) { me = { ...me, nama: p.nama, role: p.role, perms }; tab = 'kasir'; shell(); toast('Hak akses kamu diperbarui'); }
  };
  window.__cekSesi = cek; sesiTimer = setInterval(cek, 60000);
  if (!sesiListener) { sesiListener = true; document.addEventListener('visibilitychange', () => { if (!document.hidden) window.__cekSesi(); }); }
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
      const msg = /not confirmed/i.test(error.message) ? 'Email belum dikonfirmasi. Minta admin menekan "Konfirmasi email" di menu Akun.'
        : /invalid login/i.test(error.message) ? 'Email atau password salah.' : error.message;
      toast('Login gagal: ' + msg);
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
  const NAMA = { hpp: 'HPP', akun: 'Akun', audit: 'Audit' };
  const tabs = ['dashboard', ...(can('transaksi.buat') ? ['kasir'] : []), ...(can('barang.lihat') || can('stok.lihat') ? ['barang'] : []), ...(can('transaksi.lihat') || can('transaksi.buat') || can('transaksi.semua') ? ['transaksi'] : []),
    ...(can('laporan.lihat') ? ['laporan'] : []), ...(can('produksi.lihat') ? ['produksi'] : []), ...(can('hpp.lihat') ? ['hpp'] : []), ...(can('akun.lihat') ? ['akun'] : []), ...(can('audit.lihat') ? ['audit'] : []), ...(can('toko.lihat') ? ['pengaturan'] : []), 'profil'];
  if (!tabs.includes(tab)) tab = tabs[0];
  $('#app').innerHTML = `<header><b class="or" id="hn">${esc(STORE?.nama_toko || localStorage.getItem('kasirku_toko') || 'KasirKu')}</b><span class="mut">${esc(me.nama)} (${ROLE_LBL[me.role] || me.role}) <button class="btn ghost sm" id="out">Keluar</button></span></header>
  <nav>${tabs.map(t => `<button data-t="${t}" class="${t === tab ? 'on' : ''}">${NAMA[t] || t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</nav><div id="main"></div>`;
  $('#out').onclick = async () => { await db.auth.signOut(); me = null; STORE = null; tab = 'kasir'; loginView(); };
  document.querySelectorAll('nav button').forEach(b => b.onclick = () => { tab = b.dataset.t; shell(); });
  ({ kasir, barang, laporan: X.laporan, dashboard: X.dashboard, transaksi: X.transaksi, pengaturan: X.pengaturan, hpp: X.hpp, produksi: X.produksi, akun: X.akun, audit: X.audit, profil })[tab]();
}

// ---------- data barang ----------
async function getProducts(q = '', cat = null, aktif = true) {
  let r = db.from('v_products').select('*').eq('aktif', aktif);
  if (cat) r = r.eq('category_id', cat);
  q = q.trim().replace(/[,()%*]/g, ' ');
  if (q) r = r.or(`nama.ilike.%${q}%,sku.ilike.%${q}%,barcode.ilike.%${q}%`);
  const { data, error } = await r.order('nama'); if (error) throw error; return data;
}
// rakitan TANPA stok produk jadi: stok tidak dihitung, bahan/komponen dipotong saat dijual
const tanpaStok = p => !!p.is_rakitan && p.mode_stok !== 'dengan_stok_jadi';
const dec = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : NaN; };
const getCats = async () => (await db.from('categories').select('*').order('nama')).data || [];
document.addEventListener('error', ev => { const t = ev.target; if (t && t.tagName === 'IMG' && t.dataset && t.dataset.fb !== undefined) t.outerHTML = '<div class="ph">📦</div>'; }, true);   // foto rusak -> ikon (tanpa handler inline, agar sesuai CSP)
const thumb = p => p.gambar_url ? `<img src="${esc(p.gambar_url)}" alt="" data-fb>` : '<div class="ph">📦</div>';

async function scan(cb) {
  // 1) Android: scanner ML Kit (Google) -- jauh lebih andal untuk barcode batang pada kemasan jajanan
  const BS = window.KasirNative?.isNative ? window.KasirNative.plugin('BarcodeScanner') : null;
  if (BS) {
    try {
      const sup = await BS.isSupported();
      if (!sup || sup.supported !== false) {
        try { const av = await BS.isGoogleBarcodeScannerModuleAvailable(); if (av && av.available === false) { toast('Menyiapkan scanner Google (sekali saja, butuh internet)…'); await BS.installGoogleBarcodeScannerModule(); } } catch {}
        const r = await BS.scan(), b = r && r.barcodes && r.barcodes[0], v = b && (b.rawValue || b.displayValue);
        if (v) return cb(String(v).trim());
        return; // dibatalkan
      }
    } catch (e) { if (/cancel|batal|dismiss|closed/i.test(e && e.message || '')) return; toast('Scanner bawaan belum siap, memakai kamera biasa…'); }
  }
  // 2) Cadangan: kamera web (BarcodeDetector / html5-qrcode)
  if (!navigator.mediaDevices) return toast('Kamera tidak tersedia (butuh HTTPS/localhost). Ketik barcode manual.');
  if (!('BarcodeDetector' in window)) {
    if (!window.Html5Qrcode) return toast('Browser ini belum mendukung scan kamera. Ketik barcode manual.');
    const F = window.Html5QrcodeSupportedFormats, fm = F ? [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.CODE_39, F.CODE_93, F.ITF, F.QR_CODE] : null;
    const mm = modal('<h3>Scan barcode</h3><p class="mut">Arahkan kamera ke barcode batang atau QR. Dekatkan sampai garisnya terlihat jelas, jaga tetap lurus dan terang.</p><div id="rd"></div><div class="row" style="margin-top:8px"><input id="mc" inputmode="numeric" placeholder="Atau ketik kode barcode"><button class="btn" id="mu" style="flex:0 0 auto">Pakai</button></div><button class="btn ghost full" id="mx" style="margin-top:8px">Batal</button>'), h = new Html5Qrcode('rd', fm ? { formatsToSupport: fm, useBarCodeDetectorIfSupported: true, verbose: false } : undefined);
    mm.querySelector('#mx').onclick = () => mm.remove(); mm.querySelector('#mu').onclick = () => { const v = mm.querySelector('#mc').value.trim(); if (v) { h.stop().catch(() => {}); mm.remove(); cb(v); } };
    const iv = setInterval(() => { if (!mm.isConnected) { clearInterval(iv); h.stop().catch(() => {}); } }, 500);
    return h.start({ facingMode: 'environment' }, { fps: 10, videoConstraints: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 }, advanced: [{ focusMode: 'continuous' }] }, qrbox: (w, hh) => ({ width: Math.floor(Math.min(w, 360) * 0.95), height: Math.floor(Math.min(hh, 220) * 0.5) }) }, t => { h.stop().catch(() => {}); mm.remove(); cb(t); }).catch(() => { toast('Kamera tidak bisa diakses'); mm.remove(); });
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
  if (!can('transaksi.buat')) { $('#main').innerHTML = '<p class="empty">Kamu tidak punya izin membuat transaksi.</p>'; return; }
  const el = $('#main'); let shift, prods = [], q = '', busy = false, timer, cat = null, cats = [], lastNet = false; const cart = {}, known = {};
  const total = () => Object.entries(cart).reduce((s, [id, n]) => s + known[id].harga_jual * n, 0);
  const cnt = () => Object.values(cart).reduce((a, b) => a + b, 0);
  async function load() {
    try {
      const { data, error } = await db.from('shifts').select('id,nama_shift,kas_awal').is('waktu_tutup', null).maybeSingle(); if (error) throw error;
      shift = data; if (shift) { cats = await getCats(); prods = await getProducts(q, cat); prods.forEach(p => known[p.id] = p); }
    } catch (e) { toast(navigator.onLine ? 'Gagal memuat: ' + e.message : 'Tidak ada koneksi internet.'); }
    draw();
  }
  function addToCart(p) {
    const c = cart[p.id] || 0;
    if (tanpaStok(p)) { cart[p.id] = c + 1; return true; } // rakitan tanpa stok jadi: stok komponen dicek server saat bayar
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
  let rseq = 0; // nomor permintaan: hasil pencarian lama yang telat datang tidak boleh menimpa hasil terbaru
  async function refresh() { const my = ++rseq; try { const r = await getProducts(q, cat); if (my !== rseq) return; prods = r; prods.forEach(p => known[p.id] = p); list(); } catch (e) { if (my === rseq) toast(e.message); } }
  function list() {
    if (!$('#list')) return;
    $('#list').innerHTML = prods.length ? prods.map(p => { const n = cart[p.id] || 0;
      return `<div class="card">${thumb(p)}<div class="grow"><b>${esc(p.nama)}</b><div class="or">${rp(p.harga_jual)}</div><div class="mut">${tanpaStok(p) ? 'Stok tidak dihitung · Dibuat saat dipesan' : p.stok <= 0 ? 'Stok habis' : `Stok ${p.stok} ${esc(p.satuan)}`}</div></div>
      ${!tanpaStok(p) && p.stok <= 0 ? '' : n ? `<div class="qty"><button data-a="dec" data-id="${p.id}">−</button><b>${n}</b><button data-a="inc" data-id="${p.id}">+</button></div>` : `<div class="qty"><button data-a="inc" data-id="${p.id}">+</button></div>`}</div>`; }).join('') : '<p class="empty">Tidak ada barang yang cocok.</p>';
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
    (data || []).forEach(p => { known[p.id] = p; if ((!p.is_rakitan && p.stok <= 0) || !p.aktif) delete cart[p.id]; else if (!p.is_rakitan && cart[p.id] > p.stok) cart[p.id] = p.stok; });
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
    const clientId = uuid4();
    g('#bt').onclick = () => m.remove(); b.oninput = upd; render();
    go.onclick = async () => {
      if (!cnt()) return;
      if (!navigator.onLine) return toast('Tidak ada koneksi internet. Transaksi hanya bisa dicatat saat online.');
      go.disabled = true; const tot = t(), bayar = metode === 'tunai' ? parseInt(b.value) : null;
      const snap = Object.entries(cart).map(([k, n]) => ({ nama_produk: known[k].nama, jumlah: n, harga_satuan: known[k].harga_jual, subtotal: known[k].harga_jual * n }));
      const items = Object.entries(cart).map(([k, n]) => ({ product_id: +k, jumlah: n }));
      // clientId dibuat sekali per jendela pembayaran: kalau koneksi putus lalu Bayar ditekan lagi, server mengembalikan transaksi yang sama (tidak ganda)
      const id = await rpc('create_sale', { p_items: items, p_bayar: bayar, p_metode: metode, p_client_id: clientId });
      if (id === null) { await syncCart(); if (m.isConnected) render(); return; } // tetap di halaman pembayaran supaya bisa diperbaiki / dicoba lagi
      Object.keys(cart).forEach(k => delete cart[k]); m.remove();
      // struk memakai data yang benar-benar tersimpan di server (harga bisa berubah sejak barang masuk keranjang)
      let rItems = snap, rTot = tot, rBayar = metode === 'tunai' ? bayar : tot, rKemb = metode === 'tunai' ? bayar - tot : 0, rWaktu = wibStr(Date.now());
      try {
        const [a1, a2] = await Promise.all([db.from('transaction_items').select('nama_produk,jumlah,harga_satuan,subtotal').eq('transaction_id', id), db.from('v_transactions').select('total,bayar,kembalian,created_at').eq('id', id).maybeSingle()]);
        if (a1.data?.length) rItems = a1.data; if (a2.data) { rTot = num(a2.data.total); rBayar = num(a2.data.bayar); rKemb = num(a2.data.kembalian); rWaktu = wibStr(a2.data.created_at); }
      } catch {}
      const kode = 'TRK-' + String(id).padStart(5, '0'), r = { toko: st, kode, waktu: rWaktu, metode, items: rItems, total: rTot, bayar: rBayar, kembalian: rKemb, lebar: st.lebar_kertas, rp };
      const done = modal(`<div style="text-align:center"><div style="font-size:40px">✅</div><h3 style="margin:4px 0">Transaksi Berhasil!</h3><div class="mut">Total Pembayaran</div><div class="or" style="font-size:28px;font-weight:700">${rp(rTot)}</div><div class="mut">Metode: <b>${metode === 'tunai' ? 'Tunai' : metode.toUpperCase()}</b> · ${kode}</div>${metode === 'tunai' ? `<div style="margin-top:4px">Kembalian <b>${rp(rKemb)}</b></div>` : ''}</div><br><button class="btn full" id="pt">🖨 Cetak Struk Bluetooth</button><div class="row" style="margin-top:8px"><button class="btn ghost" id="pd">⬇ Unduh PDF</button><button class="btn ghost" id="pf">↗ Bagikan</button></div><button class="btn ghost full" id="ok" style="margin-top:8px">Selesai</button>`);
      done.querySelector('#ok').onclick = () => done.remove();
      done.querySelector('#pd').onclick = () => savePdf(r); done.querySelector('#pf').onclick = () => sharePdf(r);
      let printing = false; // cegah dobel cetak; transaksi sudah tersimpan, gagal cetak tidak membuat transaksi baru
      done.querySelector('#pt').onclick = async e => { if (printing) return; printing = true; e.target.disabled = true; try { if (await X.printReceiptUI(r)) return; done.classList.add('printme'); window.print(); } finally { printing = false; e.target.disabled = false; } };
      refresh();
    };
  }
  load();
}

// ---------- BARANG ----------
async function barang() {
  const el = $('#main'); let cats = await getCats(), q = '', cat = null, aktif = true, timer, seq = 0;
  el.innerHTML = `<div class="row"><input id="q" placeholder="Cari nama, SKU, atau barcode"><button class="btn sq" id="sc">▦</button></div>
  ${can('barang.tambah') || can('barang.edit') ? `<div class="row">${can('barang.tambah') ? '<button class="btn" id="add">+ Tambah barang baru</button>' : ''}<button class="btn ghost" id="kat">Kelola kategori</button></div>` : ''}
  <div id="sm"></div><div id="chips"></div><div class="mut" id="cnt" style="margin:4px 0"></div><div id="list"></div>`;
  $('#q').oninput = e => { q = e.target.value; clearTimeout(timer); timer = setTimeout(load, 400); };
  $('#sc').onclick = () => scan(c => { q = c; $('#q').value = c; load(); });
  if ($('#add')) $('#add').onclick = () => form(); if ($('#kat')) $('#kat').onclick = manageCats;
  $('#chips').onclick = e => { const c = e.target.closest('.chip'); if (!c) return; if ('a' in c.dataset) aktif = c.dataset.a === '1'; else cat = c.dataset.c ? +c.dataset.c : null; load(); };
  $('#list').onclick = async e => {
    const b = e.target.closest('[data-act]'); if (!b) return; const p = items.find(x => x.id == b.dataset.id);
    if (b.dataset.act === 'edit') form(p);
    if (b.dataset.act === 'harga') hargaOnly(p);
    if (b.dataset.act === 'hist') X.history(p);
    if (b.dataset.act === 'label') X.labelModal(p, load);
    if (b.dataset.act === 'tog') { if (!confirm(p.aktif ? `Nonaktifkan ${p.nama}? Barang tidak muncul di Kasir.` : `Aktifkan ${p.nama}?`)) return;
      const { data, error } = await db.from('products').update({ aktif: !p.aktif }).eq('id', p.id).select('id'); if (error) toast(friendly(error)); else if (!data.length) toast('Ditolak. Kamu tidak punya izin untuk ini.'); load(); }
    if (b.dataset.act === 'stock') stock(p);
  };
  let items = [];
  async function load() {
    $('#chips').innerHTML = [`<span class="chip ${cat ? '' : 'on'}" data-c="">Semua</span>`, ...cats.map(c => `<span class="chip ${cat === c.id ? 'on' : ''}" data-c="${c.id}">${esc(c.nama)}</span>`),
      ...(can('barang.edit') || can('barang.hapus') ? [`<br><span class="chip ${aktif ? 'on' : ''}" data-a="1">Aktif</span><span class="chip ${aktif ? '' : 'on'}" data-a="0">Nonaktif</span>`] : [])].join('');
    const my = ++seq; // hasil pencarian lama yang datang terlambat diabaikan
    let got; try { got = await getProducts(q, cat, aktif); } catch (e) { return toast('Gagal memuat barang: ' + e.message); }
    const { data: sm } = await db.from('v_stock_summary').select('*').maybeSingle(); const S = sm || {};
    if (my !== seq) return; items = got;
    $('#sm').innerHTML = `<div class="mut">Kondisi stok gudang (${num(S.total_item)} item)</div><div class="grid" style="margin:4px 0 8px">${box('Stok aman', num(S.stok_aman))}${box('Hampir habis', num(S.hampir_habis))}${box('Habis', num(S.stok_habis))}</div>`; $('#cnt').textContent = items.length + ' barang';
    $('#list').innerHTML = items.length ? items.map(p => `<div class="card" style="display:block"><div style="display:flex;gap:10px">${thumb(p)}<div class="grow"><b>${esc(p.nama)}</b><div class="mut">SKU ${esc(p.sku || '-')} | ${tanpaStok(p) ? 'Rakitan: stok tidak dihitung (bahan dipotong saat dijual)' : p.is_rakitan ? `Rakitan · stok produk jadi ${p.stok} ${esc(p.satuan)}` : `Sisa ${p.stok} ${esc(p.satuan)}`}</div><div class="mut">${esc(p.kategori || '')}</div></div><span class="st ${p.aktif ? p.status_stok : ''}" style="height:fit-content">${p.aktif ? { aman: 'Stok Aman', menipis: 'Hampir Habis', habis: 'Stok Habis!', rakitan: 'Rakitan' }[p.status_stok] : 'Nonaktif'}</span></div>
      <div class="grid" style="margin:8px 0">${can('modal.lihat') ? `<div class="box"><span class="mut">Modal</span><b>${rp(p.harga_beli)}</b></div>` : ''}<div class="box"><span class="mut">Jual</span><b class="or">${rp(p.harga_jual)}</b></div>${can('modal.lihat') ? `<div class="box"><span class="mut">Margin</span><b style="color:var(--${p.margin >= 0 ? 'g' : 'r'})">${rp(p.margin)}</b></div>` : ''}</div>
      ${[(!p.is_rakitan && (can('stok.tambah') || can('stok.koreksi'))) || (p.is_rakitan && !tanpaStok(p) && can('stok.koreksi')) ? `<button class="btn ghost sm" data-act="stock" data-id="${p.id}">+ Stok / Sesuaikan</button>` : '',
        can('stok.lihat') ? `<button class="btn ghost sm" data-act="hist" data-id="${p.id}">Riwayat</button>` : '',
        can('barang.edit') ? `<button class="btn ghost sm" data-act="label" data-id="${p.id}">Label</button>` : '',
        can('barang.edit') ? `<button class="btn ghost sm" data-act="edit" data-id="${p.id}">Edit</button>` : (can('harga.ubah_jual') ? `<button class="btn ghost sm" data-act="harga" data-id="${p.id}">Ubah harga</button>` : ''),
        (p.aktif ? can('barang.hapus') : can('barang.edit')) ? `<button class="btn ghost sm" data-act="tog" data-id="${p.id}">${p.aktif ? 'Nonaktifkan' : 'Aktifkan'}</button>` : ''].filter(Boolean).join(' ')}</div>`).join('') : '<p class="empty">Tidak ada barang.</p>';
  }
  async function stock(p) {
    const m = modal(`<h3>${esc(p.nama)}</h3><p class="mut">Stok sekarang: ${p.stok} ${esc(p.satuan)}</p>${can('stok.tambah') && !p.is_rakitan ? '<label>Tambah stok (barang masuk, boleh pecahan: 0,5)</label><input id="in" type="number" min="0" step="any" inputmode="decimal">' : ''}${can('stok.koreksi') ? `<label>${can('stok.tambah') && !p.is_rakitan ? 'Atau sesuaikan' : 'Sesuaikan'} stok menjadi (hasil stok opname)</label><input id="adj" type="number" min="0" step="any" inputmode="decimal">` : ''}<label>Catatan (opsional)</label><input id="n"><br><button class="btn full" id="ok">Simpan</button>`);
    m.querySelector('#ok').onclick = async () => { const i = dec(m.querySelector('#in')?.value), a = dec(m.querySelector('#adj')?.value), n = m.querySelector('#n').value.trim() || null;
      if (!(i > 0) && isNaN(a)) return toast('Isi salah satu kolom');
      const { error } = i > 0 ? await db.rpc('restock_product', { p_product_id: p.id, p_jumlah: i, p_catatan: n }) : await db.rpc('adjust_stock', { p_product_id: p.id, p_stok_baru: a, p_catatan: n });
      if (error) return toast(error.message); m.remove(); load(); };
  }
  function hargaOnly(p) {
    const m = modal(`<h3>Ubah harga jual</h3><b>${esc(p.nama)}</b><label>Harga jual (Rp)</label><input id="hj" type="number" min="1" value="${Math.round(p.harga_jual)}"><br><div class="row"><button class="btn ghost" id="x">Batal</button><button class="btn" id="ok">Simpan</button></div>`);
    m.querySelector('#x').onclick = () => m.remove();
    m.querySelector('#ok').onclick = async () => { const v = parseInt(m.querySelector('#hj').value); if (!(v > 0)) return toast('Harga jual harus lebih dari 0');
      const { data, error } = await db.from('products').update({ harga_jual: v }).eq('id', p.id).select('id'); if (error) return toast(friendly(error)); if (!data.length) return toast('Ditolak. Kamu tidak punya izin untuk ini.'); m.remove(); toast('Harga jual diperbarui'); load(); };
  }
  function form(p) {
    const SAT = ['Pcs', 'Pack', 'Dus', 'Sak', 'Kg', 'Liter', 'Botol', 'Bungkus', 'Tray'], sat = p?.satuan || 'Pcs';
    const m = modal(`<h3>${p ? 'Edit barang' : 'Tambah barang baru'}</h3>
    <label>Foto barang</label><input id="img" type="file" accept="image/*">
    <label>Nama barang</label><input id="nama" value="${esc(p?.nama)}"><label>SKU (opsional)</label><input id="sku" value="${esc(p?.sku)}">
    <label>Barcode (opsional)</label><div class="row"><input id="bc" value="${esc(p?.barcode)}" inputmode="numeric"><button class="btn sq" id="sb" aria-label="Scan barcode">▦</button></div><div style="text-align:center"><canvas id="bcv" style="max-width:100%;display:none"></canvas></div>
    <label>Kategori</label><select id="cat"><option value="">Tanpa kategori</option>${cats.map(c => `<option value="${c.id}" ${p?.category_id === c.id ? 'selected' : ''}>${esc(c.nama)}</option>`).join('')}</select>
    <label>Satuan</label><select id="sat">${[...new Set([...SAT, sat])].map(s => `<option ${s === sat ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
    <div class="row">${can('modal.lihat') ? `<div><label>Harga modal (Rp)</label><input id="beli" type="number" min="0" value="${p ? Math.round(p.harga_beli) : ''}"></div>` : '<input id="beli" type="hidden" value="0">'}<div><label>Harga jual (Rp)</label><input id="jual" type="number" min="1" value="${p ? Math.round(p.harga_jual) : ''}"></div></div>
    <div id="mg" class="mut"></div><label>Batas stok minimum</label><input id="min" type="number" min="0" value="${p?.stok_minimum ?? 5}">
    <p class="mut" style="background:var(--os);padding:10px;border-radius:12px">Stok tidak diisi di sini. Gunakan tombol "+ Stok" agar tercatat di riwayat stok.</p><button class="btn full" id="ok">${p ? 'Simpan perubahan' : 'Simpan barang'}</button>`);
    const g = s => m.querySelector(s), mg = () => { if (!can('modal.lihat')) return; const b = +g('#beli').value, j = +g('#jual').value; g('#mg').innerHTML = g('#beli').value && g('#jual').value ? (j >= b ? `<b style="color:var(--g)">Margin ${rp(j - b)}</b>` : `<b style="color:var(--r)">Rugi ${rp(b - j)} per unit</b>`) : ''; };
    g('#beli').oninput = g('#jual').oninput = mg; mg(); const pv = () => { const v = g('#bc').value.trim(), cv = g('#bcv'); if (!v || !window.KasirBarcode) { cv.style.display = 'none'; return; } try { KasirBarcode.draw(cv, v, { height: 50, fontSize: 12 }); cv.style.display = ''; } catch { cv.style.display = 'none'; } };
    g('#bc').oninput = pv; g('#sb').onclick = () => scan(c => { g('#bc').value = c; pv(); }); pv();
    g('#ok').onclick = async () => {
      const nama = g('#nama').value.trim(), beli = parseInt(g('#beli').value), jual = parseInt(g('#jual').value);
      if (!nama) return toast('Nama barang wajib diisi'); if (isNaN(beli) || !(jual > 0)) return toast(can('modal.lihat') ? 'Harga modal & jual wajib diisi (jual > 0)' : 'Harga jual wajib diisi (> 0)');
      g('#ok').disabled = true;
      try {
        let url = p?.gambar_url || null; let f = g('#img').files[0]; if (f) f = await shrink(f);
        if (f) { const ext = (f.name.split('.').pop() || 'jpg').toLowerCase(), path = `products/${Date.now()}.${ext}`;
          const { error } = await db.storage.from('product-images').upload(path, f, { contentType: f.type, upsert: true }); if (error) throw error; url = db.storage.from('product-images').getPublicUrl(path).data.publicUrl; }
        const row = { nama, sku: g('#sku').value.trim() || null, barcode: g('#bc').value.trim() || null, category_id: g('#cat').value ? +g('#cat').value : null, satuan: g('#sat').value, gambar_url: url, harga_jual: jual, stok_minimum: parseInt(g('#min').value) || 0 };
        if (can('modal.lihat')) row.harga_beli = beli; else if (!p) row.harga_beli = 0;
        const { data, error } = p ? await db.from('products').update(row).eq('id', p.id).select('id') : await db.from('products').insert(row).select('id');
        if (error) throw error; if (!data.length) throw new Error('Perubahan ditolak. Kamu mungkin tidak punya izin untuk ini.');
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
async function shrink(f) { // diperkecil lebar maks 800, JPEG kualitas 75 (sama seperti Flutter)
  try { const bm = await createImageBitmap(f), w = Math.min(800, bm.width), c = document.createElement('canvas'); c.width = w; c.height = Math.round(bm.height * w / bm.width);
    c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height); const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .75));
    return new File([b], f.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }); } catch { return f; }
}
const download = async (name, blob) => {   // Android: simpan ke Download/KasirKu lalu tampilkan lokasinya; web: unduh biasa
  if (window.KasirNative?.isNative) {
    try {
      const info = await window.KasirNative.saveBlob(name, blob); toast('Tersimpan: ' + info.lokasi);
      const m = modal(`<div style="text-align:center"><div style="font-size:36px">📁</div><h3 style="margin:4px 0">File tersimpan</h3><div class="mut">Lokasi:</div><b style="word-break:break-all">${esc(info.lokasi)}</b></div><br><div class="row"><button class="btn" id="op">Buka file</button><button class="btn ghost" id="sh">Bagikan</button></div><button class="btn ghost full" id="x" style="margin-top:8px">Tutup</button>`);
      m.querySelector('#x').onclick = () => m.remove(); m.querySelector('#sh').onclick = () => window.KasirNative.shareBlob(name, blob).catch(e => toast('Gagal membagikan: ' + e.message));
      m.querySelector('#op').onclick = () => window.KasirNative.openSaved(info).catch(e => toast(e.message || 'Tidak bisa membuka file'));
    } catch (e) { if (!/dibatalkan/i.test(e.message || '')) toast('Gagal menyimpan: ' + (e.message || e)); }
    return;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

// ---------- PROFIL ----------
async function profil() {
  const s = await getStore();
  $('#main').innerHTML = `<div class="card"><div class="ph">👤</div><div class="grow"><b>${esc(me.nama)}</b><div class="mut">Peran: ${ROLE_LBL[me.role] || me.role}</div></div></div>
  <div class="card" style="display:block"><b>${esc(s.nama_toko || 'KasirKu')}</b><div class="mut">${esc(s.alamat || '-')} · ${esc(s.telepon || '-')}</div></div>
  <div class="card" style="display:block" id="pc"></div>
  <div class="card" style="display:block"><b>Keamanan</b><div class="mut">Ganti password akunmu.</div><br><button class="btn ghost sm" id="gp">Ganti password</button></div>
  <br><button class="btn full" id="lo">Keluar</button>`;
  X.printerCard($('#pc')); $('#lo').onclick = () => $('#out').click();
  $('#gp').onclick = () => {
    const m = modal(`<h3>Ganti password</h3><label>Password baru (min. 8 karakter)</label><input id="p1" type="password" autocomplete="new-password"><label>Ulangi password baru</label><input id="p2" type="password" autocomplete="new-password"><br><br><div class="row"><button class="btn ghost" id="x">Batal</button><button class="btn" id="ok">Simpan</button></div>`);
    m.querySelector('#x').onclick = () => m.remove();
    m.querySelector('#ok').onclick = async () => {
      const p1 = m.querySelector('#p1').value, p2 = m.querySelector('#p2').value;
      if (p1.length < 8) return toast('Password minimal 8 karakter'); if (p1 !== p2) return toast('Ulangi password dengan sama persis');
      const b = m.querySelector('#ok'); b.disabled = true; const { error } = await db.auth.updateUser({ password: p1 });
      if (error) { toast('Gagal: ' + (/same|different/i.test(error.message) ? 'password baru harus berbeda dari yang lama' : error.message)); b.disabled = false; return; }
      m.remove(); toast('Password diganti');
    };
  };
}

// ---------- LAPORAN ----------

const SHARED = { db, $, esc, rp, num, toast, modal, can, getMe: () => me, cfg, friendly, download };
X = { ...X, ...modules({ ...SHARED, isAdmin, loadStore: getStore, refreshStore }), ...modules3({ ...SHARED, getStore, lbl, iso, wibStr, getCats, getProducts, sharePdf, savePdf, supabase: window.supabase, printReceiptUI: (...a) => X.printReceiptUI(...a) }) };
start();
