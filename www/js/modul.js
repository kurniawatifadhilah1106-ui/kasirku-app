// Modul tambahan v2: Pengaturan (QRIS, rekening, kertas, printer), Akun & hak akses, HPP, label barcode.
// Dipanggil dari app.js: X = { ...X, ...modules({ ... }) }
function modules(c) {
  const { db, $, esc, rp, num, toast, modal, isAdmin, getMe, cfg, friendly, loadStore, refreshStore, download } = c;
  const KP = window.KasirPrint, KN = window.KasirNative, KB = window.KasirBarcode;
  const ERRMIG = e => (e && (e.code === '42P01' || e.code === '42703' || /does not exist|schema cache|Could not find/i.test(e.message || '')))
    ? 'Database belum dimigrasi. Jalankan docs/migrasi_v2.sql di Supabase (SQL Editor).' : friendly(e);
  const nowIso = () => new Date().toISOString();

  async function resizeImg(f, max, q) {
    try {
      const bm = await createImageBitmap(f), w = Math.min(max, bm.width), cv = document.createElement('canvas'); cv.width = w; cv.height = Math.round(bm.height * w / bm.width);
      const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(bm, 0, 0, cv.width, cv.height);
      return await new Promise(r => cv.toBlob(r, 'image/jpeg', q));
    } catch { return f; }
  }
  const removeFile = async url => { try { const i = String(url || '').indexOf('/product-images/'); if (i > 0) await db.storage.from('product-images').remove([decodeURIComponent(url.slice(i + 16).split('?')[0])]); } catch {} };

  // ---------- PRINTER ----------
  function printerPicker() {
    if (!KN?.isNative) { toast('Printer Bluetooth hanya tersedia di aplikasi Android.'); return Promise.resolve(null); }
    return new Promise(res => {
      const m = modal(`<h3>Pilih printer</h3><p class="mut">Pasangkan (pairing) printer dulu lewat Pengaturan Bluetooth HP. PIN biasanya 0000 atau 1234. Setelah itu pilih di sini.</p><div id="pl"><p class="mut">Memuat…</p></div><div class="row"><button class="btn ghost" id="bt">Buka pengaturan Bluetooth</button><button class="btn ghost" id="rf">Muat ulang</button></div>`);
      let done = false; const fin = v => { if (done) return; done = true; clearInterval(iv); m.remove(); res(v); };
      const iv = setInterval(() => { if (!m.isConnected) fin(null); }, 300);
      const q = s => m.querySelector(s);
      async function load() {
        q('#pl').innerHTML = '<p class="mut">Memuat…</p>';
        try {
          const ds = await KP.printer.list();
          q('#pl').innerHTML = ds.length ? ds.map(d => `<button class="btn ghost full" style="margin:4px 0;text-align:left" data-n="${esc(d.name)}" data-a="${esc(d.address)}">🖨️ ${esc(d.name)}<br><span class="mut">${esc(d.address)}</span></button>`).join('')
            : '<p class="mut">Belum ada perangkat Bluetooth yang dipasangkan. Tekan "Buka pengaturan Bluetooth", pasangkan printer, lalu "Muat ulang".</p>';
        } catch (e) { q('#pl').innerHTML = `<p style="color:var(--r)">${esc(e.message || e)}</p>`; }
      }
      q('#pl').onclick = e => { const b = e.target.closest('[data-a]'); if (!b) return; const p = { name: b.dataset.n, address: b.dataset.a }; KP.printer.set(p); fin(p); };
      q('#bt').onclick = () => KP.printer.openSettings().catch(e => toast(e.message || e));
      q('#rf').onclick = load; load();
    });
  }

  // Cetak struk: Android -> printer Bluetooth. Mengembalikan true kalau sudah ditangani (Android), false di web.
  async function printReceiptUI(r) {
    if (!KN?.isNative) return false;
    if (!r.lebar) r.lebar = (await loadStore()).lebar_kertas;
    try { await KP.printReceipt(r); toast('Struk dikirim ke printer'); }
    catch (e) {
      if (e.code === 'NO_PRINTER') { const p = await printerPicker(); if (p) await printReceiptUI(r); }
      else toast(e.message || 'Gagal mencetak. Coba "Bagikan PDF".');
    }
    return true;
  }

  async function testPrint() {
    const st = await loadStore();
    const ok = await printReceiptUI({ toko: st, kode: 'TES-PRINTER', waktu: new Date().toLocaleString('id-ID'), metode: 'tunai', items: [{ nama_produk: 'Contoh barang', jumlah: 2, harga_satuan: 5000, subtotal: 10000 }], total: 10000, bayar: 20000, kembalian: 10000, lebar: st.lebar_kertas });
    if (!ok) toast('Tes cetak hanya untuk aplikasi Android.');
  }

  function printerCard(box, onChange) {
    if (!KN?.isNative) { box.innerHTML = '<p class="mut">Printer Bluetooth tersedia di aplikasi Android. Di browser, struk dicetak lewat dialog cetak.</p>'; return; }
    const p = KP.printer.get();
    box.innerHTML = `<label>Printer Bluetooth (khusus HP ini)</label><div class="kv"><b>${p ? esc(p.name) : 'Belum dipilih'}</b><span class="mut">${p ? esc(p.address) : ''}</span></div>
      <div class="row"><button class="btn ghost" id="pp">${p ? 'Ganti printer' : 'Pilih printer'}</button><button class="btn ghost" id="ptest" ${p ? '' : 'disabled'}>Tes cetak</button>${p ? '<button class="btn ghost" id="pdel">Lepas</button>' : ''}</div>`;
    box.querySelector('#pp').onclick = async () => { await printerPicker(); printerCard(box, onChange); onChange?.(); };
    box.querySelector('#ptest').onclick = testPrint;
    const d = box.querySelector('#pdel'); if (d) d.onclick = () => { KP.printer.clear(); printerCard(box, onChange); onChange?.(); };
  }

  // ---------- PENGATURAN ----------
  async function pengaturan() {
    const el = $('#main');
    if (!isAdmin()) { el.innerHTML = '<p class="empty">Hanya admin yang boleh membuka Pengaturan.</p>'; return; }
    el.innerHTML = '<p class="empty">Memuat…</p>';
    const { data, error } = await db.from('store_settings').select('*').maybeSingle(); if (error) return toast(ERRMIG(error));
    const s = data || {}, migrated = 'lebar_kertas' in s; let rek = Array.isArray(s.rekening) ? [...s.rekening] : [];
    const saveRek = async () => { const { data: r, error: e } = await db.from('store_settings').update({ rekening: rek, updated_at: nowIso() }).eq('id', 1).select('id'); if (e || !r.length) { toast(e ? ERRMIG(e) : 'Ditolak. Pastikan login sebagai admin.'); return false; } s.rekening = rek; refreshStore(); return true; };

    function draw() {
      el.innerHTML = `${migrated ? '' : '<div class="warn">Database belum dimigrasi. Jalankan <b>docs/migrasi_v2.sql</b> di Supabase (SQL Editor) agar QRIS, rekening, dan ukuran kertas bisa disimpan.</div>'}
      <h3>Identitas toko</h3>
      <div class="card" style="display:block"><label>Nama toko (tampil di aplikasi dan struk)</label><input id="n" value="${esc(s.nama_toko)}"><label>Alamat</label><input id="a" value="${esc(s.alamat)}"><label>Telepon</label><input id="t" value="${esc(s.telepon)}"><label>Teks bawah struk</label><input id="f" value="${esc(s.footer_struk)}" placeholder="Terima kasih"><br><br><button class="btn full" id="sv">Simpan identitas</button></div>
      <h3>Pembayaran</h3>
      <div class="card" style="display:block"><b>QRIS</b>${s.qris_url ? `<div class="qris"><img id="qimg" src="${esc(s.qris_url)}" alt="QRIS toko"></div>` : '<p class="mut">Belum ada QRIS. Unggah foto atau screenshot kode QRIS tokomu.</p>'}<label>${s.qris_url ? 'Ganti gambar QRIS' : 'Gambar QRIS'}</label><input id="qf" type="file" accept="image/*"><div class="row"><button class="btn" id="qs">${s.qris_url ? 'Ganti QRIS' : 'Unggah QRIS'}</button>${s.qris_url ? '<button class="btn ghost" id="qd">Hapus QRIS</button>' : ''}</div></div>
      <div class="card" style="display:block"><div class="row" style="align-items:center"><b>Rekening transfer</b><button class="btn ghost sm" id="ra" style="flex:0 0 auto">+ Tambah</button></div>
        ${rek.map((r, i) => `<div class="kv"><span><b>${esc(r.bank)}</b> ${esc(r.no)}<br><span class="mut">a.n. ${esc(r.an || '-')}</span></span><span><button class="btn ghost sm" data-re="${i}">Ubah</button> <button class="btn ghost sm" data-rd="${i}">Hapus</button></span></div>`).join('') || '<p class="mut">Belum ada rekening. Rekening yang kamu isi muncul di halaman pembayaran saat metode Transfer dipilih.</p>'}</div>
      <h3>Struk dan printer</h3>
      <div class="card" style="display:block"><label>Ukuran kertas struk</label><div>${[58, 80].map(w => `<span class="chip ${+s.lebar_kertas === w ? 'on' : ''}" data-w="${w}">${w} mm</span>`).join('')}</div><div id="pc" style="margin-top:8px"></div></div>`;
      printerCard($('#pc'));

      $('#sv').onclick = async () => {
        const nama = $('#n').value.trim(); if (!nama) return toast('Nama toko wajib diisi');
        const { data: r, error: e } = await db.from('store_settings').update({ nama_toko: nama, alamat: $('#a').value.trim() || null, telepon: $('#t').value.trim() || null, ...(migrated ? { footer_struk: $('#f').value.trim() || null } : {}), updated_at: nowIso() }).eq('id', 1).select('id');
        if (e || !r.length) return toast(e ? ERRMIG(e) : 'Ditolak. Pastikan login sebagai admin.');
        Object.assign(s, { nama_toko: nama }); await refreshStore(); toast('Tersimpan');
      };
      $('#qs').onclick = async () => {
        const f = $('#qf').files[0]; if (!f) return toast('Pilih gambar QRIS dulu'); const b = $('#qs'); b.disabled = true;
        try {
          const blob = await resizeImg(f, 1000, 0.9), path = `toko/qris-${Date.now()}.jpg`;
          const up = await db.storage.from('product-images').upload(path, blob, { contentType: 'image/jpeg', upsert: true }); if (up.error) throw up.error;
          const url = db.storage.from('product-images').getPublicUrl(path).data.publicUrl;
          const { data: r, error: e } = await db.from('store_settings').update({ qris_url: url, updated_at: nowIso() }).eq('id', 1).select('id'); if (e) throw e; if (!r.length) throw new Error('Ditolak. Pastikan login sebagai admin.');
          removeFile(s.qris_url); s.qris_url = url; await refreshStore(); toast('QRIS tersimpan'); draw();
        } catch (e) { toast(ERRMIG(e)); b.disabled = false; }
      };
      const qd = $('#qd'); if (qd) qd.onclick = async () => {
        if (!confirm('Hapus QRIS? Pembeli tidak akan melihat QRIS di halaman pembayaran.')) return;
        const { data: r, error: e } = await db.from('store_settings').update({ qris_url: null, updated_at: nowIso() }).eq('id', 1).select('id'); if (e || !r.length) return toast(e ? ERRMIG(e) : 'Ditolak.');
        removeFile(s.qris_url); s.qris_url = null; await refreshStore(); draw();
      };
      $('#ra').onclick = () => rekForm();
      el.querySelectorAll('[data-re]').forEach(b => b.onclick = () => rekForm(+b.dataset.re));
      el.querySelectorAll('[data-rd]').forEach(b => b.onclick = async () => { const i = +b.dataset.rd; if (!confirm(`Hapus rekening ${rek[i].bank} ${rek[i].no}?`)) return; const old = [...rek]; rek.splice(i, 1); if (await saveRek()) draw(); else rek = old; });
      el.querySelectorAll('[data-w]').forEach(b => b.onclick = async () => {
        const w = +b.dataset.w; const { data: r, error: e } = await db.from('store_settings').update({ lebar_kertas: w, updated_at: nowIso() }).eq('id', 1).select('id');
        if (e || !r.length) return toast(e ? ERRMIG(e) : 'Ditolak.'); s.lebar_kertas = w; await refreshStore(); toast(`Ukuran kertas ${w} mm tersimpan`); draw();
      });
    }
    function rekForm(i) {
      const r = i == null ? {} : rek[i], BANK = ['BCA', 'BRI', 'BNI', 'Mandiri', 'BSI', 'CIMB Niaga', 'Permata', 'Jago', 'SeaBank', 'DANA', 'OVO', 'GoPay', 'ShopeePay'];
      const m = modal(`<h3>${i == null ? 'Tambah' : 'Ubah'} rekening</h3><label>Bank / e-wallet</label><input id="bk" list="bkl" value="${esc(r.bank)}" placeholder="contoh: BCA"><datalist id="bkl">${BANK.map(b => `<option value="${b}">`).join('')}</datalist><label>Nomor rekening / HP</label><input id="no" inputmode="numeric" value="${esc(r.no)}"><label>Atas nama</label><input id="an" value="${esc(r.an)}"><br><div class="row"><button class="btn ghost" id="x">Batal</button><button class="btn" id="ok">Simpan</button></div>`);
      m.querySelector('#x').onclick = () => m.remove();
      m.querySelector('#ok').onclick = async () => {
        const bank = m.querySelector('#bk').value.trim(), no = m.querySelector('#no').value.trim(), an = m.querySelector('#an').value.trim();
        if (!bank || !no) return toast('Bank dan nomor wajib diisi'); if (!/^[0-9 .\-]{4,30}$/.test(no)) return toast('Nomor hanya boleh angka (4-30 karakter)'); if (i == null && rek.length >= 10) return toast('Maksimal 10 rekening');
        const old = [...rek], row = { bank, no, an }; if (i == null) rek.push(row); else rek[i] = row;
        if (await saveRek()) { m.remove(); draw(); } else rek = old;
      };
    }
    draw();
  }

  // ---------- AKUN & HAK AKSES ----------
  async function akun() {
    const el = $('#main');
    if (!isAdmin()) { el.innerHTML = '<p class="empty">Hanya admin yang boleh mengelola akun.</p>'; return; }
    el.innerHTML = '<p class="empty">Memuat…</p>';
    const { data, error } = await db.from('profiles').select('*').order('nama'); if (error) return toast(ERRMIG(error));
    const me = getMe(), hasAktif = data.length && 'aktif' in data[0];
    el.innerHTML = `${hasAktif ? '' : '<div class="warn">Database belum dimigrasi. Jalankan <b>docs/migrasi_v2.sql</b> agar status aktif/nonaktif tersedia.</div>'}
      <div class="row" style="align-items:center"><b>Akun pengguna (${data.length})</b><button class="btn" id="au" style="flex:0 0 auto">+ Tambah akun</button></div>
      <p class="mut"><b>Admin</b>: semua menu dan pengaturan. <b>Kasir</b>: Kasir, melihat barang, dan transaksi miliknya. Akun nonaktif tidak bisa transaksi dan tidak bisa masuk.</p>
      <div id="ul">${data.map(u => { const self = u.id === me.id, on = u.aktif !== false;
        return `<div class="card" style="display:block"><div style="display:flex;gap:10px;align-items:center"><div class="ph">👤</div><div class="grow"><b>${esc(u.nama)}</b>${self ? ' <span class="mut">(kamu)</span>' : ''}<div class="mut">${esc(u.email || '-')}</div></div><span class="st ${on ? 'aman' : 'habis'}">${on ? 'Aktif' : 'Nonaktif'}</span></div>
          <div class="mut" style="margin:6px 0">Peran: <b>${esc(u.role)}</b></div>
          <button class="btn ghost sm" data-act="nama" data-id="${u.id}">Ubah nama</button>
          <button class="btn ghost sm" data-act="role" data-id="${u.id}" data-v="${u.role === 'admin' ? 'kasir' : 'admin'}" ${self ? 'disabled' : ''}>${u.role === 'admin' ? 'Jadikan Kasir' : 'Jadikan Admin'}</button>
          ${hasAktif ? `<button class="btn ghost sm" data-act="aktif" data-id="${u.id}" data-v="${on ? 0 : 1}" ${self ? 'disabled' : ''}>${on ? 'Nonaktifkan' : 'Aktifkan'}</button>` : ''}</div>`; }).join('')}</div>`;
    const upd = async (id, patch, msg) => { const { data: r, error: e } = await db.from('profiles').update(patch).eq('id', id).select('id'); if (e) return toast(e.message || ERRMIG(e)); if (!r.length) return toast('Ditolak. Pastikan login sebagai admin.'); toast(msg); akun(); };
    $('#ul').onclick = async e => {
      const b = e.target.closest('[data-act]'); if (!b || b.disabled) return; const id = b.dataset.id, u = data.find(x => x.id === id);
      if (b.dataset.act === 'role') { if (confirm(`Ubah peran ${u.nama} menjadi ${b.dataset.v}?`)) upd(id, { role: b.dataset.v }, 'Peran diubah'); }
      else if (b.dataset.act === 'aktif') { const on = b.dataset.v === '1'; if (confirm(`${on ? 'Aktifkan' : 'Nonaktifkan'} akun ${u.nama}?`)) upd(id, { aktif: on }, on ? 'Akun diaktifkan' : 'Akun dinonaktifkan'); }
      else if (b.dataset.act === 'nama') {
        const m = modal(`<h3>Ubah nama</h3><input id="nm" value="${esc(u.nama)}"><br><br><div class="row"><button class="btn ghost" id="x">Batal</button><button class="btn" id="ok">Simpan</button></div>`);
        m.querySelector('#x').onclick = () => m.remove();
        m.querySelector('#ok').onclick = () => { const n = m.querySelector('#nm').value.trim(); if (!n) return toast('Nama wajib diisi'); m.remove(); upd(id, { nama: n }, 'Nama diubah'); };
      }
    };
    $('#au').onclick = () => {
      const m = modal(`<h3>Tambah akun kasir</h3><label>Nama</label><input id="nm"><label>Email</label><input id="em" type="email" autocapitalize="none" autocorrect="off" spellcheck="false"><label>Password (min. 6 karakter)</label><input id="pw" type="text" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false">
        <p class="mut" style="background:var(--os);padding:10px;border-radius:12px">Akun baru otomatis aktif dengan peran Kasir. Catat password lalu berikan ke orangnya. Kalau Supabase mewajibkan konfirmasi email, orang itu harus konfirmasi dulu (atau matikan "Confirm email" di Supabase).</p><div class="row"><button class="btn ghost" id="x">Batal</button><button class="btn" id="ok">Buat akun</button></div>`);
      m.querySelector('#x').onclick = () => m.remove();
      m.querySelector('#ok').onclick = async () => {
        const nama = m.querySelector('#nm').value.trim(), email = m.querySelector('#em').value.trim().toLowerCase(), password = m.querySelector('#pw').value;
        if (!nama || !email) return toast('Nama dan email wajib diisi'); if (!/^\S+@\S+\.\S+$/.test(email)) return toast('Format email tidak valid'); if (password.length < 6) return toast('Password minimal 6 karakter');
        const b = m.querySelector('#ok'); b.disabled = true;
        try {
          // Klien terpisah supaya sesi admin tidak berganti jadi akun baru.
          const tmp = supabase.createClient(cfg.url, cfg.anonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'kasirku-tmp' } });
          const { data: d, error: e } = await tmp.auth.signUp({ email, password, options: { data: { nama } } }); if (e) throw e;
          const uid = d?.user?.id; if (!uid || (d.user.identities && d.user.identities.length === 0)) throw new Error('Email ini sudah terdaftar.');
          const { data: r, error: e2 } = await db.from('profiles').update({ aktif: true, nama }).eq('id', uid).select('id'); if (e2) throw e2; if (!r.length) throw new Error('Akun dibuat tetapi gagal diaktifkan. Aktifkan manual di daftar akun.');
          m.remove(); toast(d.session ? 'Akun kasir dibuat' : 'Akun dibuat. Orang tersebut perlu konfirmasi email dulu.'); akun();
        } catch (e) { toast(/rate limit/i.test(e.message || '') ? 'Terlalu banyak percobaan. Tunggu beberapa menit.' : (e.message || ERRMIG(e))); b.disabled = false; }
      };
    };
  }

  // ---------- HPP (bahan + rakitan) ----------
  let hppSub = 'bahan';
  async function hpp() {
    const el = $('#main');
    if (!isAdmin()) { el.innerHTML = '<p class="empty">Hanya admin yang boleh membuka HPP.</p>'; return; }
    el.innerHTML = '<p class="empty">Memuat…</p>';
    const [b, r, it, pr] = await Promise.all([db.from('hpp_bahan').select('*').order('nama'), db.from('hpp_rakitan').select('*').order('nama'), db.from('hpp_rakitan_item').select('*'), db.from('v_products').select('id,nama,harga_beli,harga_jual').order('nama')]);
    const bad = [b, r, it, pr].find(x => x.error); if (bad) { el.innerHTML = `<div class="warn">${esc(ERRMIG(bad.error))}</div>`; return; }
    const D = { bahan: b.data, rakitan: r.data, items: it.data, produk: pr.data }, bm = id => D.bahan.find(x => x.id == id), pm = id => D.produk.find(x => x.id == id);
    const calc = x => { const its = D.items.filter(i => i.rakitan_id == x.id), tb = its.reduce((a, i) => a + num(i.jumlah) * num(bm(i.bahan_id)?.harga_per_satuan), 0); return { its, tb, hpp: Math.round(((tb + num(x.biaya_lain)) / (num(x.hasil_porsi) || 1)) * 100) / 100 }; };
    const rp2 = n => rp(n);

    function draw() {
      const tabs = `<div style="margin-bottom:8px"><span class="chip ${hppSub === 'bahan' ? 'on' : ''}" data-s="bahan">Bahan (${D.bahan.length})</span><span class="chip ${hppSub === 'rakitan' ? 'on' : ''}" data-s="rakitan">Rakitan / Resep (${D.rakitan.length})</span></div>`;
      el.innerHTML = tabs + (hppSub === 'bahan'
        ? `<p class="mut">Isi harga modal tiap bahan atau barang mentah. Harga ini dipakai untuk menghitung modal rakitan.</p><div class="row"><input id="hq" placeholder="Cari bahan"><button class="btn" id="ba" style="flex:0 0 auto">+ Bahan</button></div><div id="bl"></div>`
        : `<p class="mut">Rakitan = produk jadi yang dibuat dari beberapa bahan (contoh: kopi susu = kopi + susu + gula + gelas). HPP dihitung otomatis dari harga bahan.</p><div class="row"><button class="btn" id="ra">+ Rakitan baru</button>${D.rakitan.some(x => x.product_id && Math.abs(num(pm(x.product_id)?.harga_beli) - calc(x).hpp) >= 0.01) ? '<button class="btn ghost" id="rall">Terapkan semua ke modal</button>' : ''}</div><div id="rl"></div>`);
      el.querySelectorAll('[data-s]').forEach(x => x.onclick = () => { hppSub = x.dataset.s; draw(); });
      if (hppSub === 'bahan') { $('#ba').onclick = () => bahanForm(); $('#hq').oninput = listBahan; listBahan(); } else { $('#ra').onclick = () => rakitanForm(); const ra = $('#rall'); if (ra) ra.onclick = applyAll; listRakitan(); }
    }
    function listBahan() {
      const q = ($('#hq')?.value || '').toLowerCase(), rows = D.bahan.filter(x => x.nama.toLowerCase().includes(q));
      $('#bl').innerHTML = rows.map(x => { const pakai = new Set(D.items.filter(i => i.bahan_id == x.id).map(i => i.rakitan_id)).size;
        return `<div class="card" style="display:block"><div class="kv"><b>${esc(x.nama)}</b><b class="or">${rp2(x.harga_per_satuan)} / ${esc(x.satuan)}</b></div><div class="mut">${esc(x.catatan || '')}${pakai ? ` · dipakai di ${pakai} rakitan` : ''}</div><button class="btn ghost sm" data-be="${x.id}">Ubah</button> <button class="btn ghost sm" data-bd="${x.id}">Hapus</button></div>`; }).join('') || '<p class="empty">Belum ada bahan.</p>';
      $('#bl').querySelectorAll('[data-be]').forEach(x => x.onclick = () => bahanForm(bm(x.dataset.be)));
      $('#bl').querySelectorAll('[data-bd]').forEach(x => x.onclick = async () => {
        const o = bm(x.dataset.bd); if (!confirm(`Hapus bahan ${o.nama}?`)) return;
        const { data: d, error: e } = await db.from('hpp_bahan').delete().eq('id', o.id).select('id');
        if (e) return toast(e.code === '23503' ? `Bahan ${o.nama} masih dipakai di rakitan. Hapus dulu dari rakitannya.` : ERRMIG(e)); if (!d.length) return toast('Hapus ditolak.'); hpp();
      });
    }
    function bahanForm(o) {
      const SAT = ['gram', 'kg', 'ml', 'liter', 'pcs', 'butir', 'lembar', 'sachet', 'bungkus', 'gelas', 'porsi'];
      const m = modal(`<h3>${o ? 'Ubah' : 'Tambah'} bahan</h3><label>Nama bahan</label><input id="nm" value="${esc(o?.nama)}" placeholder="contoh: Kopi bubuk"><label>Satuan</label><input id="st" list="stl" value="${esc(o?.satuan || 'gram')}"><datalist id="stl">${SAT.map(s => `<option value="${s}">`).join('')}</datalist>
        <label>Harga per 1 satuan (Rp)</label><input id="hg" type="number" min="0" step="any" value="${o ? num(o.harga_per_satuan) : ''}">
        <div class="mut" style="background:var(--os);padding:10px;border-radius:12px;margin-top:8px">Bantu hitung dari kemasan: beli <input id="kh" type="number" min="0" placeholder="harga kemasan (Rp)" style="margin:4px 0"> isi <input id="ki" type="number" min="0" step="any" placeholder="isi kemasan (dalam satuan di atas)" style="margin:4px 0"><button class="btn ghost sm" id="hh">Hitung harga per satuan</button></div>
        <label>Catatan (opsional)</label><input id="ct" value="${esc(o?.catatan)}"><br><div class="row"><button class="btn ghost" id="x">Batal</button><button class="btn" id="ok">Simpan</button></div>`);
      const g = s => m.querySelector(s);
      g('#hh').onclick = () => { const h = +g('#kh').value, i = +g('#ki').value; if (!(h > 0) || !(i > 0)) return toast('Isi harga kemasan dan isi kemasan'); g('#hg').value = Math.round(h / i * 100) / 100; };
      g('#x').onclick = () => m.remove();
      g('#ok').onclick = async () => {
        const nama = g('#nm').value.trim(), satuan = g('#st').value.trim(), harga = +g('#hg').value;
        if (!nama) return toast('Nama bahan wajib diisi'); if (!satuan) return toast('Satuan wajib diisi'); if (g('#hg').value === '' || !(harga >= 0)) return toast('Harga per satuan wajib diisi');
        g('#ok').disabled = true; const row = { nama, satuan, harga_per_satuan: harga, catatan: g('#ct').value.trim() || null };
        const { data: d, error: e } = o ? await db.from('hpp_bahan').update(row).eq('id', o.id).select('id') : await db.from('hpp_bahan').insert(row).select('id');
        if (e) { toast(e.code === '23505' ? `Bahan "${nama}" sudah ada.` : ERRMIG(e)); g('#ok').disabled = false; return; } if (!d.length) { toast('Ditolak. Pastikan login sebagai admin.'); g('#ok').disabled = false; return; }
        m.remove(); hpp();
      };
    }
    function listRakitan() {
      $('#rl').innerHTML = D.rakitan.map(x => { const k = calc(x), p = x.product_id ? pm(x.product_id) : null, beda = p && Math.abs(num(p.harga_beli) - k.hpp) >= 0.01;
        return `<div class="card" style="display:block"><div class="kv"><b>${esc(x.nama)}</b><b class="or">${rp2(k.hpp)} <span class="mut">/ porsi</span></b></div>
          <div class="mut">${k.its.length} bahan · bahan ${rp2(k.tb)} + biaya lain ${rp2(x.biaya_lain)} ÷ ${num(x.hasil_porsi)} porsi</div>
          ${p ? `<div class="mut">Produk: <b>${esc(p.nama)}</b> · jual ${rp2(p.harga_jual)} · margin <b style="color:var(--${p.harga_jual - k.hpp >= 0 ? 'g' : 'r'})">${rp2(p.harga_jual - k.hpp)}</b> · modal tercatat ${rp2(p.harga_beli)}</div>` : '<div class="mut">Belum dihubungkan ke produk</div>'}
          <button class="btn ghost sm" data-re="${x.id}">Ubah</button> ${beda ? `<button class="btn sm" data-ra="${x.id}">Terapkan ke modal</button> ` : ''}<button class="btn ghost sm" data-rd="${x.id}">Hapus</button></div>`; }).join('') || '<p class="empty">Belum ada rakitan.</p>';
      $('#rl').querySelectorAll('[data-re]').forEach(x => x.onclick = () => rakitanForm(D.rakitan.find(y => y.id == x.dataset.re)));
      $('#rl').querySelectorAll('[data-ra]').forEach(x => x.onclick = () => apply(+x.dataset.ra));
      $('#rl').querySelectorAll('[data-rd]').forEach(x => x.onclick = async () => { const o = D.rakitan.find(y => y.id == x.dataset.rd); if (!confirm(`Hapus rakitan ${o.nama}? Modal produk yang sudah tercatat tidak berubah.`)) return; const { data: d, error: e } = await db.from('hpp_rakitan').delete().eq('id', o.id).select('id'); if (e || !d.length) return toast(e ? ERRMIG(e) : 'Hapus ditolak.'); hpp(); });
    }
    async function apply(id, silent) { const { data: v, error: e } = await db.rpc('terapkan_hpp', { p_rakitan_id: id }); if (e) { toast(ERRMIG(e)); return false; } if (!silent) { toast(`Modal produk diperbarui: ${rp2(v)}`); hpp(); } return true; }
    async function applyAll() { const t = D.rakitan.filter(x => x.product_id && Math.abs(num(pm(x.product_id)?.harga_beli) - calc(x).hpp) >= 0.01); if (!t.length || !confirm(`Terapkan HPP ke modal ${t.length} produk?`)) return; let n = 0; for (const x of t) if (await apply(x.id, true)) n++; toast(`${n} produk diperbarui`); hpp(); }

    function rakitanForm(o) {
      if (!D.bahan.length) return toast('Tambah bahan dulu di tab Bahan.');
      const used = new Set(D.rakitan.filter(x => x.product_id && x.id !== o?.id).map(x => x.product_id));
      let rows = o ? calc(o).its.map(i => ({ bahan_id: i.bahan_id, jumlah: num(i.jumlah) })) : [{ bahan_id: D.bahan[0].id, jumlah: '' }];
      const m = modal(`<h3>${o ? 'Ubah' : 'Tambah'} rakitan</h3><label>Nama rakitan</label><input id="nm" value="${esc(o?.nama)}" placeholder="contoh: Kopi susu gelas">
        <label>Produk yang dihubungkan (opsional)</label><select id="pd"><option value="">Tidak dihubungkan</option>${D.produk.filter(p => !used.has(p.id)).map(p => `<option value="${p.id}" ${o?.product_id == p.id ? 'selected' : ''}>${esc(p.nama)}</option>`).join('')}</select>
        <div class="row"><div><label>Hasil jadi (porsi/unit)</label><input id="hs" type="number" min="0.01" step="any" value="${o ? num(o.hasil_porsi) : 1}"></div><div><label>Biaya lain (Rp)</label><input id="bl" type="number" min="0" step="any" value="${o ? num(o.biaya_lain) : 0}"></div></div>
        <label>Bahan yang dipakai</label><div id="rw"></div><button class="btn ghost sm" id="ab">+ Tambah bahan</button>
        <div id="sm" class="mut" style="background:var(--os);padding:10px;border-radius:12px;margin:10px 0"></div><label>Catatan (opsional)</label><input id="ct" value="${esc(o?.catatan)}"><br><div class="row"><button class="btn ghost" id="x">Batal</button><button class="btn" id="ok">Simpan</button></div>`);
      const g = s => m.querySelector(s);
      const sum = () => { const tb = rows.reduce((a, x) => a + num(x.jumlah) * num(bm(x.bahan_id)?.harga_per_satuan), 0), hs = +g('#hs').value || 1, bl = +g('#bl').value || 0, h = (tb + bl) / hs, p = pm(g('#pd').value);
        g('#sm').innerHTML = `Bahan <b>${rp2(tb)}</b> + biaya lain <b>${rp2(bl)}</b> ÷ ${hs} porsi<br>HPP per porsi: <b class="or" style="font-size:18px">${rp2(h)}</b>${p ? `<br>Harga jual ${rp2(p.harga_jual)} · margin <b style="color:var(--${p.harga_jual - h >= 0 ? 'g' : 'r'})">${rp2(p.harga_jual - h)}</b>` : ''}`; };
      const drawRows = () => { g('#rw').innerHTML = rows.map((x, i) => `<div class="row" style="align-items:center"><select data-b="${i}">${D.bahan.map(b => `<option value="${b.id}" ${b.id == x.bahan_id ? 'selected' : ''}>${esc(b.nama)} (${rp2(b.harga_per_satuan)}/${esc(b.satuan)})</option>`).join('')}</select><input data-j="${i}" type="number" min="0" step="any" placeholder="jumlah" value="${x.jumlah}" style="flex:0 0 90px"><button class="btn ghost sq" data-d="${i}" aria-label="Hapus bahan">✕</button></div>`).join('');
        g('#rw').querySelectorAll('[data-b]').forEach(s => s.onchange = () => { rows[+s.dataset.b].bahan_id = +s.value; sum(); });
        g('#rw').querySelectorAll('[data-j]').forEach(s => s.oninput = () => { rows[+s.dataset.j].jumlah = s.value; sum(); });
        g('#rw').querySelectorAll('[data-d]').forEach(s => s.onclick = () => { rows.splice(+s.dataset.d, 1); drawRows(); }); sum(); };
      g('#ab').onclick = () => { rows.push({ bahan_id: D.bahan[0].id, jumlah: '' }); drawRows(); };
      ['#hs', '#bl', '#pd'].forEach(s => { g(s).oninput = g(s).onchange = sum; }); drawRows();
      g('#x').onclick = () => m.remove();
      g('#ok').onclick = async () => {
        const nama = g('#nm').value.trim(), hs = +g('#hs').value, bl = +g('#bl').value || 0, list = rows.filter(x => num(x.jumlah) > 0).map(x => ({ bahan_id: +x.bahan_id, jumlah: num(x.jumlah) }));
        if (!nama) return toast('Nama rakitan wajib diisi'); if (!(hs > 0)) return toast('Hasil jadi harus lebih dari 0'); if (!list.length) return toast('Isi minimal 1 bahan dengan jumlah > 0');
        if (new Set(list.map(x => x.bahan_id)).size !== list.length) return toast('Ada bahan yang dipilih dua kali. Gabungkan jumlahnya.');
        g('#ok').disabled = true;
        try {
          const row = { nama, product_id: g('#pd').value ? +g('#pd').value : null, hasil_porsi: hs, biaya_lain: bl, catatan: g('#ct').value.trim() || null };
          const { data: d, error: e } = o ? await db.from('hpp_rakitan').update(row).eq('id', o.id).select('id') : await db.from('hpp_rakitan').insert(row).select('id');
          if (e) throw e; if (!d.length) throw new Error('Ditolak. Pastikan login sebagai admin.'); const id = d[0].id;
          const up = await db.from('hpp_rakitan_item').upsert(list.map(x => ({ rakitan_id: id, ...x })), { onConflict: 'rakitan_id,bahan_id' }).select('id'); if (up.error) throw up.error;
          const keep = new Set(list.map(x => x.bahan_id)), gone = o ? D.items.filter(i => i.rakitan_id == o.id && !keep.has(+i.bahan_id)).map(i => i.id) : [];
          if (gone.length) { const dl = await db.from('hpp_rakitan_item').delete().in('id', gone).select('id'); if (dl.error) throw dl.error; }
          m.remove(); hpp();
        } catch (e) { toast(e.code === '23505' ? 'Produk ini sudah punya rakitan lain.' : (e.code === '23514' ? 'Nilai tidak valid (jumlah/hasil harus > 0).' : ERRMIG(e))); g('#ok').disabled = false; }
      };
    }
    draw();
  }

  // ---------- LABEL BARCODE ----------
  function labelModal(p, reload) {
    const st = () => KP.printer.get(), has = !!p.barcode;
    const m = modal(`<h3>Label barcode</h3><b>${esc(p.nama)}</b><div class="mut">${rp(p.harga_jual)}</div>
      ${has ? `<div style="text-align:center;margin:10px 0"><canvas id="cv" style="max-width:100%"></canvas></div><label>Jumlah label</label><input id="qt" type="number" min="1" max="200" value="${p.stok > 0 ? Math.min(p.stok, 24) : 1}">
        <div class="row"><button class="btn" id="pdf">Bagikan PDF (kertas A4)</button></div><div class="row"><button class="btn ghost" id="th">Cetak 1 label ke printer</button></div>`
        : '<p class="mut">Barang ini belum punya barcode. Buat barcode otomatis (EAN-13 internal toko), lalu tempel labelnya di barang.</p><button class="btn full" id="gen">Buat dan simpan barcode</button>'}
      <br><button class="btn ghost full" id="x">Tutup</button>`);
    const g = s => m.querySelector(s); g('#x').onclick = () => m.remove();
    if (!has) { g('#gen').onclick = async () => {
      for (let i = 0; i < 5; i++) { const code = KB.genEan13(); const { data, error } = await db.from('products').update({ barcode: code }).eq('id', p.id).select('id'); if (error && error.code === '23505') continue; if (error || !data.length) return toast(error ? friendly(error) : 'Ditolak. Pastikan login sebagai admin.'); m.remove(); reload?.(); toast('Barcode dibuat: ' + code); return; }
      toast('Gagal membuat barcode unik. Coba lagi.'); }; return; }
    try { KB.draw(g('#cv'), p.barcode, { height: 70 }); } catch (e) { g('#cv').replaceWith(Object.assign(document.createElement('p'), { className: 'mut', textContent: 'Barcode tidak bisa digambar: ' + e.message })); }
    g('#pdf').onclick = async () => { const n = Math.max(1, Math.min(200, parseInt(g('#qt').value) || 1)); try { await download(`label-${(p.sku || p.id)}.pdf`, KB.labelPdf([{ p, qty: n }], rp)); } catch (e) { toast('Gagal membuat PDF: ' + e.message); } };
    g('#th').onclick = async () => {
      if (!KN?.isNative) return toast('Cetak label ke printer hanya di aplikasi Android. Gunakan PDF.');
      try { if (!st()) { const pk = await printerPicker(); if (!pk) return; } const s = await loadStore(), lebar = +s.lebar_kertas === 80 ? 80 : 58; await KP.printer.send(KP.rasterBytes(KB.labelCanvas(p, KP.DOTS[lebar], rp)), st().address); toast('Label dikirim ke printer'); }
      catch (e) { toast(e.message || 'Gagal mencetak label'); }
    };
  }

  return { pengaturan, akun, hpp, printerCard, printerPicker, printReceiptUI, labelModal };
}
