// KasirKu V3 tahap 2: Akun & hak akses custom, Audit aktivitas, Riwayat transaksi (batal / cetak ulang / unduh),
// Laporan custom A4 (pratinjau, filter, kolom, PDF/CSV tersimpan ke HP).
function modules3(c) {
  const { db, $, esc, rp, num, toast, modal, can, getMe, cfg, friendly, download, getStore, lbl, iso, wibStr, getCats, getProducts, sharePdf, savePdf, supabase, printReceiptUI } = c;
  const KP = window.KasirPrint;
  const MIG = e => (e && (e.code === '42P01' || e.code === '42703' || e.code === 'PGRST202' || /does not exist|schema cache|Could not find/i.test(e.message || '')))
    ? 'Database belum dimigrasi. Jalankan docs/migrasi_v3_tahap2.sql lalu docs/migrasi_v3_perbaikan.sql di Supabase (SQL Editor).' : (e && e.message) || friendly(e);
  const MIGA = e => (e && (e.code === 'PGRST202' || /Could not find|schema cache|does not exist/i.test(e.message || '')))
    ? 'Jalankan docs/migrasi_v3_akun_admin.sql di Supabase (SQL Editor) dulu.' : (e && e.message) || friendly(e);
  const fmtN = n => (Math.round(num(n) * 100) / 100).toLocaleString('id-ID');

  // =====================================================================
  // KATALOG IZIN (harus sama dengan perm_catalog() di database)
  // =====================================================================
  const MODUL = [
    ['Barang', { lihat: 'barang.lihat', tambah: 'barang.tambah', edit: 'barang.edit', hapus: 'barang.hapus' }],
    ['Stok', { lihat: 'stok.lihat', tambah: 'stok.tambah', edit: 'stok.koreksi' }],
    ['HPP', { lihat: 'hpp.lihat', tambah: 'hpp.tambah', edit: 'hpp.edit', hapus: 'hpp.hapus' }],
    ['Produksi', { lihat: 'produksi.lihat', tambah: 'produksi.catat', hapus: 'produksi.batal' }],
    ['Transaksi', { lihat: 'transaksi.lihat', tambah: 'transaksi.buat', hapus: 'transaksi.batal' }],
    ['Laporan', { lihat: 'laporan.lihat' }],
    ['Pengaturan Toko', { lihat: 'toko.lihat', edit: 'toko.edit' }],
    ['Manajemen Akun', { lihat: 'akun.lihat', tambah: 'akun.tambah', edit: 'akun.edit', hapus: 'akun.hapus' }],
  ];
  const KHUSUS = [['harga.ubah_jual', 'Ubah harga jual'], ['modal.lihat', 'Lihat harga modal dan laba'], ['struk.cetak_ulang', 'Cetak ulang / unduh struk'],
    ['transaksi.semua', 'Lihat transaksi semua pegawai'], ['laporan.unduh', 'Unduh laporan (PDF/CSV)'], ['audit.lihat', 'Lihat audit aktivitas']];
  const COLS_T = ['lihat', 'tambah', 'edit', 'hapus'], COLS_LBL = { lihat: 'Lihat', tambah: 'Tambah', edit: 'Edit', hapus: 'Hapus' };
  const ALL = [...MODUL.flatMap(([, m]) => Object.values(m)), ...KHUSUS.map(k => k[0])];
  const TEMPLATE = {
    admin: ALL,
    kasir: ['barang.lihat', 'stok.lihat', 'transaksi.lihat', 'transaksi.buat', 'struk.cetak_ulang'],
    gudang: ['barang.lihat', 'stok.lihat', 'stok.tambah', 'stok.koreksi', 'produksi.lihat', 'produksi.catat'],
    custom: [],
  };
  const ROLES = [['admin', 'Admin'], ['kasir', 'Kasir'], ['gudang', 'Petugas Stok / Gudang'], ['custom', 'Custom']];
  const ROLE_LBL = Object.fromEntries(ROLES);
  const REQ = {};   // izin => izin yang wajib ikut (mis. Edit butuh Lihat)
  MODUL.forEach(([, m]) => Object.entries(m).forEach(([col, k]) => { if (col !== 'lihat') REQ[k] = m.lihat; }));
  Object.assign(REQ, { 'transaksi.semua': 'transaksi.lihat', 'struk.cetak_ulang': 'transaksi.lihat', 'laporan.unduh': 'laporan.lihat', 'hpp.lihat': 'modal.lihat', 'harga.ubah_jual': 'barang.lihat' });
  const NOTE_IZIN = 'Stok › Edit = koreksi stok. Transaksi › Tambah = membuat transaksi, Hapus = membatalkan. Akun › Hapus = menonaktifkan akun. Produksi › Tambah = mencatat produksi, Hapus = membatalkan produksi (tanpa izin HPP/modal, angka modal tetap tersembunyi).';

  // Editor peran + izin (dipakai saat membuat akun dan mengatur akses)
  function accessEditor(box, init) {
    let role = init.role || 'kasir'; const perms = new Set(role === 'admin' ? ALL : (init.perms || []));
    const same = (a, b) => a.size === b.size && [...a].every(x => b.has(x));
    const setPerm = (k, on) => {
      if (on) { const q = [k]; while (q.length) { const x = q.pop(); perms.add(x); if (REQ[x]) q.push(REQ[x]); } }
      else { perms.delete(k); let ch = true; while (ch) { ch = false; for (const x of [...perms]) if (REQ[x] && !perms.has(REQ[x])) { perms.delete(x); ch = true; } } }
    };
    function draw() {
      const adm = role === 'admin', dis = k => adm || !can(k);   // tidak boleh memberi izin yang tidak dimiliki sendiri
      const cell = (m, col) => m[col] ? `<td style="text-align:center"><input type="checkbox" data-k="${m[col]}" ${perms.has(m[col]) ? 'checked' : ''} ${dis(m[col]) ? 'disabled' : ''} aria-label="${m[col]}"></td>` : '<td style="text-align:center" class="mut">—</td>';
      box.innerHTML = `<label>Peran</label><select id="ae-role">${ROLES.map(([v, l]) => `<option value="${v}" ${v === role ? 'selected' : ''} ${v === 'admin' && getMe().role !== 'admin' ? 'disabled' : ''}>${l}</option>`).join('')}</select>
        ${adm ? '<p class="mut">Admin otomatis memiliki semua izin.</p>' : '<p class="mut">Peran hanya pilihan awal. Centang izin sesuai kebutuhan; kalau berbeda dari bawaan peran, otomatis menjadi Custom.</p>'}
        <div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:13px"><tr><th style="text-align:left">Fitur</th>${COLS_T.map(t => `<th>${COLS_LBL[t]}</th>`).join('')}</tr>
        ${MODUL.map(([n, m]) => `<tr><td>${n}</td>${COLS_T.map(t => cell(m, t)).join('')}</tr>`).join('')}</table></div>
        <div class="mut" style="margin:4px 0 8px">${NOTE_IZIN}</div>
        <b>Izin khusus</b>${KHUSUS.map(([k, l]) => `<label style="display:flex;gap:8px;align-items:center;margin:6px 0"><input type="checkbox" data-k="${k}" ${perms.has(k) ? 'checked' : ''} ${dis(k) ? 'disabled' : ''}> ${l}</label>`).join('')}
        ${[...perms].some(k => !can(k)) && !adm ? '<p class="mut">Izin yang tidak kamu miliki tidak bisa diubah.</p>' : ''}`;
      box.querySelector('#ae-role').onchange = e => { role = e.target.value; perms.clear(); (role === 'custom' ? (init.perms || []) : TEMPLATE[role]).forEach(k => perms.add(k)); draw(); };
      box.querySelectorAll('[data-k]').forEach(i => i.onchange = () => {
        setPerm(i.dataset.k, i.checked);
        if (role !== 'custom' && role !== 'admin' && !same(perms, new Set(TEMPLATE[role]))) role = 'custom';
        draw();
      });
    }
    draw();
    return { get: () => ({ role, perms: role === 'admin' ? [] : [...perms] }) };
  }

  // =====================================================================
  // AKUN
  // =====================================================================
  async function akun() {
    const el = $('#main');
    if (!can('akun.lihat')) { el.innerHTML = '<p class="empty">Kamu tidak punya izin melihat akun.</p>'; return; }
    el.innerHTML = '<p class="empty">Memuat…</p>';
    const { data, error } = await db.from('profiles').select('*').order('nama'); if (error) return toast(MIG(error));
    const st = {}; { const r = await db.rpc('admin_status_akun'); if (!r.error && Array.isArray(r.data)) r.data.forEach(x => st[x.user_id] = x); }
    const hasAdm = Object.keys(st).length > 0;
    const me = getMe(), hasPerms = data.length && 'perms' in data[0], isAdm = me.role === 'admin';
    const izinText = u => u.role === 'admin' ? 'Semua izin' : `${(u.perms || []).length} izin`;
    el.innerHTML = `${hasPerms ? '' : '<div class="warn">Database belum dimigrasi. Jalankan <b>docs/migrasi_v3_tahap2.sql</b> agar hak akses custom tersedia.</div>'}
      ${hasPerms && !hasAdm && (can('akun.edit') || can('akun.hapus')) ? '<div class="warn">Ganti password, ubah email, konfirmasi email, dan hapus akun butuh <b>docs/migrasi_v3_akun_admin.sql</b>. Jalankan di Supabase (SQL Editor).</div>' : ''}
      <div class="row" style="align-items:center"><b>Akun pengguna (${data.length})</b>${can('akun.tambah') && hasPerms ? '<button class="btn" id="au" style="flex:0 0 auto">+ Tambah akun</button>' : ''}</div>
      <p class="mut">Hak akses ditentukan per akun dan bisa diubah kapan saja. Akun nonaktif tidak bisa masuk. Kamu tidak bisa mengubah hak aksesmu sendiri.</p>
      <div id="ul">${data.map(u => { const self = u.id === me.id, on = u.aktif !== false, editable = !self && (isAdm || u.role !== 'admin');
        return `<div class="card" style="display:block"><div style="display:flex;gap:10px;align-items:center"><div class="ph">👤</div><div class="grow"><b>${esc(u.nama)}</b>${self ? ' <span class="mut">(kamu)</span>' : ''}<div class="mut">${esc(u.email || '-')}</div>${hasAdm && st[u.id] && !st[u.id].terkonfirmasi ? '<div class="mut" style="color:var(--r)">⚠ Email belum dikonfirmasi, belum bisa masuk</div>' : ''}</div><span class="st ${on ? 'aman' : 'habis'}">${on ? 'Aktif' : 'Nonaktif'}</span></div>
          <div class="mut" style="margin:6px 0">Peran: <b>${esc(ROLE_LBL[u.role] || u.role)}</b> · ${izinText(u)}</div>
          ${[editable && can('akun.edit') && hasPerms ? `<button class="btn ghost sm" data-act="akses" data-id="${u.id}">Atur akses</button>` : '',
             editable && can('akun.edit') ? `<button class="btn ghost sm" data-act="nama" data-id="${u.id}">Ubah nama</button>` : '',
             editable && (on ? can('akun.hapus') : (can('akun.edit') || can('akun.tambah'))) && hasPerms ? `<button class="btn ghost sm" data-act="aktif" data-id="${u.id}" data-v="${on ? 0 : 1}">${on ? 'Nonaktifkan' : 'Aktifkan'}</button>` : '',
             hasAdm && editable && st[u.id] && !st[u.id].terkonfirmasi && (can('akun.edit') || can('akun.tambah')) ? `<button class="btn ghost sm" data-act="konfirmasi" data-id="${u.id}">Konfirmasi email</button>` : '',
             hasAdm && editable && (can('akun.edit') || can('akun.hapus')) ? `<button class="btn ghost sm" data-act="lain" data-id="${u.id}">Lainnya</button>` : ''].filter(Boolean).join(' ')}</div>`; }).join('')}</div>`;

    const call = async (u, role, perms, aktif, nama, msg) => {
      const { error: e } = await db.rpc('set_user_access', { p_user: u.id, p_role: role, p_perms: perms, p_aktif: aktif, p_nama: nama });
      if (e) { toast(MIG(e)); return false; } toast(msg); akun(); return true;
    };
    const rpcAkun = async (fn, args, pesan) => { const { error: e } = await db.rpc(fn, args); if (e) { toast(MIGA(e)); return false; } toast(pesan); akun(); return true; };
    const bukaKonfirmasi = u => { if (confirm(`Konfirmasi email ${u.email}? Setelah ini akun bisa langsung masuk tanpa menunggu email.`)) rpcAkun('admin_konfirmasi_akun', { p_user: u.id }, 'Email dikonfirmasi. Akun sudah bisa masuk'); };
    const bukaPassword = u => {
      const m = modal(`<h3>Ganti password</h3><b>${esc(u.nama)}</b><div class="mut">${esc(u.email || '-')}</div><label>Password baru (min. 8 karakter)</label><input id="np" type="text" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false"><p class="mut">Catat lalu berikan ke orangnya. Perangkat lain yang sedang masuk dengan akun ini akan keluar.</p><div class="row"><button class="btn ghost" id="x">Batal</button><button class="btn" id="ok">Simpan</button></div>`);
      m.querySelector('#x').onclick = () => m.remove();
      m.querySelector('#ok').onclick = async () => {
        const p = m.querySelector('#np').value; if (p.length < 8) return toast('Password minimal 8 karakter');
        const b = m.querySelector('#ok'); b.disabled = true; const { error: e } = await db.rpc('admin_atur_password', { p_user: u.id, p_password: p });
        if (e) { toast(MIGA(e)); b.disabled = false; return; } m.remove(); toast('Password diganti. Berikan ke orangnya.');
      };
    };
    const bukaEmail = u => {
      const m = modal(`<h3>Ubah email</h3><b>${esc(u.nama)}</b><label>Email baru</label><input id="ne" type="email" autocapitalize="none" autocorrect="off" spellcheck="false" value="${esc(u.email || '')}"><p class="mut">Email baru otomatis terkonfirmasi, jadi langsung bisa dipakai masuk.</p><div class="row"><button class="btn ghost" id="x">Batal</button><button class="btn" id="ok">Simpan</button></div>`);
      m.querySelector('#x').onclick = () => m.remove();
      m.querySelector('#ok').onclick = async () => {
        const em = m.querySelector('#ne').value.trim().toLowerCase(); if (!/^\S+@\S+\.\S+$/.test(em)) return toast('Format email tidak valid');
        const b = m.querySelector('#ok'); b.disabled = true; if (await rpcAkun('admin_ubah_email', { p_user: u.id, p_email: em }, 'Email diubah')) m.remove(); else b.disabled = false;
      };
    };
    const bukaHapus = u => { if (confirm(`Hapus akun ${u.nama} (${u.email || '-'}) secara permanen? Tidak bisa dibatalkan.`)) rpcAkun('admin_hapus_akun', { p_user: u.id }, 'Akun dihapus'); };
    const bukaLainnya = u => {
      const m = modal(`<h3>Kelola akun</h3><b>${esc(u.nama)}</b><div class="mut">${esc(u.email || '-')}</div><br>${can('akun.edit') ? '<button class="btn ghost full" id="k-pw">Ganti password</button><br><br><button class="btn ghost full" id="k-em">Ubah email</button><br><br>' : ''}${can('akun.hapus') ? '<button class="btn ghost full" id="k-del" style="color:var(--r)">Hapus akun</button><br><br>' : ''}<button class="btn full" id="x">Tutup</button>`);
      m.querySelector('#x').onclick = () => m.remove();
      const on = (id, fn) => { const el = m.querySelector(id); if (el) el.onclick = () => { m.remove(); fn(u); }; };
      on('#k-pw', bukaPassword); on('#k-em', bukaEmail); on('#k-del', bukaHapus);
    };
    $('#ul').onclick = e => {
      const b = e.target.closest('[data-act]'); if (!b) return; const u = data.find(x => x.id === b.dataset.id);
      if (b.dataset.act === 'konfirmasi') bukaKonfirmasi(u);
      else if (b.dataset.act === 'lain') bukaLainnya(u);
      else if (b.dataset.act === 'aktif') { const on = b.dataset.v === '1'; if (confirm(`${on ? 'Aktifkan' : 'Nonaktifkan'} akun ${u.nama}?`)) call(u, u.role, u.perms || [], on, null, on ? 'Akun diaktifkan' : 'Akun dinonaktifkan'); }
      else if (b.dataset.act === 'nama') {
        const m = modal(`<h3>Ubah nama</h3><input id="nm" value="${esc(u.nama)}"><br><br><div class="row"><button class="btn ghost" id="x">Batal</button><button class="btn" id="ok">Simpan</button></div>`);
        m.querySelector('#x').onclick = () => m.remove();
        m.querySelector('#ok').onclick = async () => { const n = m.querySelector('#nm').value.trim(); if (!n) return toast('Nama wajib diisi'); if (await call(u, u.role, u.perms || [], null, n, 'Nama diubah')) m.remove(); };
      } else if (b.dataset.act === 'akses') {
        const m = modal(`<h3>Atur akses: ${esc(u.nama)}</h3><div id="ae"></div><br><div class="row"><button class="btn ghost" id="x">Batal</button><button class="btn" id="ok">Simpan akses</button></div>`);
        const ed = accessEditor(m.querySelector('#ae'), { role: u.role, perms: u.perms || [] });
        m.querySelector('#x').onclick = () => m.remove();
        m.querySelector('#ok').onclick = async () => { const v = ed.get(); if (v.role !== 'admin' && !v.perms.length && !confirm('Akun ini tidak punya izin apa pun dan tidak bisa melakukan apa-apa. Lanjut?')) return; if (await call(u, v.role, v.perms, null, null, 'Hak akses disimpan')) m.remove(); };
      }
    };
    const au = $('#au'); if (au) au.onclick = () => {
      const m = modal(`<h3>Tambah akun</h3><label>Nama</label><input id="nm"><label>Email</label><input id="em" type="email" autocapitalize="none" autocorrect="off" spellcheck="false"><label>Password (min. 8 karakter)</label><input id="pw" type="text" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false">
        <p class="mut" style="background:var(--os);padding:10px;border-radius:12px">Akun baru langsung aktif dengan hak akses di bawah, dan emailnya otomatis dikonfirmasi (tidak perlu menunggu email masuk). Catat password lalu berikan ke orangnya.</p><div id="ae"></div><br><div class="row"><button class="btn ghost" id="x">Batal</button><button class="btn" id="ok">Buat akun</button></div>`);
      const ed = accessEditor(m.querySelector('#ae'), { role: 'kasir', perms: TEMPLATE.kasir.filter(can) });
      m.querySelector('#x').onclick = () => m.remove();
      m.querySelector('#ok').onclick = async () => {
        const nama = m.querySelector('#nm').value.trim(), email = m.querySelector('#em').value.trim().toLowerCase(), password = m.querySelector('#pw').value, v = ed.get();
        if (!nama || !email) return toast('Nama dan email wajib diisi'); if (!/^\S+@\S+\.\S+$/.test(email)) return toast('Format email tidak valid'); if (password.length < 8) return toast('Password minimal 8 karakter');
        const b = m.querySelector('#ok'); b.disabled = true;
        try {
          // Klien terpisah supaya sesi yang sedang login tidak berganti jadi akun baru.
          const tmp = supabase.createClient(cfg.url, cfg.anonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'kasirku-tmp' } });
          const { data: d, error: e } = await tmp.auth.signUp({ email, password, options: { data: { nama } } }); if (e) throw e;
          const uid = d?.user?.id; if (!uid || (d.user.identities && d.user.identities.length === 0)) throw new Error('Email ini sudah terdaftar.');
          const { error: e2 } = await db.rpc('set_user_access', { p_user: uid, p_role: v.role, p_perms: v.perms, p_aktif: true, p_nama: nama });
          if (e2) throw new Error('Akun dibuat tetapi hak akses gagal diatur: ' + MIG(e2) + ' Atur manual di daftar akun.');
          const { error: e3 } = await db.rpc('admin_konfirmasi_akun', { p_user: uid });
          m.remove(); toast(!e3 ? 'Akun dibuat dan langsung bisa masuk' : d.session ? 'Akun dibuat' : 'Akun dibuat, tapi email belum terkonfirmasi. ' + MIGA(e3) + ' Lalu tekan "Konfirmasi email" di daftar akun.'); akun();
        } catch (e) { toast(/rate limit/i.test(e.message || '') ? 'Terlalu banyak percobaan. Tunggu beberapa menit.' : (e.message || MIG(e))); b.disabled = false; }
      };
    };
  }

  // =====================================================================
  // AUDIT AKTIVITAS
  // =====================================================================
  const AKSI = {
    ubah_harga_jual: 'Ubah harga jual', ubah_modal: 'Ubah harga modal', ubah_hpp_bahan: 'Ubah HPP bahan', tambah_stok: 'Tambah stok', koreksi_stok: 'Koreksi stok',
    tambah_stok_bahan: 'Tambah stok bahan', koreksi_stok_bahan: 'Koreksi stok bahan', batalkan_transaksi: 'Batalkan transaksi', ubah_pengaturan_toko: 'Ubah pengaturan toko',
    ubah_akses: 'Ubah akun / hak akses', reset_password: 'Ganti password akun', ubah_email: 'Ubah email akun', konfirmasi_akun: 'Konfirmasi email akun', hapus_akun: 'Hapus akun', tambah_produk: 'Tambah barang', aktifkan_produk: 'Aktifkan barang', nonaktifkan_produk: 'Nonaktifkan barang', tambah_resep: 'Tambah resep', ubah_resep: 'Ubah resep',
    catat_produksi: 'Catat produksi', batalkan_produksi: 'Batalkan produksi', ubah_mode_rakitan: 'Ubah mode stok rakitan',
  };
  const FILTER = [['Semua', null], ['Harga & modal', ['ubah_harga_jual', 'ubah_modal', 'ubah_hpp_bahan']], ['Stok', ['tambah_stok', 'koreksi_stok', 'tambah_stok_bahan', 'koreksi_stok_bahan']],
    ['Transaksi', ['batalkan_transaksi']], ['Toko', ['ubah_pengaturan_toko']], ['Akun & akses', ['ubah_akses', 'reset_password', 'ubah_email', 'konfirmasi_akun', 'hapus_akun']], ['Barang & resep', ['tambah_produk', 'aktifkan_produk', 'nonaktifkan_produk', 'tambah_resep', 'ubah_resep', 'ubah_mode_rakitan']], ['Produksi', ['catat_produksi', 'batalkan_produksi']]];
  const KOLOM_TOKO = { nama_toko: 'nama', alamat: 'alamat', telepon: 'telepon', deskripsi: 'deskripsi', footer_struk: 'footer struk', qris_url: 'QRIS', rekening: 'rekening', lebar_kertas: 'ukuran kertas' };
  function describe(r) {
    const d = r.detail || {}, a = r.aksi;
    if ((a === 'ubah_modal' || a === 'ubah_hpp_bahan') && d.dari === undefined) return `${esc(d.nama)}: angka modal disembunyikan (butuh izin Lihat harga modal)`;
    if (a === 'ubah_harga_jual' || a === 'ubah_modal') return `${esc(d.nama)}: ${rp(d.dari)} → ${rp(d.ke)}`;
    if (a === 'ubah_hpp_bahan') return `${esc(d.nama)}: ${fmtN(d.dari)} → ${fmtN(d.ke)} per satuan`;
    if (a === 'catat_produksi') return `${esc(d.nama)}: +${fmtN(d.jumlah)} porsi`;
    if (a === 'batalkan_produksi') return `${esc(d.nama)}: −${fmtN(d.jumlah)} porsi. Alasan: ${esc(d.alasan)}`;
    if (a === 'ubah_mode_rakitan') return `${esc(d.nama)}: ${d.mode === 'dengan_stok_jadi' ? 'dengan stok produk jadi' : 'tanpa stok produk jadi'}`;
    if (a === 'tambah_stok' || a === 'tambah_stok_bahan') return `${esc(d.nama)}: +${fmtN(d.jumlah)}`;
    if (a === 'koreksi_stok' || a === 'koreksi_stok_bahan') return `${esc(d.nama)}: ${fmtN(d.dari)} → ${fmtN(d.ke)}`;
    if (a === 'batalkan_transaksi') return `${esc(d.kode)} (${rp(d.total)}). Alasan: ${esc(d.alasan)}`;
    if (a === 'ubah_pengaturan_toko') return 'Mengubah: ' + (d.kolom || []).map(k => KOLOM_TOKO[k] || k).join(', ');
    if (a === 'ubah_akses') {
      const t = [`${esc(d.nama)}`]; if (d.role_dari !== d.role_ke) t.push(`peran ${esc(ROLE_LBL[d.role_dari] || d.role_dari)} → ${esc(ROLE_LBL[d.role_ke] || d.role_ke)}`);
      if (d.aktif_dari !== d.aktif_ke) t.push(d.aktif_ke ? 'diaktifkan' : 'dinonaktifkan'); if ((d.izin_ditambah || []).length) t.push(`+${d.izin_ditambah.length} izin`); if ((d.izin_dicabut || []).length) t.push(`−${d.izin_dicabut.length} izin`);
      return t.join(' · ');
    }
    if (a === 'ubah_email') return `${esc(d.nama)}: ${esc(d.dari)} → ${esc(d.ke)}`;
    if (a === 'konfirmasi_akun' || a === 'hapus_akun') return `${esc(d.nama)} (${esc(d.email || '-')})`;
    if (a === 'tambah_produk') return `${esc(d.nama)} (jual ${rp(d.harga_jual)})`;
    return esc(d.nama || '');
  }
  async function audit() {
    const el = $('#main');
    if (!can('audit.lihat')) { el.innerHTML = '<p class="empty">Kamu tidak punya izin melihat audit.</p>'; return; }
    let f = 0, lim = 50;
    async function load() {
      let q = db.from('v_audit_log').select('*').order('created_at', { ascending: false }).limit(lim); if (FILTER[f][1]) q = q.in('aksi', FILTER[f][1]);
      const { data, error } = await q; if (error) { el.innerHTML = `<div class="warn">${esc(MIG(error))}</div>`; return; }
      el.innerHTML = `<b>Audit aktivitas</b><p class="mut">Riwayat perubahan penting oleh pegawai. Hanya akun dengan izin khusus yang bisa melihat.</p><div id="fc">${FILTER.map(([n], i) => `<span class="chip ${i === f ? 'on' : ''}" data-f="${i}">${n}</span>`).join('')}</div>
        ${data.map(r => `<div class="card" style="display:block"><div class="kv"><b>${esc(AKSI[r.aksi] || r.aksi)}</b><span class="mut">${wibStr(r.created_at)}</span></div><div>${describe(r)}</div><div class="mut">oleh ${esc(r.user_nama || 'sistem')}</div></div>`).join('') || '<p class="empty">Belum ada aktivitas.</p>'}
        ${data.length >= lim ? '<button class="btn ghost full" id="more">Muat lebih banyak</button>' : ''}`;
      el.querySelectorAll('[data-f]').forEach(x => x.onclick = () => { f = +x.dataset.f; lim = 50; load(); });
      const mo = $('#more'); if (mo) mo.onclick = () => { lim += 50; load(); };
    }
    load();
  }

  // =====================================================================
  // RIWAYAT TRANSAKSI
  // =====================================================================
  async function transaksi() {
    const el = $('#main');
    const { data, error } = await db.from('v_transactions').select('*').order('created_at', { ascending: false }).limit(50);
    if (error) return toast(MIG(error));
    el.innerHTML = `<b>50 transaksi terakhir</b>${can('transaksi.semua') ? '' : '<div class="mut">Menampilkan transaksimu sendiri.</div>'}` + (data.map(t => { const batal = t.status === 'batal';
      return `<div class="card" data-t="${t.id}" style="cursor:pointer;${batal ? 'opacity:.6' : ''}"><div class="grow"><b>${t.kode}</b> ${batal ? '<span class="st habis">Batal</span>' : ''}<div class="mut">${wibStr(t.created_at)} · ${t.jumlah_barang} item · ${t.metode_bayar.toUpperCase()}</div></div><div style="text-align:right"><b class="or" ${batal ? 'style="text-decoration:line-through"' : ''}>${rp(t.total)}</b><div class="mut">Lihat struk ›</div></div></div>`; }).join('') || '<p class="empty">Belum ada transaksi.</p>');
    el.onclick = async e => {
      const k = e.target.closest('[data-t]'); if (!k) return; const t = data.find(x => x.id == k.dataset.t), batal = t.status === 'batal';
      const st = await getStore(); const { data: it } = await db.from('transaction_items').select('nama_produk,jumlah,harga_satuan,subtotal').eq('transaction_id', t.id);
      const r = { toko: st, kode: t.kode, waktu: wibStr(t.created_at), metode: t.metode_bayar, items: it || [], total: t.total, bayar: t.bayar, kembalian: t.kembalian, lebar: st.lebar_kertas, rp };
      const cetak = can('struk.cetak_ulang') && !batal;
      const m = modal(`<div style="text-align:center"><b>${esc(st.nama_toko || 'KasirKu')}</b><div class="mut">${esc(st.alamat || '')} ${esc(st.telepon || '')}</div></div><h3>${t.kode}</h3>
        ${batal ? `<div class="warn">Transaksi DIBATALKAN. Alasan: ${esc(t.batal_alasan || '-')}</div>` : ''}<div class="mut">${wibStr(t.created_at)} · ${t.metode_bayar.toUpperCase()}</div>
        ${(it || []).map(i => `<div class="kv"><span>${esc(i.nama_produk)} ×${i.jumlah}<br><span class="mut">${rp(i.harga_satuan)}</span></span><span>${rp(i.subtotal)}</span></div>`).join('')}<hr>
        <div class="kv"><b>Total</b><b>${rp(t.total)}</b></div><div class="kv"><span>${t.metode_bayar === 'tunai' ? 'Tunai' : 'Dibayar via ' + t.metode_bayar.toUpperCase()}</span><span>${rp(t.bayar)}</span></div><div class="kv"><span>Kembalian</span><span>${rp(t.kembalian)}</span></div>
        <div class="mut" style="text-align:center;margin-top:6px">${esc(st.footer_struk || 'Terima kasih')}</div><br>
        ${cetak ? '<button class="btn full" id="pt">🖨 Cetak Struk Bluetooth</button><div class="row" style="margin-top:8px"><button class="btn ghost" id="pd">⬇ Unduh PDF</button><button class="btn ghost" id="pf">↗ Bagikan</button></div>' : ''}
        ${can('transaksi.batal') && !batal ? '<button class="btn ghost full" id="bt" style="margin-top:8px;color:var(--r)">Batalkan transaksi</button>' : ''}<button class="btn ghost full" id="x" style="margin-top:8px">Tutup</button>`);
      const g = s => m.querySelector(s); g('#x').onclick = () => m.remove();
      if (cetak) {
        g('#pd').onclick = () => savePdf(r); g('#pf').onclick = () => sharePdf(r);
        let busy = false; g('#pt').onclick = async ev => { if (busy) return; busy = true; ev.target.disabled = true; try { if (await printReceiptUI(r)) return; m.classList.add('printme'); window.print(); } finally { busy = false; ev.target.disabled = false; } };
      }
      const bt = g('#bt'); if (bt) bt.onclick = () => {
        const m2 = modal(`<h3>Batalkan ${t.kode}?</h3><p class="mut">Stok barang (dan bahan resep) dikembalikan, dan transaksi tidak dihitung di laporan. Tindakan ini tercatat di audit dan tidak bisa dibatalkan lagi.</p><label>Alasan pembatalan</label><input id="al" placeholder="contoh: salah input barang"><br><div class="row"><button class="btn ghost" id="x2">Kembali</button><button class="btn" id="ok2" style="background:var(--r)">Ya, batalkan</button></div>`);
        m2.querySelector('#x2').onclick = () => m2.remove();
        m2.querySelector('#ok2').onclick = async () => { const a = m2.querySelector('#al').value.trim(); if (a.length < 3) return toast('Alasan wajib diisi (min. 3 huruf)'); m2.querySelector('#ok2').disabled = true;
          const { error: e2 } = await db.rpc('batalkan_transaksi', { p_id: t.id, p_alasan: a }); if (e2) { toast(MIG(e2)); m2.querySelector('#ok2').disabled = false; return; }
          m2.remove(); m.remove(); toast(t.kode + ' dibatalkan, stok dikembalikan'); transaksi(); };
      };
    };
  }

  // =====================================================================
  // LAPORAN CUSTOM A4
  // =====================================================================
  const COLS = {   // [kunci, judul, tipe, butuhModal]
    transaksi: [['kode', 'Kode', 'txt'], ['waktu', 'Waktu', 'txt'], ['kasir', 'Kasir', 'txt'], ['metode', 'Metode', 'txt'], ['item', 'Item', 'num'], ['total', 'Total', 'rp'], ['status', 'Status', 'txt'], ['laba', 'Laba', 'rp', true]],
    produk: [['produk', 'Produk', 'txt'], ['kategori', 'Kategori', 'txt'], ['qty', 'Terjual', 'num'], ['omzet', 'Omzet', 'rp'], ['modal', 'Modal', 'rp', true], ['laba', 'Laba', 'rp', true], ['margin', 'Margin %', 'pct', true]],
    stok: [['produk', 'Produk', 'txt'], ['sku', 'SKU', 'txt'], ['barcode', 'Barcode', 'txt'], ['kategori', 'Kategori', 'txt'], ['satuan', 'Satuan', 'txt'], ['stok', 'Stok', 'num'], ['minimum', 'Min', 'num'], ['status', 'Status', 'txt'], ['harga_jual', 'Harga jual', 'rp'], ['modal', 'Modal', 'rp', true], ['nilai_stok', 'Nilai stok', 'rp', true]],
    bahan: [['bahan', 'Bahan', 'txt'], ['satuan', 'Satuan', 'txt'], ['stok', 'Stok', 'num'], ['minimum', 'Min', 'num'], ['status', 'Status', 'txt'], ['harga_satuan', 'Harga/satuan', 'rp'], ['nilai_stok', 'Nilai stok', 'rp']],
  };
  const SUMS = { transaksi: ['item', 'total', 'laba'], produk: ['qty', 'omzet', 'modal', 'laba'], stok: ['nilai_stok'], bahan: ['nilai_stok'] };
  const colsFor = j => (COLS[j] || []).filter(x => !x[3] || can('modal.lihat'));
  const fmtCell = (v, tp) => v == null || v === '' ? '-' : tp === 'rp' ? rp(v) : tp === 'num' ? fmtN(v) : tp === 'pct' ? fmtN(v) + '%' : String(v);

  async function laporan() {
    const el = $('#main');
    if (!can('laporan.lihat')) { el.innerHTML = '<p class="empty">Kamu tidak punya izin melihat laporan.</p>'; return; }
    const td = iso(new Date());
    const S = { jenis: 'ringkasan', per: 'bulanan', kd: td.slice(0, 8) + '01', ks: td, cat: '', prod: '', user: '', orient: 'portrait', cols: {} };
    const JENIS = [['ringkasan', 'Ringkasan'], ['transaksi', 'Transaksi'], ['produk', 'Penjualan per produk'], ['stok', 'Stok barang'], ...(can('hpp.lihat') ? [['bahan', 'Stok bahan']] : [])];
    const [cats, prods, users] = await Promise.all([getCats(), getProducts('', null, true).catch(() => []), can('akun.lihat') ? db.from('profiles').select('id,nama').order('nama').then(r => r.data || []) : Promise.resolve([])]);
    const hasPeriode = () => ['ringkasan', 'transaksi', 'produk'].includes(S.jenis), hasFilter = () => ['transaksi', 'produk', 'stok'].includes(S.jenis);
    const selCols = () => { const all = colsFor(S.jenis).map(x => x[0]); if (!S.cols[S.jenis]) S.cols[S.jenis] = new Set(all); return colsFor(S.jenis).filter(x => S.cols[S.jenis].has(x[0])); };
    const range = () => { const n = new Date(), t = new Date(n.getFullYear(), n.getMonth(), n.getDate());
      return S.per === 'kustom' ? [new Date(S.kd + 'T00:00:00'), new Date(S.ks + 'T00:00:00')] : S.per === 'harian' ? [t, t] : S.per === 'mingguan' ? [new Date(t.getFullYear(), t.getMonth(), t.getDate() - ((t.getDay() + 6) % 7)), t] : [new Date(t.getFullYear(), t.getMonth(), 1), t]; };
    const periodeTxt = () => { const [d, s] = range(); return +d === +s ? lbl(d) : `${lbl(d)} - ${lbl(s)}`; };

    function draw() {
      el.innerHTML = `<div class="noprint"><b>Laporan custom</b>
        <div style="margin:8px 0">${JENIS.map(([v, l]) => `<span class="chip ${S.jenis === v ? 'on' : ''}" data-j="${v}">${l}</span>`).join('')}</div>
        ${hasPeriode() ? `<div style="margin:6px 0">${['harian', 'mingguan', 'bulanan', 'kustom'].map(p => `<span class="chip ${S.per === p ? 'on' : ''}" data-p="${p}">${p[0].toUpperCase() + p.slice(1)}</span>`).join('')}</div>
          ${S.per === 'kustom' ? `<div class="row"><input type="date" id="kd" value="${S.kd}"><input type="date" id="ks" value="${S.ks}"></div>` : ''}` : ''}
        ${hasFilter() ? `<div class="row"><select id="fc"><option value="">Semua kategori</option>${cats.map(x => `<option value="${x.id}" ${S.cat == x.id ? 'selected' : ''}>${esc(x.nama)}</option>`).join('')}</select><select id="fp"><option value="">Semua produk</option>${prods.filter(p => !p.is_rakitan || S.jenis !== 'stok').map(p => `<option value="${p.id}" ${S.prod == p.id ? 'selected' : ''}>${esc(p.nama)}</option>`).join('')}</select></div>` : ''}
        ${['transaksi', 'produk'].includes(S.jenis) && users.length ? `<select id="fu"><option value="">Semua kasir</option>${users.map(u => `<option value="${u.id}" ${S.user === u.id ? 'selected' : ''}>${esc(u.nama)}</option>`).join('')}</select>` : ''}
        ${S.jenis !== 'ringkasan' ? `<div style="margin:8px 0"><span class="mut">Kolom:</span> ${colsFor(S.jenis).map(([k, l]) => `<label style="display:inline-flex;gap:4px;align-items:center;margin:2px 8px 2px 0"><input type="checkbox" data-c="${k}" ${selCols().some(x => x[0] === k) ? 'checked' : ''}>${l}</label>`).join('')}</div>` : ''}
        <div class="row"><select id="fo"><option value="portrait" ${S.orient === 'portrait' ? 'selected' : ''}>A4 Portrait</option><option value="landscape" ${S.orient === 'landscape' ? 'selected' : ''}>A4 Landscape</option></select><button class="btn" id="pv">Pratinjau</button></div>
        <div class="row">${can('laporan.unduh') ? '<button class="btn ghost" id="pdf">Unduh PDF</button><button class="btn ghost" id="csv">Unduh CSV (Excel)</button>' : '<p class="mut">Kamu hanya bisa melihat pratinjau. Unduh butuh izin "Unduh laporan".</p>'}</div></div>
        <div id="rep"></div>`;
      el.querySelectorAll('[data-j]').forEach(x => x.onclick = () => { S.jenis = x.dataset.j; draw(); });
      el.querySelectorAll('[data-p]').forEach(x => x.onclick = () => { S.per = x.dataset.p; draw(); });
      const on = (id, fn) => { const n = $(id); if (n) n.onchange = fn; };
      on('#kd', e => { S.kd = e.target.value; }); on('#ks', e => { S.ks = e.target.value; }); on('#fc', e => { S.cat = e.target.value; }); on('#fp', e => { S.prod = e.target.value; }); on('#fu', e => { S.user = e.target.value; });
      on('#fo', e => { S.orient = e.target.value; });
      el.querySelectorAll('[data-c]').forEach(x => x.onchange = () => { const set = S.cols[S.jenis]; if (x.checked) set.add(x.dataset.c); else if (set.size > 1) set.delete(x.dataset.c); else { x.checked = true; toast('Minimal satu kolom'); } });
      $('#pv').onclick = preview; const p = $('#pdf'); if (p) p.onclick = savePdfFile; const cs = $('#csv'); if (cs) cs.onclick = saveCsv;
    }

    // ---- bangun dokumen (data + format) ----
    async function buildDoc() {
      const st = await getStore(), doc = { toko: st, judul: '', periode: '', filter: '', sections: [] };
      const [d, s] = range(), r = { p_dari: iso(d), p_sampai: iso(s) };
      if (hasPeriode()) { if (!(+d <= +s)) throw new Error('Tanggal awal harus sebelum tanggal akhir'); doc.periode = 'Periode: ' + periodeTxt(); } else doc.periode = 'Per tanggal ' + lbl(new Date());
      const fl = []; if (hasFilter() && S.cat) fl.push('Kategori: ' + (cats.find(x => x.id == S.cat)?.nama || '')); if (hasFilter() && S.prod) fl.push('Produk: ' + (prods.find(x => x.id == S.prod)?.nama || '')); if (S.user && ['transaksi', 'produk'].includes(S.jenis)) fl.push('Kasir: ' + (users.find(x => x.id === S.user)?.nama || ''));
      doc.filter = fl.join(' | ');
      if (S.jenis === 'ringkasan') {
        doc.judul = 'Laporan Ringkasan Penjualan';
        const res = await Promise.all([db.rpc('report_summary', r), db.rpc('report_daily', r), db.rpc('report_top_products', { ...r, p_limit: 5 }), db.rpc('report_top_categories', r)]);
        const bad = res.find(x => x.error); if (bad) throw new Error(MIG(bad.error));
        const A = res[0].data?.[0] || {}, mod = can('modal.lihat');
        const sum = [['Total omzet', A.total_omzet, 'rp'], ...(mod ? [['Laba bersih', A.laba_bersih, 'rp'], ['Margin', A.margin_persen, 'pct']] : []), ['Jumlah transaksi', A.jumlah_transaksi, 'num'], ['Produk terjual', A.produk_terjual, 'num'], ['Rata-rata per transaksi', A.rata_rata_transaksi, 'rp']];
        doc.sections.push({ title: 'Ringkasan', head: ['Keterangan', 'Nilai'], body: sum.map(([a, v, tp]) => [a, fmtCell(num(v), tp)]), raw: sum.map(([a, v]) => [a, num(v)]), align: ['l', 'r'] });
        const dys = res[1].data || [], tp = res[2].data || [], ct = res[3].data || [];
        doc.sections.push({ title: 'Penjualan per hari', head: ['Tanggal', 'Transaksi', 'Penjualan'], body: dys.map(x => [lbl(new Date(x.tanggal + 'T00:00:00')), fmtN(x.jumlah_transaksi), rp(x.total_penjualan)]), raw: dys.map(x => [x.tanggal, num(x.jumlah_transaksi), num(x.total_penjualan)]), align: ['l', 'r', 'r'] });
        doc.sections.push({ title: '5 produk terlaris', head: ['Produk', 'Kategori', 'Terjual', 'Penjualan'], body: tp.map(x => [x.nama_produk, x.nama_kategori, fmtN(x.total_terjual), rp(x.total_penjualan)]), raw: tp.map(x => [x.nama_produk, x.nama_kategori, num(x.total_terjual), num(x.total_penjualan)]), align: ['l', 'l', 'r', 'r'] });
        doc.sections.push({ title: 'Kategori terlaris', head: ['Kategori', 'Omzet', 'Kontribusi'], body: ct.map(x => [x.kategori, rp(x.total_omzet), fmtN(x.persen) + '%']), raw: ct.map(x => [x.kategori, num(x.total_omzet), num(x.persen)]), align: ['l', 'r', 'r'] });
        return doc;
      }
      doc.judul = { transaksi: 'Laporan Daftar Transaksi', produk: 'Laporan Penjualan per Produk', stok: 'Laporan Stok Barang', bahan: 'Laporan Stok Bahan Resep' }[S.jenis];
      const { data, error } = await db.rpc('report_rows', { p_jenis: S.jenis, ...r, p_category_id: S.cat ? +S.cat : null, p_product_id: S.prod ? +S.prod : null, p_user_id: S.user || null });
      if (error) throw new Error(MIG(error)); const rows = data || [], cols = selCols();
      const live = S.jenis === 'transaksi' ? rows.filter(x => x.status !== 'batal') : rows, tot = {};
      (SUMS[S.jenis] || []).forEach(k => { tot[k] = live.reduce((a, x) => a + num(x[k]), 0); });
      if (S.jenis === 'produk') tot.margin = tot.omzet ? tot.laba / tot.omzet * 100 : 0;
      let first = true;
      const foot = cols.map(([k, , tp]) => { if (k in tot) return fmtCell(tot[k], tp); if (first) { first = false; return S.jenis === 'transaksi' ? `TOTAL (${live.length} selesai)` : `TOTAL (${rows.length})`; } return ''; });
      if (first === true) foot[0] = 'TOTAL';
      doc.sections.push({ title: '', head: cols.map(x => x[1]), body: rows.map(x => cols.map(([k, , tp]) => fmtCell(x[k], tp))), raw: rows.map(x => cols.map(([k]) => x[k] ?? '')), align: cols.map(x => ['rp', 'num', 'pct'].includes(x[2]) ? 'r' : 'l'), foot: rows.length ? foot : null, rawFoot: cols.map(([k]) => k in tot ? tot[k] : '') });
      if (S.jenis === 'transaksi' && rows.length !== live.length) doc.note = `${rows.length - live.length} transaksi batal ditampilkan tetapi tidak dihitung di total.`;
      return doc;
    }

    // ---- PDF A4 (nomor halaman, header berulang, tabel tidak terpotong) ----
    function buildPdf(doc) {
      if (!window.jspdf) throw new Error('Library PDF belum termuat');
      const d = new window.jspdf.jsPDF({ orientation: S.orient, unit: 'mm', format: 'a4' }), W = d.internal.pageSize.getWidth(), H = d.internal.pageSize.getHeight(), M = 14, TOP = 46, done = new Set();
      const head = () => { const n = d.internal.getCurrentPageInfo().pageNumber; if (done.has(n)) return; done.add(n);
        d.setTextColor(20); d.setFont('helvetica', 'bold'); d.setFontSize(13); d.text(doc.toko.nama_toko || 'KasirKu', M, 13);
        d.setFont('helvetica', 'normal'); d.setFontSize(8.5); const al = [doc.toko.alamat, doc.toko.telepon && 'Telp ' + doc.toko.telepon].filter(Boolean).join(' | '); if (al) d.text(d.splitTextToSize(al, W - 2 * M)[0], M, 18);
        if (doc.toko.deskripsi) { d.setFontSize(8); d.setTextColor(90); d.text(d.splitTextToSize(doc.toko.deskripsi, W - 2 * M)[0], M, 22); d.setTextColor(20); }
        d.setFont('helvetica', 'bold'); d.setFontSize(11); d.text(doc.judul, M, 29); d.setFont('helvetica', 'normal'); d.setFontSize(8.5); d.text(doc.periode, M, 34);
        if (doc.filter) d.text(d.splitTextToSize(doc.filter, W - 2 * M)[0], M, 38.5);
        d.setDrawColor(255, 138, 0); d.setLineWidth(0.5); d.line(M, 41, W - M, 41); };
      head(); let y = TOP;
      doc.sections.forEach(sec => {
        if (sec.title) { if (y > H - 40) { d.addPage(); head(); y = TOP; } d.setTextColor(20); d.setFont('helvetica', 'bold'); d.setFontSize(10); d.text(sec.title, M, y); y += 3; }
        d.autoTable({ startY: y, head: [sec.head], body: sec.body.length ? sec.body : [[{ content: 'Tidak ada data', colSpan: sec.head.length, styles: { halign: 'center' } }]], foot: sec.foot ? [sec.foot] : undefined, showFoot: 'lastPage',
          margin: { top: TOP, left: M, right: M, bottom: 16 }, styles: { fontSize: 8, cellPadding: 1.5, overflow: 'linebreak', textColor: 20 }, headStyles: { fillColor: [255, 138, 0], textColor: 255 }, footStyles: { fillColor: [240, 240, 240], textColor: 20, fontStyle: 'bold' },
          columnStyles: sec.align.reduce((a, al, j) => { if (al === 'r') a[j] = { halign: 'right' }; return a; }, {}), rowPageBreak: 'avoid', didParseCell: h => { if ((h.section === 'head' || h.section === 'foot') && sec.align[h.column.index] === 'r') h.cell.styles.halign = 'right'; }, didDrawPage: head });
        y = d.lastAutoTable.finalY + 8;
      });
      if (doc.note) { if (y > H - 20) { d.addPage(); head(); y = TOP; } d.setFont('helvetica', 'italic'); d.setFontSize(8); d.setTextColor(90); d.text(doc.note, M, y - 2); }
      const n = d.getNumberOfPages(), cetak = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
      for (let i = 1; i <= n; i++) { d.setPage(i); d.setFont('helvetica', 'normal'); d.setFontSize(8); d.setTextColor(110); d.text(`Halaman ${i} dari ${n}`, W / 2, H - 7, { align: 'center' }); d.text('Dicetak ' + cetak, M, H - 7); d.text('KasirKu', W - M, H - 7, { align: 'right' }); }
      return d;
    }
    const csvOf = doc => { const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`, out = [[doc.toko.nama_toko || 'KasirKu'], [doc.judul], [doc.periode], ...(doc.filter ? [[doc.filter]] : []), []];
      doc.sections.forEach(sec => { if (sec.title) out.push([sec.title]); out.push(sec.head); sec.raw.forEach(r => out.push(r)); if (sec.rawFoot) out.push(['TOTAL', ...sec.rawFoot.slice(1)]); out.push([]); });
      return '\ufeff' + out.map(r => r.map(q).join(';')).join('\n'); };
    const fname = ext => `laporan-${S.jenis}-${hasPeriode() ? iso(range()[0]) + '_sd_' + iso(range()[1]) : iso(new Date())}.${ext}`;

    // ---- pratinjau (lembar A4 di layar) ----
    function sheet(doc, pages) {
      const tb = sec => `<table style="width:100%;border-collapse:collapse;font-size:11px;margin:4px 0 12px"><tr>${sec.head.map((h, i) => `<th style="background:#ff8a00;color:#fff;padding:4px 6px;text-align:${sec.align[i] === 'r' ? 'right' : 'left'}">${esc(h)}</th>`).join('')}</tr>
        ${sec.body.map(r => `<tr>${r.map((v, i) => `<td style="border-bottom:1px solid #e5e5e5;padding:3px 6px;text-align:${sec.align[i] === 'r' ? 'right' : 'left'}">${esc(v)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${sec.head.length}" style="text-align:center;padding:8px">Tidak ada data</td></tr>`}
        ${sec.foot ? `<tr>${sec.foot.map((v, i) => `<td style="background:#f0f0f0;font-weight:700;padding:4px 6px;text-align:${sec.align[i] === 'r' ? 'right' : 'left'}">${esc(v)}</td>`).join('')}</tr>` : ''}</table>`;
      const t = doc.toko;
      return `<div class="mut" style="margin:8px 0">Pratinjau lembar A4 ${S.orient === 'landscape' ? 'landscape' : 'portrait'}${pages ? ` · PDF akan berisi <b>${pages} halaman</b> dengan nomor halaman` : ''}.</div>
        <div style="background:#fff;color:#111;border:1px solid #ccc;box-shadow:0 2px 8px rgba(0,0,0,.15);padding:14px;overflow-x:auto;max-width:100%;${S.orient === 'landscape' ? 'min-width:560px' : ''}">
        <div style="font-size:16px;font-weight:700">${esc(t.nama_toko || 'KasirKu')}</div><div style="font-size:11px">${esc([t.alamat, t.telepon && 'Telp ' + t.telepon].filter(Boolean).join(' | '))}</div>${t.deskripsi ? `<div style="font-size:10px;color:#555">${esc(t.deskripsi)}</div>` : ''}
        <div style="font-size:13px;font-weight:700;margin-top:8px">${esc(doc.judul)}</div><div style="font-size:11px">${esc(doc.periode)}${doc.filter ? ' · ' + esc(doc.filter) : ''}</div><hr style="border:0;border-top:2px solid #ff8a00;margin:6px 0 8px">
        ${doc.sections.map(sec => (sec.title ? `<div style="font-weight:700;font-size:12px">${esc(sec.title)}</div>` : '') + tb(sec)).join('')}${doc.note ? `<div style="font-size:10px;font-style:italic;color:#555">${esc(doc.note)}</div>` : ''}</div>`;
    }
    async function preview() {
      const b = $('#pv'); b.disabled = true; $('#rep').innerHTML = '<p class="empty">Menyusun laporan…</p>';
      try { const doc = await buildDoc(); let pages = 0; try { pages = buildPdf(doc).getNumberOfPages(); } catch {} $('#rep').innerHTML = sheet(doc, pages); }
      catch (e) { $('#rep').innerHTML = ''; toast(e.message || MIG(e)); } b.disabled = false;
    }
    async function savePdfFile() { try { const doc = await buildDoc(); await download(fname('pdf'), buildPdf(doc).output('blob')); } catch (e) { toast(e.message || MIG(e)); } }
    async function saveCsv() { try { const doc = await buildDoc(); await download(fname('csv'), new Blob([csvOf(doc)], { type: 'text/csv;charset=utf-8' })); } catch (e) { toast(e.message || MIG(e)); } }

    draw(); preview();
  }

  return { akun, audit, transaksi, laporan };
}
