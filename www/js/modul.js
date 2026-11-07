// Modul tambahan v2: Pengaturan (QRIS, rekening, kertas, printer), Akun & hak akses, HPP, label barcode.
// Dipanggil dari app.js: X = { ...X, ...modules({ ... }) }
function modules(c) {
  const { db, $, esc, rp, num, toast, modal, isAdmin, can, getMe, cfg, friendly, loadStore, refreshStore, download } = c;
  const KP = window.KasirPrint, KN = window.KasirNative, KB = window.KasirBarcode;
  const ERRMIG = e => (e && (e.code === '42P01' || e.code === '42703' || /does not exist|schema cache|Could not find/i.test(e.message || '')))
    ? 'Database belum dimigrasi. Jalankan docs/migrasi_v2.sql, migrasi_v3.sql, migrasi_v3_tahap2.sql, lalu migrasi_v3_perbaikan.sql di Supabase (SQL Editor).' : friendly(e);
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
    if (!r.lebar) r.lebar = (await loadStore()).lebar_kertas;   // ukuran printer terpilih (per HP) diutamakan di KP.printReceipt
    try { await KP.printReceipt(r); toast('Struk dikirim ke printer'); }
    catch (e) {
      if (e.code === 'NO_PRINTER') { const p = await printerPicker(); if (p) await printReceiptUI(r); }
      else toast((e.message || 'Gagal mencetak') + ' Transaksi tetap tersimpan; bisa dicetak ulang dari Riwayat.');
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
    const pw = p ? (+p.lebar === 80 ? 80 : (+p.lebar === 58 ? 58 : 0)) : 0;
    box.innerHTML = `<label>Printer Bluetooth (khusus HP ini, hanya untuk struk)</label><div class="kv"><b>${p ? esc(p.name) : 'Belum dipilih'}</b><span class="mut">${p ? esc(p.address) : ''}</span></div>
      ${p ? `<label>Ukuran kertas printer ini</label><div>${[58, 80].map(w => `<span class="chip ${pw === w ? 'on' : ''}" data-pw="${w}">${w} mm</span>`).join('')}</div>${pw ? '' : '<div class="mut">Belum dipilih: memakai ukuran bawaan toko.</div>'}` : ''}
      <div class="row"><button class="btn ghost" id="pp">${p ? 'Ganti printer' : 'Pilih printer'}</button><button class="btn ghost" id="ptest" ${p ? '' : 'disabled'}>Tes cetak</button>${p ? '<button class="btn ghost" id="pdel">Lepas</button>' : ''}</div>`;
    box.querySelector('#pp').onclick = async () => { await printerPicker(); printerCard(box, onChange); onChange?.(); };
    box.querySelectorAll('[data-pw]').forEach(b => b.onclick = () => { KP.printer.setLebar(+b.dataset.pw); printerCard(box, onChange); onChange?.(); toast(`Kertas printer ini: ${b.dataset.pw} mm`); });
    box.querySelector('#ptest').onclick = testPrint;
    const d = box.querySelector('#pdel'); if (d) d.onclick = () => { KP.printer.clear(); printerCard(box, onChange); onChange?.(); };
  }

  // ---------- PENGATURAN ----------
  async function pengaturan() {
    const el = $('#main');
    if (!can('toko.lihat')) { el.innerHTML = '<p class="empty">Kamu tidak punya izin membuka Pengaturan.</p>'; return; }
    const canEdit = can('toko.edit');
    el.innerHTML = '<p class="empty">Memuat…</p>';
    const { data, error } = await db.from('store_settings').select('*').maybeSingle(); if (error) return toast(ERRMIG(error));
    const s = data || {}, migrated = 'lebar_kertas' in s, migrated2 = 'deskripsi' in s; let rek = Array.isArray(s.rekening) ? [...s.rekening] : [];
    const saveRek = async () => { const { data: r, error: e } = await db.from('store_settings').update({ rekening: rek, updated_at: nowIso() }).eq('id', 1).select('id'); if (e || !r.length) { toast(e ? ERRMIG(e) : 'Ditolak. Kamu tidak punya izin mengubah pengaturan toko.'); return false; } s.rekening = rek; refreshStore(); return true; };

    function draw() {
      el.innerHTML = `${migrated ? '' : '<div class="warn">Database belum dimigrasi. Jalankan <b>docs/migrasi_v2.sql</b> di Supabase (SQL Editor) agar QRIS, rekening, dan ukuran kertas bisa disimpan.</div>'}${migrated2 ? '' : '<div class="warn">Deskripsi toko butuh <b>docs/migrasi_v3_tahap2.sql</b>.</div>'}
      <h3>Identitas toko</h3>
      <div class="card" style="display:block"><label>Nama toko (tampil di aplikasi dan struk)</label><input id="n" value="${esc(s.nama_toko)}"><label>Deskripsi toko</label><textarea id="ds" rows="2" placeholder="contoh: Warung kelontong & minuman racikan, buka 06.00-21.00" ${migrated2 ? '' : 'disabled'}>${esc(s.deskripsi)}</textarea><label>Alamat</label><input id="a" value="${esc(s.alamat)}"><label>Telepon</label><input id="t" value="${esc(s.telepon)}"><label>Teks bawah struk</label><input id="f" value="${esc(s.footer_struk)}" placeholder="Terima kasih"><br><br><button class="btn full" id="sv">Simpan identitas</button></div>
      <h3>Pembayaran</h3>
      <div class="card" style="display:block"><b>QRIS</b>${s.qris_url ? `<div class="qris"><img id="qimg" src="${esc(s.qris_url)}" alt="QRIS toko"></div>` : '<p class="mut">Belum ada QRIS. Unggah foto atau screenshot kode QRIS tokomu.</p>'}<label>${s.qris_url ? 'Ganti gambar QRIS' : 'Gambar QRIS'}</label><input id="qf" type="file" accept="image/*"><div class="row"><button class="btn" id="qs">${s.qris_url ? 'Ganti QRIS' : 'Unggah QRIS'}</button>${s.qris_url ? '<button class="btn ghost" id="qd">Hapus QRIS</button>' : ''}</div></div>
      <div class="card" style="display:block"><div class="row" style="align-items:center"><b>Rekening transfer</b><button class="btn ghost sm" id="ra" style="flex:0 0 auto">+ Tambah</button></div>
        ${rek.map((r, i) => `<div class="kv"><span><b>${esc(r.bank)}</b> ${esc(r.no)}<br><span class="mut">a.n. ${esc(r.an || '-')}</span></span><span><button class="btn ghost sm" data-re="${i}">Ubah</button> <button class="btn ghost sm" data-rd="${i}">Hapus</button></span></div>`).join('') || '<p class="mut">Belum ada rekening. Rekening yang kamu isi muncul di halaman pembayaran saat metode Transfer dipilih.</p>'}</div>
      <h3>Struk dan printer</h3>
      <div class="card" style="display:block"><label>Ukuran kertas bawaan (PDF struk dan HP tanpa printer)</label><div>${[58, 80].map(w => `<span class="chip ${+s.lebar_kertas === w ? 'on' : ''}" data-w="${w}">${w} mm</span>`).join('')}</div><div id="pc" style="margin-top:8px"></div></div>`;
      printerCard($('#pc'));
      if (!canEdit) { el.querySelectorAll('input, textarea, select').forEach(x => { if (!x.closest('#pc')) x.disabled = true; }); el.querySelectorAll('button').forEach(b => { if (!b.closest('#pc')) b.style.display = 'none'; }); el.querySelectorAll('[data-w]').forEach(x => x.style.pointerEvents = 'none'); el.insertAdjacentHTML('afterbegin', '<div class="mut" style="margin-bottom:8px">Kamu hanya bisa melihat pengaturan toko.</div>'); return; }

      $('#sv').onclick = async () => {
        const nama = $('#n').value.trim(); if (!nama) return toast('Nama toko wajib diisi');
        const { data: r, error: e } = await db.from('store_settings').update({ nama_toko: nama, alamat: $('#a').value.trim() || null, telepon: $('#t').value.trim() || null, ...(migrated ? { footer_struk: $('#f').value.trim() || null } : {}), ...(migrated2 ? { deskripsi: $('#ds').value.trim() || null } : {}), updated_at: nowIso() }).eq('id', 1).select('id');
        if (e || !r.length) return toast(e ? ERRMIG(e) : 'Ditolak. Kamu tidak punya izin mengubah pengaturan toko.');
        Object.assign(s, { nama_toko: nama }); await refreshStore(); toast('Tersimpan');
      };
      $('#qs').onclick = async () => {
        const f = $('#qf').files[0]; if (!f) return toast('Pilih gambar QRIS dulu'); const b = $('#qs'); b.disabled = true;
        try {
          const blob = await resizeImg(f, 1000, 0.9), path = `toko/qris-${Date.now()}.jpg`;
          const up = await db.storage.from('product-images').upload(path, blob, { contentType: 'image/jpeg', upsert: true }); if (up.error) throw up.error;
          const url = db.storage.from('product-images').getPublicUrl(path).data.publicUrl;
          const { data: r, error: e } = await db.from('store_settings').update({ qris_url: url, updated_at: nowIso() }).eq('id', 1).select('id'); if (e) throw e; if (!r.length) throw new Error('Ditolak. Kamu tidak punya izin mengubah pengaturan toko.');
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

  // ---------- HPP V3 (bahan bertakaran + barang toko -> rakitan) ----------
  let hppSub = 'bahan';
  const rpd = n => { n = Math.round(num(n) * 100) / 100; const [a, b] = Math.abs(n).toFixed(2).replace(/\.00$/, '').split('.'); return (n < 0 ? '-' : '') + 'Rp' + a.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (b ? ',' + b : ''); };
  const fmtQty = n => (Math.round(num(n) * 100) / 100).toLocaleString('id-ID');

  async function hpp() {
    const el = $('#main');
    if (!can('hpp.lihat')) { el.innerHTML = '<p class="empty">Kamu tidak punya izin membuka HPP.</p>'; return; }
    el.innerHTML = '<p class="empty">Memuat…</p>';
    const [b, r, it, pr, ct] = await Promise.all([
      db.from('hpp_bahan').select('*').order('nama'),
      db.from('hpp_rakitan').select('*').order('nama'),
      db.from('hpp_rakitan_item').select('*'),
      db.from('v_products').select('id,nama,harga_beli,harga_jual,stok,aktif,is_rakitan,mode_stok').order('nama'),
      db.from('categories').select('id,nama').order('nama')]);
    const bad = [b, r, it, pr].find(x => x.error); if (bad) { el.innerHTML = `<div class="warn">${esc(ERRMIG(bad.error))}</div>`; return; }
    const D = { bahan: b.data, rakitan: r.data, items: it.data, produk: pr.data, kat: ct.data || [] };
    const bm = id => D.bahan.find(x => x.id == id), pm = id => D.produk.find(x => x.id == id);
    const tokoList = () => D.produk.filter(p => !p.is_rakitan && p.aktif);
    const r2 = v => Math.round(v * 100) / 100;
    // modal asli  = bahan x harga/satuan + barang toko x harga MODAL
    // patokan     = bahan x harga/satuan + barang toko x harga JUAL
    const calc = x => {
      const its = D.items.filter(i => i.rakitan_id == x.id); let tb = 0, tpb = 0, tpj = 0;
      its.forEach(i => { if (i.bahan_id) tb += num(i.jumlah) * num(bm(i.bahan_id)?.harga_per_satuan); else { const p = pm(i.product_id); tpb += num(i.jumlah) * num(p?.harga_beli); tpj += num(i.jumlah) * num(p?.harga_jual); } });
      const hs = num(x.hasil_porsi) || 1, bl = num(x.biaya_lain);
      return { its, tb, tpb, tpj, hpp: r2((tb + tpb + bl) / hs), patokan: r2((tb + tpj + bl) / hs) };
    };
    const rpcErr = e => (e && /function .* does not exist|schema cache|Could not find/i.test(e.message || '')) ? 'Database belum dimigrasi. Jalankan docs/migrasi_v3.sql di Supabase (SQL Editor).' : ERRMIG(e);

    function askNum(judul, label, awal, cb, note) {
      const m = modal(`<h3>${judul}</h3>${note ? `<p class="mut">${note}</p>` : ''}<label>${label}</label><input id="n" type="number" min="0" step="any" value="${awal}"><label>Catatan (opsional)</label><input id="c"><br><div class="row"><button class="btn ghost" id="x">Batal</button><button class="btn" id="ok">Simpan</button></div>`);
      const g = s => m.querySelector(s); g('#x').onclick = () => m.remove();
      g('#ok').onclick = async () => { const v = +g('#n').value; if (g('#n').value === '' || !(v >= 0)) return toast('Isi jumlah dengan benar'); g('#ok').disabled = true; const ok = await cb(v, g('#c').value.trim() || null); if (ok) m.remove(); else g('#ok').disabled = false; };
    }

    function draw() {
      const tabs = `<div style="margin-bottom:8px"><span class="chip ${hppSub === 'bahan' ? 'on' : ''}" data-s="bahan">Bahan takaran (${D.bahan.length})</span><span class="chip ${hppSub === 'rakitan' ? 'on' : ''}" data-s="rakitan">Rakitan / Resep (${D.rakitan.length})</span></div>`;
      el.innerHTML = (can('modal.lihat') ? '' : '<div class="warn">Harga modal barang toko tidak terlihat oleh akunmu, jadi hitungan modal resep bisa kurang akurat. Minta admin memberi izin "Lihat harga modal".</div>') + tabs + (hppSub === 'bahan'
        ? `<p class="mut">Bahan takaran = bahan yang dipakai per gram/ml/sendok (gula, kopi bubuk, es batu). Stoknya terpisah dari barang toko. Isi harga per takaran dan stok; stok berkurang otomatis saat rakitan terjual.</p><div class="row"><input id="hq" placeholder="Cari bahan">${can('hpp.tambah') ? '<button class="btn" id="ba" style="flex:0 0 auto">+ Bahan</button>' : ''}</div><div id="bl"></div>`
        : `<p class="mut">Rakitan = produk jadi yang dibuat saat dipesan (kopi panas, es teh). Komponennya bisa <b>bahan takaran</b> atau <b>barang toko</b> utuh. <b>Modal asli</b> dipakai laporan laba; <b>patokan harga</b> (barang toko dihitung harga jual) hanya untuk membantu menentukan harga jual.</p><div class="row">${can('hpp.tambah') ? '<button class="btn" id="ra">+ Rakitan baru</button>' : ''}${can('hpp.edit') && D.rakitan.some(x => x.product_id && Math.abs(num(pm(x.product_id)?.harga_beli) - calc(x).hpp) >= 0.01) ? '<button class="btn ghost" id="rall">Terapkan semua ke modal</button>' : ''}</div><div id="rl"></div>`);
      el.querySelectorAll('[data-s]').forEach(x => x.onclick = () => { hppSub = x.dataset.s; draw(); });
      if (hppSub === 'bahan') { if ($('#ba')) $('#ba').onclick = () => bahanForm(); $('#hq').oninput = listBahan; listBahan(); } else { if ($('#ra')) $('#ra').onclick = () => rakitanForm(); const ra = $('#rall'); if (ra) ra.onclick = applyAll; listRakitan(); }
    }

    // ----- Bahan takaran -----
    function listBahan() {
      const q = ($('#hq')?.value || '').toLowerCase(), rows = D.bahan.filter(x => x.nama.toLowerCase().includes(q));
      $('#bl').innerHTML = rows.map(x => {
        const pakai = new Set(D.items.filter(i => i.bahan_id == x.id).map(i => i.rakitan_id)).size, rendah = num(x.stok_minimum) > 0 && num(x.stok) <= num(x.stok_minimum), habis = num(x.stok) <= 0;
        return `<div class="card" style="display:block"><div class="kv"><b>${esc(x.nama)}</b><b class="or">${rpd(x.harga_per_satuan)} / ${esc(x.satuan)}</b></div>
          <div class="kv"><span>Stok: <b style="color:var(--${habis ? 'r' : rendah ? 'o' : 'g'})">${fmtQty(x.stok)} ${esc(x.satuan)}</b>${habis ? ' · habis' : rendah ? ' · menipis' : ''}</span></div>
          <div class="mut">${esc(x.catatan || '')}${pakai ? ` · dipakai di ${pakai} rakitan` : ''}</div>
          ${[can('stok.tambah') ? `<button class="btn sm" data-bs="${x.id}">+ Stok</button>` : '', can('stok.koreksi') ? `<button class="btn ghost sm" data-bk="${x.id}">Koreksi stok</button>` : '', can('hpp.edit') ? `<button class="btn ghost sm" data-be="${x.id}">Ubah</button>` : '', can('hpp.hapus') ? `<button class="btn ghost sm" data-bd="${x.id}">Hapus</button>` : ''].filter(Boolean).join(' ')}</div>`;
      }).join('') || '<p class="empty">Belum ada bahan.</p>';
      $('#bl').querySelectorAll('[data-be]').forEach(x => x.onclick = () => bahanForm(bm(x.dataset.be)));
      $('#bl').querySelectorAll('[data-bs]').forEach(x => x.onclick = () => { const o = bm(x.dataset.bs); askNum(`Tambah stok ${esc(o.nama)}`, `Jumlah masuk (${esc(o.satuan)})`, '', async (v, c) => { if (!(v > 0)) { toast('Jumlah harus lebih dari 0'); return false; } const { error } = await db.rpc('restock_bahan', { p_bahan_id: o.id, p_jumlah: v, p_catatan: c }); if (error) { toast(rpcErr(error)); return false; } toast('Stok bahan bertambah'); hpp(); return true; }); });
      $('#bl').querySelectorAll('[data-bk]').forEach(x => x.onclick = () => { const o = bm(x.dataset.bk); askNum(`Koreksi stok ${esc(o.nama)}`, `Stok sebenarnya sekarang (${esc(o.satuan)})`, num(o.stok), async (v, c) => { const { error } = await db.rpc('adjust_bahan', { p_bahan_id: o.id, p_stok_baru: v, p_catatan: c }); if (error) { toast(rpcErr(error)); return false; } toast('Stok bahan dikoreksi'); hpp(); return true; }, 'Dipakai kalau hasil hitung fisik berbeda dari stok di aplikasi.'); });
      $('#bl').querySelectorAll('[data-bd]').forEach(x => x.onclick = async () => {
        const o = bm(x.dataset.bd); if (!confirm(`Hapus bahan ${o.nama}?`)) return;
        const { data: d, error: e } = await db.from('hpp_bahan').delete().eq('id', o.id).select('id');
        if (e) return toast(e.code === '23503' ? `Bahan ${o.nama} masih dipakai di rakitan. Hapus dulu dari rakitannya.` : rpcErr(e)); if (!d.length) return toast('Hapus ditolak.'); hpp();
      });
    }
    function bahanForm(o) {
      const SAT = ['gram', 'kg', 'ml', 'liter', 'sendok', 'pcs', 'butir', 'lembar', 'sachet', 'bungkus', 'gelas', 'porsi'];
      const m = modal(`<h3>${o ? 'Ubah' : 'Tambah'} bahan takaran</h3><label>Nama bahan</label><input id="nm" value="${esc(o?.nama)}" placeholder="contoh: Gula pasir">
        <label>Satuan takaran</label><input id="st" list="stl" value="${esc(o?.satuan || 'gram')}"><datalist id="stl">${SAT.map(s => `<option value="${s}">`).join('')}</datalist>
        <div class="mut" style="background:var(--os);padding:10px;border-radius:12px;margin-top:8px">Hitung dari kemasan: beli <input id="kh" type="number" min="0" step="any" placeholder="harga kemasan (Rp)" value="${o?.harga_kemasan ?? ''}" style="margin:4px 0"> isi <input id="ki" type="number" min="0" step="any" placeholder="isi kemasan (dalam satuan di atas)" value="${o?.isi_kemasan ?? ''}" style="margin:4px 0"><button class="btn ghost sm" id="hh">Hitung harga per satuan</button></div>
        <label>Harga per 1 satuan (Rp)</label><input id="hg" type="number" min="0" step="any" value="${o ? num(o.harga_per_satuan) : ''}">
        ${o ? '' : '<label>Stok awal (opsional)</label><input id="sa" type="number" min="0" step="any" placeholder="0">'}
        <label>Batas stok menipis (opsional)</label><input id="sm" type="number" min="0" step="any" value="${o ? num(o.stok_minimum) : ''}" placeholder="0 = tanpa peringatan">
        <label>Catatan (opsional)</label><input id="ct" value="${esc(o?.catatan)}"><br><div class="row"><button class="btn ghost" id="x">Batal</button><button class="btn" id="ok">Simpan</button></div>`);
      const g = s => m.querySelector(s);
      g('#hh').onclick = () => { const h = +g('#kh').value, i = +g('#ki').value; if (!(h > 0) || !(i > 0)) return toast('Isi harga kemasan dan isi kemasan'); g('#hg').value = Math.round(h / i * 10000) / 10000; };
      g('#x').onclick = () => m.remove();
      g('#ok').onclick = async () => {
        const nama = g('#nm').value.trim(), satuan = g('#st').value.trim(), harga = +g('#hg').value, kh = g('#kh').value, ki = g('#ki').value, smin = +g('#sm').value || 0, sa = o ? 0 : (+g('#sa').value || 0);
        if (!nama) return toast('Nama bahan wajib diisi'); if (!satuan) return toast('Satuan wajib diisi'); if (g('#hg').value === '' || !(harga >= 0)) return toast('Harga per satuan wajib diisi'); if (sa < 0 || smin < 0) return toast('Stok tidak boleh minus');
        g('#ok').disabled = true; const row = { nama, satuan, harga_per_satuan: harga, stok_minimum: smin, harga_kemasan: kh !== '' && +kh >= 0 ? +kh : null, isi_kemasan: ki !== '' && +ki > 0 ? +ki : null, catatan: g('#ct').value.trim() || null };
        const { data: d, error: e } = o ? await db.from('hpp_bahan').update(row).eq('id', o.id).select('id') : await db.from('hpp_bahan').insert(row).select('id');
        if (e) { toast(e.code === '23505' ? `Bahan "${nama}" sudah ada.` : rpcErr(e)); g('#ok').disabled = false; return; } if (!d.length) { toast('Ditolak. Kamu tidak punya izin mengubah pengaturan toko.'); g('#ok').disabled = false; return; }
        if (!o && sa > 0) { const { error: e2 } = await db.rpc('restock_bahan', { p_bahan_id: d[0].id, p_jumlah: sa, p_catatan: 'Stok awal' }); if (e2) toast('Bahan tersimpan, tetapi stok awal gagal: ' + rpcErr(e2)); }
        m.remove(); hpp();
      };
    }

    // ----- Rakitan -----
    function listRakitan() {
      $('#rl').innerHTML = D.rakitan.map(x => {
        const k = calc(x), p = x.product_id ? pm(x.product_id) : null, beda = p && Math.abs(num(p.harga_beli) - k.hpp) >= 0.01;
        const jual = p ? num(p.harga_jual) : 0, laba = jual - k.hpp, bawahModal = p && jual < k.hpp, bawahPatokan = p && !bawahModal && jual < k.patokan;
        const nb = k.its.filter(i => i.bahan_id).length, np = k.its.length - nb;
        return `<div class="card" style="display:block"><div class="kv"><b>${esc(x.nama)}</b><span class="mut">/ porsi</span></div>
          <div class="kv"><span>Modal asli</span><b class="or">${rpd(k.hpp)}</b></div><div class="kv"><span class="mut">Patokan harga</span><span class="mut">${rpd(k.patokan)}</span></div>
          <div class="mut">${nb} bahan takaran + ${np} barang toko · biaya lain ${rpd(x.biaya_lain)} ÷ ${num(x.hasil_porsi)} porsi</div>
          ${p ? `<div class="mut">Produk Kasir: <b>${esc(p.nama)}</b> · jual ${rpd(jual)} · laba kotor <b style="color:var(--${laba >= 0 ? 'g' : 'r'})">${rpd(laba)}</b>${beda ? ` · modal di Barang ${rpd(p.harga_beli)}` : ''}</div>
            <div class="mut">Mode stok: <b>${p.mode_stok === 'dengan_stok_jadi' ? `Dengan stok produk jadi (stok ${num(p.stok)})` : 'Tanpa stok produk jadi'}</b></div>
            ${bawahModal ? '<div class="warn">Harga jual di bawah modal asli. Penjualan ini rugi.</div>' : bawahPatokan ? '<div class="warn">Harga jual di bawah patokan harga (barang toko dijual lebih murah dari harga rak).</div>' : ''}`
          : '<div class="mut">Belum jadi produk di Kasir</div>'}
          <div style="margin-top:6px">${[p ? (can('harga.ubah_jual') || can('barang.edit') ? `<button class="btn sm" data-rj="${x.id}">Ubah harga jual</button>` : '') : (can('hpp.edit') && can('barang.tambah') ? `<button class="btn sm" data-rn="${x.id}">Buat produk jualan</button>` : '') + (can('hpp.edit') ? ` <button class="btn ghost sm" data-rh="${x.id}">Hubungkan produk lama</button>` : ''),
            p && can('hpp.edit') ? `<button class="btn ghost sm" data-rm="${x.id}">Mode stok</button>` : '', beda && can('hpp.edit') ? `<button class="btn ghost sm" data-ra="${x.id}">Terapkan ke modal</button>` : '', can('hpp.edit') ? `<button class="btn ghost sm" data-re="${x.id}">Ubah resep</button>` : '', can('hpp.hapus') ? `<button class="btn ghost sm" data-rd="${x.id}">Hapus</button>` : ''].filter(Boolean).join(' ')}</div></div>`;
      }).join('') || '<p class="empty">Belum ada rakitan.</p>';
      const L = $('#rl'), rk = id => D.rakitan.find(y => y.id == id);
      L.querySelectorAll('[data-re]').forEach(x => x.onclick = () => rakitanForm(rk(x.dataset.re)));
      L.querySelectorAll('[data-ra]').forEach(x => x.onclick = () => apply(+x.dataset.ra));
      L.querySelectorAll('[data-rn]').forEach(x => x.onclick = () => buatProduk(rk(x.dataset.rn)));
      L.querySelectorAll('[data-rh]').forEach(x => x.onclick = () => hubungkan(rk(x.dataset.rh)));
      L.querySelectorAll('[data-rj]').forEach(x => x.onclick = () => ubahJual(rk(x.dataset.rj)));
      L.querySelectorAll('[data-rm]').forEach(x => x.onclick = () => ubahMode(rk(x.dataset.rm)));
      L.querySelectorAll('[data-rd]').forEach(x => x.onclick = async () => { const o = rk(x.dataset.rd); if (!confirm(`Hapus rakitan ${o.nama}? Produk di Kasir tidak ikut terhapus, tetapi kembali dijual sebagai barang biasa (stok sendiri).`)) return; const { data: d, error: e } = await db.from('hpp_rakitan').delete().eq('id', o.id).select('id'); if (e || !d.length) return toast(e ? rpcErr(e) : 'Hapus ditolak.'); hpp(); });
    }
    async function apply(id, silent) { const { data: v, error: e } = await db.rpc('terapkan_hpp', { p_rakitan_id: id }); if (e) { toast(rpcErr(e)); return false; } if (!silent) { toast(`Modal produk diperbarui: ${rpd(v)}`); hpp(); } return true; }
    async function applyAll() { const t = D.rakitan.filter(x => x.product_id && Math.abs(num(pm(x.product_id)?.harga_beli) - calc(x).hpp) >= 0.01); if (!t.length || !confirm(`Terapkan modal asli ke ${t.length} produk?`)) return; let n = 0; for (const x of t) if (await apply(x.id, true)) n++; toast(`${n} produk diperbarui`); hpp(); }

    function ubahJual(x) {
      const p = pm(x.product_id), k = calc(x);
      askNum(`Harga jual ${esc(p.nama)}`, 'Harga jual (Rp)', Math.round(num(p.harga_jual)), async v => {
        if (v < k.hpp && !confirm(`Harga jual ${rpd(v)} di bawah modal ${rpd(k.hpp)}. Tetap simpan?`)) return false;
        const { data: d, error } = await db.from('products').update({ harga_jual: v }).eq('id', p.id).select('id'); if (error || !d.length) { toast(error ? rpcErr(error) : 'Ditolak. Kamu tidak punya izin mengubah pengaturan toko.'); return false; } toast('Harga jual diperbarui (sama dengan di menu Barang)'); hpp(); return true;
      }, `Modal asli ${rpd(k.hpp)} · patokan ${rpd(k.patokan)}. Mengubah harga jual tidak mengubah modal.`);
    }
    function ubahMode(x) {
      const p = pm(x.product_id), cur = p.mode_stok === 'dengan_stok_jadi' ? 'dengan_stok_jadi' : 'tanpa_stok_jadi';
      const m = modal(`<h3>Mode stok: ${esc(x.nama)}</h3>
        <label style="display:block;margin:8px 0"><input type="radio" name="ms" value="tanpa_stok_jadi" ${cur === 'tanpa_stok_jadi' ? 'checked' : ''}> <b>Tanpa stok produk jadi</b><br><span class="mut">Bahan &amp; barang komponen dipotong saat produk dijual. Stok produk tidak dihitung.</span></label>
        <label style="display:block;margin:8px 0"><input type="radio" name="ms" value="dengan_stok_jadi" ${cur === 'dengan_stok_jadi' ? 'checked' : ''}> <b>Dengan stok produk jadi</b><br><span class="mut">Dibuat dulu lewat menu Produksi (bahan terpotong saat produksi), lalu dijual dari stok jadi.</span></label>
        ${cur === 'dengan_stok_jadi' && num(p.stok) !== 0 ? `<div class="warn">Stok produk jadi masih ${num(p.stok)}. Mode hanya bisa diganti ke "tanpa stok" setelah stok 0.</div>` : ''}
        <br><div class="row"><button class="btn ghost" id="x">Batal</button><button class="btn" id="ok">Simpan</button></div>`);
      m.querySelector('#x').onclick = () => m.remove();
      m.querySelector('#ok').onclick = async () => {
        const v = m.querySelector('input[name=ms]:checked').value; if (v === cur) return m.remove();
        const { error } = await db.rpc('atur_mode_rakitan', { p_rakitan_id: x.id, p_mode: v }); if (error) return toast(rpcErr(error));
        m.remove(); toast('Mode stok diperbarui'); hpp();
      };
    }
    function buatProduk(x) {
      const k = calc(x), m = modal(`<h3>Buat produk jualan</h3><b>${esc(x.nama)}</b><p class="mut">Produk baru muncul di menu Barang dan Kasir. Modal asli ${rpd(k.hpp)} · patokan harga ${rpd(k.patokan)}.</p>
        <label>Harga jual (Rp)</label><input id="hj" type="number" min="0" step="any" value="${Math.ceil(k.patokan / 500) * 500}">
        <label>Kategori (opsional)</label><select id="kt"><option value="">Tanpa kategori</option>${D.kat.map(c => `<option value="${c.id}">${esc(c.nama)}</option>`).join('')}</select>
        <label>SKU (opsional)</label><input id="sk"><br><div class="row"><button class="btn ghost" id="x">Batal</button><button class="btn" id="ok">Buat produk</button></div>`);
      const g = s => m.querySelector(s); g('#x').onclick = () => m.remove();
      g('#ok').onclick = async () => {
        const hj = +g('#hj').value; if (g('#hj').value === '' || !(hj >= 0)) return toast('Isi harga jual');
        if (hj < k.hpp && !confirm(`Harga jual ${rpd(hj)} di bawah modal ${rpd(k.hpp)}. Tetap lanjut?`)) return;
        g('#ok').disabled = true; const { error } = await db.rpc('buat_produk_dari_rakitan', { p_rakitan_id: x.id, p_harga_jual: hj, p_category_id: g('#kt').value ? +g('#kt').value : null, p_sku: g('#sk').value.trim() || null });
        if (error) { toast(error.code === '23505' ? 'SKU sudah dipakai barang lain.' : rpcErr(error)); g('#ok').disabled = false; return; } m.remove(); toast('Produk dibuat dan siap dijual di Kasir'); hpp();
      };
    }
    function hubungkan(x) {
      const dipakai = new Set([...D.rakitan.map(r => r.product_id), ...D.items.map(i => i.product_id)].filter(Boolean)), pilih = D.produk.filter(p => p.aktif && !p.is_rakitan && !dipakai.has(p.id));
      if (!pilih.length) return toast('Tidak ada produk yang bisa dihubungkan.');
      const m = modal(`<h3>Hubungkan produk lama</h3><b>${esc(x.nama)}</b><p class="mut">Stok produk ini tidak dipakai lagi; yang berkurang saat terjual adalah stok komponen resep. Modal produk diganti modal asli resep.</p>
        <label>Produk di menu Barang</label><select id="pp">${pilih.map(p => `<option value="${p.id}">${esc(p.nama)} (jual ${rp(p.harga_jual)})</option>`).join('')}</select><br><div class="row"><button class="btn ghost" id="x">Batal</button><button class="btn" id="ok">Hubungkan</button></div>`);
      const g = s => m.querySelector(s); g('#x').onclick = () => m.remove();
      g('#ok').onclick = async () => { g('#ok').disabled = true; const { error } = await db.rpc('hubungkan_rakitan_produk', { p_rakitan_id: x.id, p_product_id: +g('#pp').value }); if (error) { toast(rpcErr(error)); g('#ok').disabled = false; return; } m.remove(); toast('Produk terhubung ke resep'); hpp(); };
    }

    function rakitanForm(o) {
      if (!D.bahan.length && !tokoList().length) return toast('Tambah bahan takaran dulu di tab Bahan, atau pastikan ada barang toko.');
      const firstOf = k => k === 'b' ? (D.bahan[0]?.id ?? '') : (tokoList()[0]?.id ?? '');
      let rows = o ? calc(o).its.map(i => i.bahan_id ? { k: 'b', id: i.bahan_id, j: num(i.jumlah) } : { k: 'p', id: i.product_id, j: num(i.jumlah) }) : [{ k: D.bahan.length ? 'b' : 'p', id: firstOf(D.bahan.length ? 'b' : 'p'), j: '' }];
      const p0 = o?.product_id ? pm(o.product_id) : null;
      const m = modal(`<h3>${o ? 'Ubah' : 'Tambah'} resep rakitan</h3><label>Nama rakitan</label><input id="nm" value="${esc(o?.nama)}" placeholder="contoh: Es Milo">
        <div class="row"><div><label>Hasil jadi (porsi)</label><input id="hs" type="number" min="0.01" step="any" value="${o ? num(o.hasil_porsi) : 1}"></div><div><label>Biaya lain (Rp, boleh 0)</label><input id="bl" type="number" min="0" step="any" value="${o ? num(o.biaya_lain) : 0}"></div></div>
        <div class="mut">Biaya lain = biaya tambahan yang <b>belum</b> ada di daftar komponen (mis. gas, tenaga). Jangan isi lagi biaya yang sudah dicatat sebagai bahan atau barang.</div>
        <label>Komponen</label><div id="rw"></div><button class="btn ghost sm" id="ab">+ Tambah komponen</button>
        <div id="sm" class="mut" style="background:var(--os);padding:10px;border-radius:12px;margin:10px 0"></div><label>Catatan (opsional)</label><input id="ct" value="${esc(o?.catatan)}"><br><div class="row"><button class="btn ghost" id="x">Batal</button><button class="btn" id="ok">Simpan</button></div>`);
      const g = s => m.querySelector(s);
      const lines = () => rows.filter(x => num(x.j) > 0 && x.id !== '').map(x => { if (x.k === 'b') { const b = bm(x.id); return { nm: b?.nama || '?', j: num(x.j), un: b?.satuan || '', beli: num(b?.harga_per_satuan), jual: num(b?.harga_per_satuan), toko: false }; } const p = pm(x.id); return { nm: p?.nama || '?', j: num(x.j), un: 'pcs', beli: num(p?.harga_beli), jual: num(p?.harga_jual), toko: true }; });
      const sum = () => {
        const ls = lines(), hs = +g('#hs').value || 1, bl = +g('#bl').value || 0, tm = ls.reduce((a, l) => a + l.j * l.beli, 0), tp = ls.reduce((a, l) => a + l.j * l.jual, 0), modalAsli = (tm + bl) / hs, patokan = (tp + bl) / hs;
        g('#sm').innerHTML = (ls.map(l => `${esc(l.nm)}: ${fmtQty(l.j)} ${esc(l.un)} × ${rpd(l.beli)} = <b>${rpd(l.j * l.beli)}</b>${l.toko && l.jual !== l.beli ? ` <span class="mut">(harga rak ${rpd(l.jual)})</span>` : ''}`).join('<br>') || 'Belum ada komponen.')
          + `<br>Biaya lain: <b>${rpd(bl)}</b> · dibagi ${hs} porsi<hr style="border:0;border-top:1px solid var(--bd,#ddd)">Modal asli / porsi: <b class="or" style="font-size:18px">${rpd(modalAsli)}</b><br>Patokan harga / porsi: <b>${rpd(patokan)}</b> <span class="mut">(barang toko dihitung harga jual)</span>`
          + (p0 ? `<br>Harga jual ${rpd(p0.harga_jual)} · laba kotor <b style="color:var(--${p0.harga_jual - modalAsli >= 0 ? 'g' : 'r'})">${rpd(p0.harga_jual - modalAsli)}</b>${p0.harga_jual < modalAsli ? '<br><b style="color:var(--r)">Harga jual di bawah modal asli!</b>' : p0.harga_jual < patokan ? '<br><b style="color:var(--o)">Harga jual di bawah patokan harga.</b>' : ''}` : '');
      };
      const opt = x => x.k === 'b' ? D.bahan.map(b => `<option value="${b.id}" ${b.id == x.id ? 'selected' : ''}>${esc(b.nama)} (${rpd(b.harga_per_satuan)}/${esc(b.satuan)})</option>`).join('') : tokoList().concat(D.produk.filter(p => p.id == x.id && !tokoList().some(t => t.id === p.id))).map(p => `<option value="${p.id}" ${p.id == x.id ? 'selected' : ''}>${esc(p.nama)} (modal ${rp(p.harga_beli)} · jual ${rp(p.harga_jual)})</option>`).join('');
      const drawRows = () => {
        g('#rw').innerHTML = rows.map((x, i) => `<div class="row" style="align-items:center"><select data-k="${i}" style="flex:0 0 104px"><option value="b" ${x.k === 'b' ? 'selected' : ''}>Bahan takaran</option><option value="p" ${x.k === 'p' ? 'selected' : ''}>Barang toko</option></select><select data-i="${i}">${opt(x)}</select><input data-j="${i}" type="number" min="0" step="any" placeholder="jumlah" value="${x.j}" style="flex:0 0 80px"><button class="btn ghost sq" data-d="${i}" aria-label="Hapus komponen">✕</button></div>`).join('');
        g('#rw').querySelectorAll('[data-k]').forEach(s => s.onchange = () => { const r = rows[+s.dataset.k]; r.k = s.value; r.id = firstOf(r.k); drawRows(); });
        g('#rw').querySelectorAll('[data-i]').forEach(s => s.onchange = () => { rows[+s.dataset.i].id = +s.value; sum(); });
        g('#rw').querySelectorAll('[data-j]').forEach(s => s.oninput = () => { rows[+s.dataset.j].j = s.value; sum(); });
        g('#rw').querySelectorAll('[data-d]').forEach(s => s.onclick = () => { rows.splice(+s.dataset.d, 1); drawRows(); }); sum();
      };
      g('#ab').onclick = () => { const k = D.bahan.length ? 'b' : 'p'; rows.push({ k, id: firstOf(k), j: '' }); drawRows(); };
      ['#hs', '#bl'].forEach(s => { g(s).oninput = sum; }); drawRows();
      g('#x').onclick = () => m.remove();
      g('#ok').onclick = async () => {
        const nama = g('#nm').value.trim(), hs = +g('#hs').value, bl = +g('#bl').value || 0, valid = rows.filter(x => num(x.j) > 0 && x.id !== '');
        if (!nama) return toast('Nama rakitan wajib diisi'); if (!(hs > 0)) return toast('Hasil jadi harus lebih dari 0'); if (!valid.length) return toast('Isi minimal 1 komponen dengan jumlah > 0'); if (bl < 0) return toast('Biaya lain tidak boleh minus');
        if (valid.some(x => x.k === 'p' && num(x.j) < 0.0001)) return toast('Jumlah barang toko minimal 0,0001 (presisi 4 desimal)');
        const key = x => x.k + ':' + x.id; if (new Set(valid.map(key)).size !== valid.length) return toast('Ada komponen yang dipilih dua kali. Gabungkan jumlahnya.');
        g('#ok').disabled = true;
        const items = valid.map(x => x.k === 'b' ? { bahan_id: +x.id, jumlah: num(x.j) } : { product_id: +x.id, jumlah: num(x.j) });
        const { data: id, error } = await db.rpc('simpan_rakitan', { p_id: o?.id ?? null, p_nama: nama, p_hasil_porsi: hs, p_biaya_lain: bl, p_catatan: g('#ct').value.trim() || null, p_items: items });
        if (error) { toast(error.code === '23514' ? 'Nilai tidak valid (jumlah/hasil harus > 0).' : rpcErr(error)); g('#ok').disabled = false; return; }
        if (o?.product_id) await db.rpc('terapkan_hpp', { p_rakitan_id: id });   // jaga modal di Barang tetap sama
        m.remove(); hpp();
      };
    }
    draw();
  }

  // ---------- LABEL BARCODE ----------
  function labelModal(p, reload) {
    const has = !!p.barcode;
    const m = modal(`<h3>Label barcode</h3><b>${esc(p.nama)}</b><div class="mut">${rp(p.harga_jual)}</div>
      ${has ? `<div style="text-align:center;margin:10px 0"><canvas id="cv" style="max-width:100%"></canvas></div><label>Jumlah label</label><input id="qt" type="number" min="1" max="200" value="${p.stok > 0 ? Math.min(p.stok, 24) : 1}">
        <div class="row"><button class="btn" id="pdf">Unduh PDF label (kertas A4)</button></div><p class="mut">Printer Bluetooth hanya untuk struk. Cetak label dari PDF yang diunduh.</p>`
        : '<p class="mut">Barang ini belum punya barcode. Isi atau scan barcode di Ubah Barang dulu, lalu label bisa dibuat.</p>'}
      <br><button class="btn ghost full" id="x">Tutup</button>`);
    const g = s => m.querySelector(s); g('#x').onclick = () => m.remove();
    if (!has) return;
    try { KB.draw(g('#cv'), p.barcode, { height: 70 }); } catch (e) { g('#cv').replaceWith(Object.assign(document.createElement('p'), { className: 'mut', textContent: 'Barcode tidak bisa digambar: ' + e.message })); }
    g('#pdf').onclick = async () => { const n = Math.max(1, Math.min(200, parseInt(g('#qt').value) || 1)); try { await download(`label-${(p.sku || p.id)}.pdf`, KB.labelPdf([{ p, qty: n }], rp)); } catch (e) { toast('Gagal membuat PDF: ' + e.message); } };
  }

  // =====================================================================
  // PRODUKSI (rakitan dengan stok produk jadi) - tanpa angka modal kecuali izin modal.lihat
  // =====================================================================
  async function produksi() {
    const el = $('#main');
    if (!can('produksi.lihat')) { el.innerHTML = '<p class="empty">Kamu tidak punya izin membuka Produksi.</p>'; return; }
    el.innerHTML = '<p class="empty">Memuat…</p>';
    const [rs, rn] = await Promise.all([db.from('v_produksi_resep').select('*').order('nama'),
      db.from('v_production_runs').select('*').order('created_at', { ascending: false }).limit(30)]);
    const bad = [rs, rn].find(x => x.error); if (bad) { el.innerHTML = `<div class="warn">${esc(ERRMIG(bad.error))}</div>`; return; }
    const fmt = n => (Math.round(num(n) * 10000) / 10000).toLocaleString('id-ID');
    el.innerHTML = `<b>Produksi</b><p class="mut">Catat pembuatan produk jadi. Bahan dan barang komponen otomatis berkurang, stok produk jadi bertambah.</p>
      <div id="pl">${rs.data.map(r => `<div class="card" style="display:block"><div class="kv"><b>${esc(r.nama)}</b><span class="mut">Stok jadi ${fmt(r.stok_jadi)} ${esc(r.satuan)}</span></div>
        <div class="mut">Resep per ${fmt(r.hasil_porsi)} porsi: ${(r.komponen || []).map(k => `${esc(k.nama)} ${fmt(k.jumlah)} ${esc(k.satuan)}`).join(', ')}</div>
        ${can('produksi.catat') ? `<div style="margin-top:6px"><button class="btn sm" data-pr="${r.rakitan_id}">Catat produksi</button></div>` : ''}</div>`).join('')
        || '<p class="empty">Belum ada resep bermode "Dengan stok produk jadi". Atur dari menu HPP › Mode stok.</p>'}</div>
      <b>Riwayat produksi</b><div id="ph">${rn.data.map(r => `<div class="card" style="display:block"><div class="kv"><b>${esc(r.nama_produk)} · ${fmt(r.jumlah)} porsi</b><span class="mut">${r.status === 'batal' ? 'Dibatalkan' : 'Selesai'}</span></div>
        <div class="mut">${new Date(r.created_at).toLocaleString('id-ID')} · ${esc(r.user_nama || '-')}${r.hpp_satuan != null ? ` · HPP ${rp(r.hpp_satuan)}/porsi · total modal ${rp(r.total_modal)}` : ''}${r.catatan ? ` · ${esc(r.catatan)}` : ''}${r.status === 'batal' ? ` · Alasan batal: ${esc(r.batal_alasan || '-')}` : ''}</div>
        ${r.status === 'selesai' && can('produksi.batal') ? `<div style="margin-top:6px"><button class="btn ghost sm" data-pb="${r.id}">Batalkan</button></div>` : ''}</div>`).join('') || '<p class="empty">Belum ada produksi.</p>'}</div>`;
    el.querySelectorAll('[data-pr]').forEach(b => b.onclick = () => {
      const r = rs.data.find(x => x.rakitan_id == b.dataset.pr);
      const m = modal(`<h3>Catat produksi</h3><b>${esc(r.nama)}</b><label>Jumlah porsi yang dibuat</label><input id="jm" type="number" min="0" step="any" inputmode="decimal">
        <label>Catatan (opsional)</label><input id="ct"><br><div class="row"><button class="btn ghost" id="x">Batal</button><button class="btn" id="ok">Simpan produksi</button></div>`);
      m.querySelector('#x').onclick = () => m.remove();
      m.querySelector('#ok').onclick = async () => {
        const j = parseFloat(String(m.querySelector('#jm').value).replace(',', '.')); if (!(j > 0)) return toast('Jumlah produksi harus lebih dari 0');
        m.querySelector('#ok').disabled = true;
        const { error } = await db.rpc('catat_produksi', { p_rakitan_id: r.rakitan_id, p_jumlah: j, p_catatan: m.querySelector('#ct').value.trim() || null });
        if (error) { m.querySelector('#ok').disabled = false; return toast(ERRMIG(error)); }
        m.remove(); toast('Produksi dicatat'); produksi();
      };
    });
    el.querySelectorAll('[data-pb]').forEach(b => b.onclick = () => {
      const m = modal(`<h3>Batalkan produksi</h3><p class="mut">Stok produk jadi dikurangi dan semua bahan/barang komponen dikembalikan. Ditolak jika produk sudah terjual atau stoknya sudah berubah.</p>
        <label>Alasan (wajib)</label><input id="al"><br><div class="row"><button class="btn ghost" id="x">Kembali</button><button class="btn" id="ok">Batalkan produksi</button></div>`);
      m.querySelector('#x').onclick = () => m.remove();
      m.querySelector('#ok').onclick = async () => {
        const al = m.querySelector('#al').value.trim(); if (al.length < 3) return toast('Alasan pembatalan wajib diisi');
        const { error } = await db.rpc('batalkan_produksi', { p_id: +b.dataset.pb, p_alasan: al });
        if (error) return toast(ERRMIG(error)); m.remove(); toast('Produksi dibatalkan'); produksi();
      };
    });
  }

  return { pengaturan, hpp, produksi, printerCard, printerPicker, printReceiptUI, labelModal };
}
