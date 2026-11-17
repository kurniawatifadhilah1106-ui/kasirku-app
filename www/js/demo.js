// MODE DEMO: tiruan Supabase di dalam browser (data contoh, hilang saat halaman di-refresh)
(function () {
  const J = 'Asia/Jakarta', QS = new URLSearchParams(location.search), role = ['kasir', 'gudang', 'custom'].includes(QS.get('role')) ? QS.get('role') : 'admin';
  const ALL_P = ['barang.lihat','barang.tambah','barang.edit','barang.hapus','stok.lihat','stok.tambah','stok.koreksi','hpp.lihat','hpp.tambah','hpp.edit','hpp.hapus','produksi.lihat','produksi.catat','produksi.batal','transaksi.lihat','transaksi.buat','transaksi.semua','transaksi.batal','laporan.lihat','laporan.unduh','toko.lihat','toko.edit','akun.lihat','akun.tambah','akun.edit','akun.hapus','harga.ubah_jual','modal.lihat','struk.cetak_ulang','audit.lihat'];
  const TPL = { admin: ALL_P, kasir: ['barang.lihat', 'stok.lihat', 'transaksi.lihat', 'transaksi.buat', 'struk.cetak_ulang'], gudang: ['barang.lihat', 'stok.lihat', 'stok.tambah', 'stok.koreksi', 'produksi.lihat', 'produksi.catat'], custom: [] };
  const myPerms = QS.get('perms') != null ? QS.get('perms').split(',').filter(Boolean) : TPL[role];
  const has = k => role === 'admin' || myPerms.includes(k), need = (k, m) => { if (!has(k)) throw new Error(m || 'Tidak punya izin untuk tindakan ini'); };
  const dkey = t => new Date(t).toLocaleDateString('en-CA', { timeZone: J });
  const nowI = () => new Date().toISOString();
  let out = false, seq = 1000, s0 = 7; const nid = () => ++seq, rnd = () => (s0 = (s0 * 9301 + 49297) % 233280) / 233280, files = {};
  const nextId = a => Math.max(0, ...a.map(x => x.id)) + 1, kode = id => 'TRK-' + String(id).padStart(5, '0');
  const r4 = x => Math.round(x * 10000) / 10000, modeOf = pid => S.hpp_rakitan.find(x => x.product_id === pid)?.mode_stok || 'tanpa_stok_jadi', trk = p => !p.is_rakitan || modeOf(p.id) === 'dengan_stok_jadi';   // trk = stok dihitung
  const S = { categories: ['Sembako', 'Minuman', 'Makanan Ringan', 'Kebersihan'].map((nama, i) => ({ id: i + 1, nama })), products: [], shifts: [{ id: 1, nama_shift: 'Pagi', user_id: 'demo', kas_awal: 100000, waktu_tutup: nowI() }], transactions: [], transaction_items: [], stock_movements: [],
    hpp_bahan: [], hpp_rakitan: [], hpp_rakitan_item: [], bahan_movements: [], production_runs: [],
    store_settings: [{ id: 1, nama_toko: 'Toko Berkah (Demo)', alamat: 'Jl. Contoh No. 1', telepon: '0812-0000-0000', qris_url: null, rekening: [], lebar_kertas: 58, footer_struk: null, deskripsi: null }],
    profiles: [{ id: 'demo', nama: role === 'admin' ? 'Admin Demo' : 'Kasir Demo', email: 'admin@toko.com', role, aktif: true, perms: role === 'admin' ? [] : myPerms }, { id: 'u2', nama: 'Kasir Budi', email: 'budi@toko.com', role: 'kasir', aktif: true, perms: TPL.kasir }, { id: 'u3', nama: 'Siti Baru', email: 'siti@toko.com', role: 'kasir', aktif: false, perms: [] }, { id: 'u4', nama: 'Admin Dua', email: 'admin2@toko.com', role: 'admin', aktif: true, perms: [] }], audit_log: [], auth: { demo: { ok: true, riwayat: true }, u2: { ok: true, riwayat: true }, u3: { ok: false, riwayat: false }, u4: { ok: true, riwayat: true } } };
  [['Beras Premium 5kg', 'BRS-001', '8991001000011', 1, 'Pack', 58000, 64000, 24, 5], ['Minyak Goreng 1L', 'MYK-001', '8991001000028', 1, 'Botol', 15500, 17500, 40, 10], ['Gula Pasir 1kg', 'GLA-001', '8991001000035', 1, 'Pack', 14000, 16000, 3, 8], ['Telur Ayam 1kg', 'TLR-001', '', 1, 'Kg', 26000, 29000, 0, 5],
   ['Teh Botol 450ml', 'TEH-001', '8991001000042', 2, 'Botol', 3500, 5000, 60, 12], ['Air Mineral 600ml', 'AIR-001', '8991001000059', 2, 'Botol', 2000, 3500, 100, 20], ['Kopi Sachet', 'KOP-001', '8991001000066', 2, 'Bungkus', 1200, 2000, 150, 30], ['Keripik Singkong', 'KRP-001', '8991001000073', 3, 'Bungkus', 6500, 9000, 18, 6],
   ['Biskuit Cokelat', 'BSK-001', '8991001000080', 3, 'Pack', 7000, 10000, 5, 6], ['Mie Instan Goreng', 'MIE-001', '8991001000097', 1, 'Bungkus', 2800, 3500, 200, 40], ['Sabun Cuci Piring', 'SBN-001', '8991001000103', 4, 'Botol', 9000, 12500, 14, 5], ['Deterjen 800g', 'DTR-001', '8991001000110', 4, 'Pack', 17000, 21000, 9, 5]]
    .forEach((r, i) => S.products.push({ id: i + 1, nama: r[0], sku: r[1], barcode: r[2] || null, category_id: r[3], satuan: r[4], gambar_url: null, harga_beli: r[5], harga_jual: r[6], stok: r[7], stok_minimum: r[8], aktif: true }));
  for (let d = 9; d >= 0; d--) for (let n = 4 + Math.floor(rnd() * 3); n > 0; n--) {
    const id = nextId(S.transactions), at = new Date(Math.min(new Date(Date.now() - d * 864e5).setHours(8 + Math.floor(rnd() * 11), Math.floor(rnd() * 60)), Date.now() - 36e5)).toISOString(); let tot = 0; // data contoh tidak boleh bertanggal di masa depan (bisa mengalahkan transaksi baru di urutan Riwayat)
    for (let k = 1 + Math.floor(rnd() * 3); k > 0; k--) { const p = S.products[Math.floor(rnd() * S.products.length)], q = 1 + Math.floor(rnd() * 4);
      S.transaction_items.push({ id: nid(), transaction_id: id, product_id: p.id, nama_produk: p.nama, jumlah: q, harga_satuan: p.harga_jual, harga_beli: p.harga_beli, subtotal: p.harga_jual * q }); tot += p.harga_jual * q; }
    S.transactions.push({ id, created_at: at, metode_bayar: ['tunai', 'tunai', 'qris', 'transfer'][Math.floor(rnd() * 4)], total: tot, bayar: tot, kembalian: 0, user_id: 'demo', shift_id: 1, status: 'selesai' });
  }
  S.stock_movements.push({ id: nid(), product_id: 1, tipe: 'masuk', jumlah: 30, stok_sebelum: 0, stok_sesudah: 30, catatan: 'Barang masuk', perlu_dicek: false, created_at: nowI() },
    { id: nid(), product_id: 3, tipe: 'keluar', jumlah: 5, stok_sebelum: 3, stok_sesudah: 0, catatan: 'Penjualan offline TRK-00003: stok sistem kurang 2 unit, mohon dicek', perlu_dicek: true, created_at: nowI() });

  const T = n => {
    if (n === 'v_products') return S.products.map(p => ({ ...p, is_rakitan: !!p.is_rakitan, kategori: S.categories.find(c => c.id === p.category_id)?.nama ?? null, harga_beli: has('modal.lihat') ? p.harga_beli : null, margin: has('modal.lihat') ? p.harga_jual - p.harga_beli : null, margin_persen: has('modal.lihat') ? (p.harga_jual ? Math.round((p.harga_jual - p.harga_beli) / p.harga_jual * 1000) / 10 : 0) : null, mode_stok: p.is_rakitan ? modeOf(p.id) : null, status_stok: !trk(p) ? 'rakitan' : p.stok == 0 ? 'habis' : p.stok <= p.stok_minimum ? 'menipis' : 'aman' }));
    if (n === 'v_transactions') return S.transactions.filter(t => has('transaksi.semua') || t.user_id === 'demo').map(t => ({ ...t, status: t.status || 'selesai', batal_alasan: t.batal_alasan || null, kode: kode(t.id), jumlah_barang: S.transaction_items.filter(i => i.transaction_id === t.id).reduce((a, i) => a + i.jumlah, 0) }));
    if (n === 'v_stock_summary') { const a = S.products.filter(p => p.aktif && trk(p)); return [{ stok_aman: a.filter(p => p.stok > p.stok_minimum).length, hampir_habis: a.filter(p => p.stok > 0 && p.stok <= p.stok_minimum).length, stok_habis: a.filter(p => p.stok == 0).length }]; }
    if (n === 'low_stock_products') return S.products.filter(p => p.aktif && trk(p) && p.stok <= p.stok_minimum).sort((a, b) => a.stok - b.stok);
    if (n === 'v_stock_alerts') return S.stock_movements.filter(m => m.perlu_dicek).map(m => ({ ...m, nama_produk: S.products.find(p => p.id === m.product_id).nama }));
    if (n === 'profiles') return has('akun.lihat') ? S.profiles : S.profiles.filter(x => x.id === 'demo');
    if (n === 'v_audit_log') return has('audit.lihat') ? S.audit_log.map(a => (['ubah_modal', 'ubah_hpp_bahan', 'catat_produksi', 'batalkan_produksi'].includes(a.aksi) && !has('modal.lihat'))
      ? { ...a, detail: Object.fromEntries(Object.entries(a.detail || {}).filter(([k]) => !['dari', 'ke', 'hpp', 'hpp_satuan', 'total_modal', 'modal'].includes(k))) } : a) : [];
    if (n === 'v_production_runs') return has('produksi.lihat') ? S.production_runs.map(r => ({ ...r, hpp_satuan: has('modal.lihat') ? r.hpp_satuan : null, total_modal: has('modal.lihat') ? r.total_modal : null, user_nama: S.profiles.find(x => x.id === r.user_id)?.nama || null })) : [];
    if (n === 'v_produksi_resep') return has('produksi.lihat') ? S.hpp_rakitan.filter(r => r.mode_stok === 'dengan_stok_jadi' && r.product_id).map(r => { const p = S.products.find(x => x.id === r.product_id);
      return { rakitan_id: r.id, nama: r.nama, product_id: p.id, hasil_porsi: r.hasil_porsi, stok_jadi: p.stok, satuan: p.satuan,
        komponen: S.hpp_rakitan_item.filter(i => i.rakitan_id === r.id).map(i => { const b = i.bahan_id ? S.hpp_bahan.find(x => x.id === i.bahan_id) : S.products.find(x => x.id === i.product_id); return { nama: b.nama, satuan: b.satuan, jumlah: i.jumlah, stok: b.stok }; }) }; }) : [];
    return S[n];
  };
  const aud = (aksi, entitas, id, detail) => S.audit_log.unshift({ id: nid(), created_at: nowI(), user_id: 'demo', user_nama: S.profiles[0].nama, aksi, entitas, entitas_id: String(id), detail });
  const READ = { hpp_bahan: 'hpp.lihat', hpp_rakitan: 'hpp.lihat', hpp_rakitan_item: 'hpp.lihat', bahan_movements: 'hpp.lihat', audit_log: 'audit.lihat', stock_movements: 'stok.lihat' };
  const QB = table => {
    const q = { f: [], o: null, l: null, op: 'select', pl: null, one: false }, b = {
      select: () => b, eq: (c, v) => (q.f.push(r => r[c] == v), b), in: (c, v) => (q.f.push(r => v.map(String).includes(String(r[c]))), b), upsert: (p, o) => (q.op = 'upsert', q.pl = p, q.oc = o && o.onConflict, b), is: (c, v) => (q.f.push(r => (r[c] ?? null) === v), b),
      or: s => { const ps = s.split(',').map(x => { const [m, , ...rest] = x.split('.'), v = rest.join('.').replace(/%/g, '').toLowerCase(); return r => String(r[m] ?? '').toLowerCase().includes(v); }); q.f.push(r => ps.some(f => f(r))); return b; },
      order: (c, o) => (q.o = [c, !(o && o.ascending === false)], b), limit: n => (q.l = n, b), maybeSingle: () => (q.one = true, b),
      insert: p => (q.op = 'insert', q.pl = p, b), update: p => (q.op = 'update', q.pl = p, b), delete: () => (q.op = 'delete', b),
      then: (ok, no) => Promise.resolve(run()).then(ok, no) };
    const run = () => {
      const err = (code, message) => ({ data: null, error: { code, message } }), dup = c => err('23505', `duplicate ${c}`);
      // aturan tabel (meniru constraint Postgres di migrasi)
      const chk = (r, old) => {
        if (table === 'categories' && S.categories.some(c => c.nama === r.nama && c !== old)) return dup('nama');
        if (table === 'products') { if (r.sku && S.products.some(p => p.sku === r.sku && p !== old)) return dup('sku'); if (r.barcode && S.products.some(p => p.barcode === r.barcode && p !== old)) return dup('barcode'); }
        if (table === 'hpp_bahan' && S.hpp_bahan.some(x => x.nama.toLowerCase() === String(r.nama).toLowerCase() && x !== old)) return dup('nama');
        if (table === 'hpp_rakitan') { if (r.product_id && S.hpp_rakitan.some(x => x.product_id === r.product_id && x !== old)) return dup('product_id'); if (!(r.hasil_porsi > 0)) return err('23514', 'check hasil_porsi'); }
        if (table === 'store_settings' && 'lebar_kertas' in r && ![58, 80].includes(r.lebar_kertas)) return err('23514', 'check lebar_kertas');
        return null; };
      const P = q.pl || {};
      {
        const deny = m => err('42501', m); let g = null;
        if (q.op === 'insert') g = ({ products: !has('barang.tambah') && 'Tidak punya izin menambah barang', categories: !(has('barang.tambah') || has('barang.edit')) && 'Tidak punya izin', hpp_bahan: !has('hpp.tambah') && 'Tidak punya izin menambah bahan' })[table] || null;
        if (q.op === 'insert' && table === 'products' && [].concat(P).some(x => x.harga_beli && !has('modal.lihat'))) g = 'Tidak punya izin mengisi harga modal';
        if (q.op === 'update') {
          if (table === 'products' && role !== 'admin') {
            if ('stok' in P || 'is_rakitan' in P) g = 'Stok hanya bisa diubah lewat Tambah Stok / Sesuaikan Stok';
            else if ('harga_jual' in P && !(has('harga.ubah_jual') || has('barang.edit'))) g = 'Tidak punya izin mengubah harga jual';
            else if ('harga_beli' in P && !(has('modal.lihat') && (has('barang.edit') || has('hpp.edit')))) g = 'Tidak punya izin mengubah harga modal';
            else if ('aktif' in P && (P.aktif ? !has('barang.edit') : !has('barang.hapus'))) g = 'Tidak punya izin mengubah status barang';
            else if (Object.keys(P).some(k => !['harga_jual', 'harga_beli', 'aktif', 'updated_at'].includes(k)) && !has('barang.edit')) g = 'Tidak punya izin mengubah data barang';
          }
          if (table === 'categories' && !has('barang.edit')) g = 'Tidak punya izin';
          if (table === 'store_settings' && !has('toko.edit')) g = 'Tidak punya izin mengubah pengaturan toko';
          if (table === 'hpp_bahan' && !has('hpp.edit')) g = 'Tidak punya izin mengubah bahan';
          if (table === 'profiles' && role !== 'admin') g = 'Tidak punya izin';
        }
        if (q.op === 'delete') { if (table === 'categories' && !has('barang.hapus')) g = 'Tidak punya izin'; if (table === 'hpp_bahan' && !has('hpp.hapus')) g = 'Tidak punya izin'; if (table === 'hpp_rakitan' && !has('hpp.hapus')) g = 'Tidak punya izin'; if (table === 'products' && role !== 'admin') g = 'Tidak punya izin'; }
        if (g) return deny(g);
        if (['audit_log', 'production_runs'].includes(table)) return deny('permission denied for table ' + table);   // hanya lewat v_audit_log / v_production_runs (menyembunyikan modal)
        if (q.op === 'select' && READ[table] && !has(READ[table])) return { data: q.one ? null : [], error: null };
      }
      const defaults = ({ products: { stok: 0, aktif: true, stok_minimum: 5 }, hpp_bahan: { satuan: 'Pcs', catatan: null, stok: 0, stok_minimum: 0, harga_kemasan: null, isi_kemasan: null }, hpp_rakitan: { hasil_porsi: 1, biaya_lain: 0, product_id: null, mode_stok: 'tanpa_stok_jadi' } })[table] || {};
      if (q.op === 'insert' || q.op === 'upsert') {
        const out = [];
        for (const x of [].concat(q.pl)) {
          let ex = null; if (q.op === 'upsert') { const keys = String(q.oc || 'id').split(','); ex = S[table].find(r => keys.every(k => r[k] == x[k])); }
          if (ex) { Object.assign(ex, x); out.push(ex); continue; }
          const r = { ...defaults, ...x, id: nid() }, e = chk(r); if (e) return e; S[table].push(r); out.push(r); if (table === 'products') aud('tambah_produk', 'produk', r.id, { nama: r.nama, harga_jual: r.harga_jual });
        }
        return { data: out, error: null };
      }
      if (q.op === 'update' || q.op === 'delete') {
        const base = S[table].filter(r => q.f.every(f => f(r)));
        if (q.op === 'update') {
          for (const r of base) { const nr = { ...r, ...q.pl }, e = chk(nr, r); if (e) return e;
            if (table === 'profiles' && r.role === 'admin' && r.aktif !== false && (nr.role !== 'admin' || nr.aktif === false) && !S.profiles.some(x => x !== r && x.role === 'admin' && x.aktif !== false)) return err('P0001', 'Harus tersisa minimal 1 admin aktif'); }
          base.forEach(r => { const o = { ...r }; Object.assign(r, q.pl);
            if (table === 'products') { if (o.harga_jual !== r.harga_jual) aud('ubah_harga_jual', 'produk', r.id, { nama: r.nama, dari: o.harga_jual, ke: r.harga_jual }); if (o.harga_beli !== r.harga_beli) aud('ubah_modal', 'produk', r.id, { nama: r.nama, dari: o.harga_beli, ke: r.harga_beli }); if (o.aktif !== r.aktif) aud(r.aktif ? 'aktifkan_produk' : 'nonaktifkan_produk', 'produk', r.id, { nama: r.nama }); }
            if (table === 'hpp_bahan' && o.harga_per_satuan !== r.harga_per_satuan) aud('ubah_hpp_bahan', 'bahan', r.id, { nama: r.nama, dari: o.harga_per_satuan, ke: r.harga_per_satuan });
            if (table === 'store_settings') { const k = Object.keys(q.pl).filter(c => c !== 'updated_at' && JSON.stringify(o[c]) !== JSON.stringify(r[c])); if (k.length) aud('ubah_pengaturan_toko', 'toko', 1, { kolom: k }); } });
        } else {
          if (table === 'hpp_bahan' && base.some(b => S.hpp_rakitan_item.some(i => i.bahan_id === b.id))) return err('23503', 'violates foreign key constraint');
          S[table] = S[table].filter(r => !base.includes(r));
          if (table === 'categories') S.products.forEach(p => { if (base.some(c => c.id === p.category_id)) p.category_id = null; });
          if (table === 'hpp_rakitan') { S.hpp_rakitan_item = S.hpp_rakitan_item.filter(i => !base.some(r => r.id === i.rakitan_id)); base.forEach(r => { const pr = S.products.find(x => x.id === r.product_id); if (pr) pr.is_rakitan = false; }); }
        }
        return { data: base, error: null };
      }
      let r = T(table).filter(x => q.f.every(f => f(x)));
      if (q.o) r = [...r].sort((a, c) => ((a[q.o[0]] > c[q.o[0]] ? 1 : a[q.o[0]] < c[q.o[0]] ? -1 : 0) * (q.o[1] ? 1 : -1)));
      if (q.l) r = r.slice(0, q.l);
      return { data: q.one ? r[0] ?? null : r, error: null };
    };
    return b;
  };
  const adm = () => { if (role !== 'admin') throw new Error('Hanya admin yang boleh melakukan ini'); };
  const openShift = () => S.shifts.find(x => !x.waktu_tutup);
  const inRange = (a, z) => { const ids = new Set(S.transactions.filter(t => t.status !== 'batal' && dkey(t.created_at) >= a && dkey(t.created_at) <= z).map(t => t.id)); return [S.transactions.filter(t => ids.has(t.id)), S.transaction_items.filter(i => ids.has(i.transaction_id))]; };
  const catOf = pid => S.categories.find(c => c.id === S.products.find(p => p.id === pid)?.category_id)?.nama || 'Lain-lain';
  const hppCalc = (r, mode) => { const t = S.hpp_rakitan_item.filter(i => i.rakitan_id === r.id).reduce((a, i) => a + i.jumlah * (i.bahan_id ? S.hpp_bahan.find(b => b.id === i.bahan_id).harga_per_satuan : S.products.find(x => x.id === i.product_id)[mode === 'jual' ? 'harga_jual' : 'harga_beli']), 0); return Math.round((t + r.biaya_lain) / r.hasil_porsi * 100) / 100; };
  const R = {
    open_shift: p => { if (openShift()) throw new Error('Toko sudah dibuka. Tutup shift yang berjalan terlebih dahulu'); const h = parseInt(new Date().toLocaleString('en-US', { timeZone: J, hour: 'numeric', hour12: false })); const id = nextId(S.shifts);
      S.shifts.push({ id, nama_shift: h < 11 ? 'Pagi' : h < 17 ? 'Siang' : 'Malam', user_id: 'demo', kas_awal: p.p_kas_awal || 0, waktu_tutup: null }); return id; },
    close_shift: p => { const s = openShift(); if (!s) throw new Error('Tidak ada shift yang sedang buka'); const tn = S.transactions.filter(t => t.shift_id === s.id && t.metode_bayar === 'tunai' && t.status !== 'batal').reduce((a, t) => a + t.total, 0); s.waktu_tutup = nowI();
      return [{ id_shift: s.id, modal_awal: s.kas_awal, total_tunai: tn, kas_seharusnya: s.kas_awal + tn, kas_hitung: p.p_kas_akhir, selisih: p.p_kas_akhir - (s.kas_awal + tn) }]; },
    create_sale: p => { const s = openShift(); if (!s) throw new Error('Toko belum dibuka. Buka shift terlebih dahulu');
      if (p.p_client_id) { const ex = S.transactions.find(t => t.client_id === p.p_client_id); if (ex) return ex.id; }
      if (!p.p_items?.length) throw new Error('Keranjang kosong');
      // atomik: kerjakan di salinan stok, tulis ke data hanya kalau semua lolos
      const stP = {}, stB = {}, mvP = [], mvB = [], rows = []; S.products.forEach(x => stP[x.id] = x.stok); S.hpp_bahan.forEach(x => stB[x.id] = x.stok);
      const id = nextId(S.transactions), kd = kode(id); let tot = 0;
      for (const i of p.p_items) {
        const pr = S.products.find(x => x.id === i.product_id && x.aktif); if (!pr) throw new Error('Produk tidak ditemukan atau nonaktif'); if (!(i.jumlah > 0)) throw new Error('Jumlah barang harus lebih dari 0');
        tot += pr.harga_jual * i.jumlah; let modal = pr.harga_beli;
        if (pr.is_rakitan && modeOf(pr.id) === 'tanpa_stok_jadi') {
          const r = S.hpp_rakitan.find(x => x.product_id === pr.id), its = r ? S.hpp_rakitan_item.filter(x => x.rakitan_id === r.id) : []; if (!its.length) throw new Error(`Resep "${pr.nama}" belum lengkap`); modal = hppCalc(r, 'beli');
          for (const c of its) { const need = Math.round(c.jumlah * i.jumlah / r.hasil_porsi * 10000) / 10000; if (need <= 0) throw new Error(`Kebutuhan komponen resep "${pr.nama}" terlalu kecil (di bawah presisi 4 desimal). Ubah takaran resep`);
            if (c.bahan_id) { const b = S.hpp_bahan.find(x => x.id === c.bahan_id), bf = stB[b.id]; if (bf < need) throw new Error(`Stok bahan "${b.nama}" tidak cukup (sisa ${bf}, perlu ${need})`); stB[b.id] = r4(stB[b.id] - need); mvB.push({ id: nid(), bahan_id: b.id, tipe: 'keluar', jumlah: need, stok_sebelum: bf, stok_sesudah: r4(bf - need), catatan: `Resep ${pr.nama} · ${kd}`, transaction_id: id, created_at: nowI() }); }
            else { const q = S.products.find(x => x.id === c.product_id), bf = stP[q.id]; if (bf < need) throw new Error(`Stok "${q.nama}" tidak cukup untuk resep "${pr.nama}" (sisa ${bf}, perlu ${need})`); stP[q.id] = r4(stP[q.id] - need); mvP.push({ id: nid(), product_id: q.id, tipe: 'keluar', jumlah: need, stok_sebelum: bf, stok_sesudah: r4(bf - need), catatan: `Dipakai resep ${pr.nama} · ${kd}`, transaction_id: id, perlu_dicek: false, created_at: nowI() }); } }
        } else { const bf = stP[pr.id]; if (bf < i.jumlah) throw new Error(`Stok "${pr.nama}" tidak cukup (sisa ${bf}, diminta ${i.jumlah})`); stP[pr.id] = r4(stP[pr.id] - i.jumlah); mvP.push({ id: nid(), product_id: pr.id, tipe: 'keluar', jumlah: i.jumlah, stok_sebelum: bf, stok_sesudah: bf - i.jumlah, catatan: 'Penjualan ' + kd, transaction_id: id, perlu_dicek: false, created_at: nowI() }); }
        rows.push([pr, i.jumlah, modal]);
      }
      if (p.p_metode === 'tunai' && (p.p_bayar == null || p.p_bayar < tot)) throw new Error('Uang bayar kurang'); const bayar = p.p_metode === 'tunai' ? p.p_bayar : tot;
      S.transactions.push({ id, created_at: nowI(), metode_bayar: p.p_metode, total: tot, bayar, kembalian: bayar - tot, user_id: 'demo', shift_id: s.id, client_id: p.p_client_id || null, status: 'selesai' });
      rows.forEach(([pr, q, modal]) => S.transaction_items.push({ id: nid(), transaction_id: id, product_id: pr.id, nama_produk: pr.nama, jumlah: q, harga_satuan: pr.harga_jual, harga_beli: modal, subtotal: pr.harga_jual * q }));
      S.products.forEach(x => { x.stok = stP[x.id]; }); S.hpp_bahan.forEach(x => { x.stok = stB[x.id]; }); S.stock_movements.push(...mvP); S.bahan_movements.push(...mvB); return id; },
    terapkan_hpp: p => { const r = S.hpp_rakitan.find(x => x.id === p.p_rakitan_id); if (!r) throw new Error('Rakitan tidak ditemukan'); if (!r.product_id) throw new Error('Rakitan ini belum dihubungkan ke produk');
      const v = hppCalc(r, 'beli'); S.products.find(x => x.id === r.product_id).harga_beli = v; return v; },
    simpan_rakitan: p => { if (!String(p.p_nama || '').trim()) throw new Error('Nama rakitan wajib diisi'); if (!(p.p_hasil_porsi > 0)) throw new Error('Hasil jadi harus lebih dari 0'); if (!(p.p_biaya_lain >= 0)) throw new Error('Biaya lain tidak boleh minus'); if (!p.p_items?.length) throw new Error('Resep belum punya komponen');
      let r = p.p_id ? S.hpp_rakitan.find(x => x.id === p.p_id) : null; if (p.p_id && !r) throw new Error('Rakitan tidak ditemukan');
      const seen = new Set(); p.p_items.forEach(it => { const k = it.bahan_id ? 'b' + it.bahan_id : 'p' + it.product_id; if (seen.has(k)) throw new Error('duplicate key value violates unique constraint'); seen.add(k); if (!(it.jumlah > 0)) throw new Error('check jumlah'); if (it.product_id) { if (S.products.find(x => x.id === it.product_id)?.is_rakitan) throw new Error('Produk rakitan tidak bisa dijadikan komponen resep lain'); } });
      if (!r) { r = { id: nextId(S.hpp_rakitan), product_id: null, mode_stok: 'tanpa_stok_jadi' }; S.hpp_rakitan.push(r); } Object.assign(r, { nama: p.p_nama.trim(), hasil_porsi: p.p_hasil_porsi, biaya_lain: p.p_biaya_lain, catatan: p.p_catatan ?? null });
      S.hpp_rakitan_item = S.hpp_rakitan_item.filter(i => i.rakitan_id !== r.id); p.p_items.forEach(it => S.hpp_rakitan_item.push({ id: nid(), rakitan_id: r.id, bahan_id: it.bahan_id ?? null, product_id: it.product_id ?? null, jumlah: it.jumlah })); return r.id; },
    buat_produk_dari_rakitan: p => { const r = S.hpp_rakitan.find(x => x.id === p.p_rakitan_id); if (!r) throw new Error('Rakitan tidak ditemukan'); if (r.product_id) throw new Error('Rakitan ini sudah terhubung ke produk'); if (!(p.p_harga_jual >= 0)) throw new Error('Harga jual tidak valid');
      const sku = String(p.p_sku || '').trim() || null; if (sku && S.products.some(x => x.sku === sku)) throw new Error('duplicate key value violates unique constraint "products_sku_key"');
      const pr = { id: nid(), nama: r.nama, sku, barcode: null, gambar_url: null, satuan: 'Porsi', category_id: p.p_category_id ?? null, harga_beli: hppCalc(r, 'beli'), harga_jual: p.p_harga_jual, stok: 0, stok_minimum: 0, aktif: true, is_rakitan: true }; S.products.push(pr); r.product_id = pr.id; return pr.id; },
    hubungkan_rakitan_produk: p => { const r = S.hpp_rakitan.find(x => x.id === p.p_rakitan_id), pr = S.products.find(x => x.id === p.p_product_id); if (!r) throw new Error('Rakitan tidak ditemukan'); if (!pr) throw new Error('Produk tidak ditemukan');
      if (S.hpp_rakitan_item.some(i => i.product_id === pr.id)) throw new Error('Produk ini sudah dipakai sebagai komponen resep lain'); if (S.hpp_rakitan.some(x => x.product_id === pr.id && x !== r)) throw new Error('duplicate key value violates unique constraint "uq_hpp_rakitan_product"');
      if (r.product_id) { const old = S.products.find(x => x.id === r.product_id); if (old) old.is_rakitan = false; } r.product_id = pr.id; pr.is_rakitan = true; pr.harga_beli = hppCalc(r, 'beli'); return pr.harga_beli; },
    restock_bahan: p => { const b = S.hpp_bahan.find(x => x.id === p.p_bahan_id); if (!b) throw new Error('Bahan tidak ditemukan'); if (!(p.p_jumlah > 0)) throw new Error('Jumlah harus lebih dari 0');
      S.bahan_movements.push({ id: nid(), bahan_id: b.id, tipe: 'masuk', jumlah: p.p_jumlah, stok_sebelum: b.stok, stok_sesudah: b.stok + p.p_jumlah, catatan: p.p_catatan || null, created_at: nowI() }); b.stok += p.p_jumlah; return b.stok; },
    adjust_bahan: p => { const b = S.hpp_bahan.find(x => x.id === p.p_bahan_id); if (!b) throw new Error('Bahan tidak ditemukan'); if (!(p.p_stok_baru >= 0)) throw new Error('Stok tidak boleh minus');
      S.bahan_movements.push({ id: nid(), bahan_id: b.id, tipe: 'penyesuaian', jumlah: p.p_stok_baru - b.stok, stok_sebelum: b.stok, stok_sesudah: p.p_stok_baru, catatan: p.p_catatan || null, created_at: nowI() }); b.stok = p.p_stok_baru; return b.stok; },
    sync_sale: () => { throw new Error('permission denied for function sync_sale'); },
    restock_product: p => { const pr = S.products.find(x => x.id === p.p_product_id); if (!(p.p_jumlah > 0)) throw new Error('Jumlah harus lebih dari 0');
      S.stock_movements.push({ id: nid(), product_id: pr.id, tipe: 'masuk', jumlah: p.p_jumlah, stok_sebelum: pr.stok, stok_sesudah: pr.stok + p.p_jumlah, catatan: p.p_catatan || 'Barang masuk', perlu_dicek: false, created_at: nowI() }); pr.stok += p.p_jumlah; return null; },
    adjust_stock: p => { const pr = S.products.find(x => x.id === p.p_product_id); S.stock_movements.push({ id: nid(), product_id: pr.id, tipe: 'penyesuaian', jumlah: p.p_stok_baru - pr.stok, stok_sebelum: pr.stok, stok_sesudah: p.p_stok_baru, catatan: p.p_catatan || 'Penyesuaian stok', perlu_dicek: false, created_at: nowI() }); pr.stok = p.p_stok_baru; return null; },
    tandai_sudah_dicek: p => { S.stock_movements.find(m => m.id === p.p_movement_id).perlu_dicek = false; return null; },
    dashboard_today: () => { if (!(has('transaksi.lihat') || has('transaksi.buat') || has('transaksi.semua') || has('laporan.lihat'))) return [{ penjualan_hari_ini: 0, penjualan_kemarin: 0, persen_vs_kemarin: null, jumlah_transaksi: 0, produk_keluar: 0, jenis_item: 0, estimasi_laba: null, margin_persen: null, modal_terjual: null }]; const td = dkey(Date.now()), ky = dkey(Date.now() - 864e5), [a, ai] = inRange(td, td), [k] = inRange(ky, ky), h = a.reduce((x, t) => x + t.total, 0), kk = k.reduce((x, t) => x + t.total, 0), laba = ai.reduce((x, i) => x + i.subtotal - i.harga_beli * i.jumlah, 0), modal = ai.reduce((x, i) => x + i.harga_beli * i.jumlah, 0), A = has('modal.lihat');
      return [{ penjualan_hari_ini: h, penjualan_kemarin: kk, persen_vs_kemarin: kk ? Math.round((h - kk) / kk * 1000) / 10 : null, jumlah_transaksi: a.length, produk_keluar: ai.reduce((x, i) => x + i.jumlah, 0), jenis_item: new Set(ai.map(i => i.product_id)).size, estimasi_laba: A ? laba : null, margin_persen: A ? (h ? Math.round(laba / h * 1000) / 10 : 0) : null, modal_terjual: A ? modal : null }]; },
    report_summary: p => { const [t, it] = inRange(p.p_dari, p.p_sampai), om = it.reduce((x, i) => x + i.subtotal, 0), laba = it.reduce((x, i) => x + i.subtotal - i.harga_beli * i.jumlah, 0);
      return [{ jumlah_transaksi: t.length, total_omzet: om, laba_bersih: has('modal.lihat') ? laba : null, produk_terjual: it.reduce((x, i) => x + i.jumlah, 0), rata_rata_transaksi: t.length ? Math.round(om / t.length) : 0, margin_persen: has('modal.lihat') ? (om ? Math.round(laba / om * 1000) / 10 : 0) : null }]; },
    report_daily: p => { const r = []; for (const d = new Date(p.p_dari + 'T12:00:00Z'); d.toISOString().slice(0, 10) <= p.p_sampai; d.setUTCDate(d.getUTCDate() + 1)) { const k = d.toISOString().slice(0, 10), [t] = inRange(k, k); r.push({ tanggal: k, jumlah_transaksi: t.length, total_penjualan: t.reduce((x, y) => x + y.total, 0) }); } return r; },
    report_top_products: p => { const g = {}; inRange(p.p_dari, p.p_sampai)[1].forEach(i => { const x = g[i.product_id] ??= { product_id: i.product_id, nama_produk: i.nama_produk, nama_kategori: catOf(i.product_id), total_terjual: 0, total_penjualan: 0 }; x.total_terjual += i.jumlah; x.total_penjualan += i.subtotal; }); return Object.values(g).sort((a, b) => b.total_terjual - a.total_terjual).slice(0, p.p_limit || 5); },
    report_top_categories: p => { const g = {}; let tot = 0; inRange(p.p_dari, p.p_sampai)[1].forEach(i => { const c = catOf(i.product_id); g[c] = (g[c] || 0) + i.subtotal; tot += i.subtotal; }); return Object.entries(g).map(([kategori, total_omzet]) => ({ kategori, total_omzet, persen: Math.round(total_omzet * 1000 / tot) / 10 })).sort((a, b) => b.total_omzet - a.total_omzet); }
  };

  // ---- fungsi tahap 2 ----
  const ALLOWED = new Set(ALL_P);
  const DEPS = { 'barang.tambah': ['barang.lihat'], 'barang.edit': ['barang.lihat'], 'barang.hapus': ['barang.lihat'], 'stok.tambah': ['stok.lihat'], 'stok.koreksi': ['stok.lihat'], 'hpp.tambah': ['hpp.lihat'], 'hpp.edit': ['hpp.lihat'], 'hpp.hapus': ['hpp.lihat'],
    'produksi.catat': ['produksi.lihat'], 'produksi.batal': ['produksi.lihat'], 'transaksi.semua': ['transaksi.lihat'], 'transaksi.batal': ['transaksi.lihat'], 'struk.cetak_ulang': ['transaksi.lihat'], 'transaksi.buat': ['transaksi.lihat'],
    'hpp.lihat': ['modal.lihat'], 'harga.ubah_jual': ['barang.lihat'], 'laporan.unduh': ['laporan.lihat'], 'toko.edit': ['toko.lihat'], 'akun.tambah': ['akun.lihat'], 'akun.edit': ['akun.lihat'], 'akun.hapus': ['akun.lihat'] };
  R.set_user_access = p => {
    const t = S.profiles.find(x => x.id === p.p_user); if (!t) throw new Error('Akun tidak ditemukan');
    if (!(has('akun.edit') || (has('akun.tambah') && !t.aktif))) throw new Error('Tidak punya izin mengelola akun');
    if (t.id === 'demo') throw new Error('Tidak boleh mengubah hak akses akunmu sendiri');
    if (!['admin', 'kasir', 'gudang', 'custom'].includes(p.p_role)) throw new Error('Peran tidak valid');
    let perms = [...new Set(p.p_perms || [])].sort(); if (perms.some(k => !ALLOWED.has(k))) throw new Error('Ada izin yang tidak dikenal'); if (p.p_role === 'admin') perms = [];
    else { const miss = perms.flatMap(k => (DEPS[k] || []).filter(d => !perms.includes(d)).map(d => `"${k}" butuh "${d}"`)); if (miss.length) throw new Error('Kombinasi izin tidak lengkap: ' + miss.join('; ')); }
    if (role !== 'admin') { if (p.p_role === 'admin' || t.role === 'admin') throw new Error('Hanya admin yang boleh mengatur akun admin'); if (perms.some(k => !has(k))) throw new Error('Tidak boleh memberi izin yang tidak kamu miliki'); }
    if (p.p_aktif === false && t.aktif && !has('akun.hapus')) throw new Error('Tidak punya izin menonaktifkan akun');
    const nr = { ...t, role: p.p_role, perms, aktif: p.p_aktif ?? t.aktif, nama: (p.p_nama || '').trim() || t.nama };
    if (t.role === 'admin' && t.aktif && (nr.role !== 'admin' || !nr.aktif) && !S.profiles.some(x => x !== t && x.role === 'admin' && x.aktif)) throw new Error('Harus tersisa minimal 1 admin aktif');
    const add = perms.filter(k => !(t.perms || []).includes(k)), del = (t.perms || []).filter(k => !perms.includes(k));
    if (nr.role !== t.role || nr.aktif !== t.aktif || add.length || del.length) aud('ubah_akses', 'akun', t.id, { nama: nr.nama, role_dari: t.role, role_ke: nr.role, aktif_dari: t.aktif, aktif_ke: nr.aktif, izin_ditambah: add, izin_dicabut: del });
    Object.assign(t, nr); return null;
  };
  // ---- kelola akun oleh admin (meniru docs/migrasi_v3_akun_admin.sql)
  const tgt = (id, izin, baru) => { const t = S.profiles.find(x => x.id === id); if (!t) throw new Error('Akun tidak ditemukan'); if (!(has(izin) || (baru && has('akun.tambah') && !t.aktif))) throw new Error('Tidak punya izin untuk tindakan ini'); if (t.role === 'admin' && role !== 'admin') throw new Error('Hanya admin yang boleh mengelola akun admin'); return t; };
  R.admin_status_akun = () => { need('akun.lihat'); return S.profiles.map(x => ({ user_id: x.id, terkonfirmasi: S.auth[x.id]?.ok !== false, terakhir_masuk: null })); };
  R.admin_konfirmasi_akun = p => { const t = tgt(p.p_user, 'akun.edit', true); (S.auth[t.id] ||= {}).ok = true; aud('konfirmasi_akun', 'akun', t.id, { nama: t.nama, email: t.email }); return null; };
  R.admin_atur_password = p => { const t = tgt(p.p_user, 'akun.edit'); if (t.id === 'demo') throw new Error('Untuk passwordmu sendiri, pakai menu Profil > Ganti password'); if (!p.p_password || p.p_password.length < 8) throw new Error('Password minimal 8 karakter'); aud('reset_password', 'akun', t.id, { nama: t.nama }); return null; };
  R.admin_ubah_email = p => { const t = tgt(p.p_user, 'akun.edit'); if (t.id === 'demo') throw new Error('Tidak bisa mengubah email akunmu sendiri dari sini'); const em = String(p.p_email || '').trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(em)) throw new Error('Format email tidak valid'); if (S.profiles.some(x => x.id !== t.id && x.email === em)) throw new Error('Email ini sudah dipakai akun lain');
    const dari = t.email; t.email = em; (S.auth[t.id] ||= {}).ok = true; aud('ubah_email', 'akun', t.id, { nama: t.nama, dari, ke: em }); return null; };
  R.admin_hapus_akun = p => { const t = tgt(p.p_user, 'akun.hapus'); if (t.id === 'demo') throw new Error('Tidak bisa menghapus akunmu sendiri');
    if (t.role === 'admin' && t.aktif && !S.profiles.some(x => x !== t && x.role === 'admin' && x.aktif)) throw new Error('Harus tersisa minimal 1 admin aktif');
    if (S.auth[t.id]?.riwayat) throw new Error(`Akun "${t.nama}" sudah punya riwayat transaksi atau aktivitas, jadi tidak bisa dihapus agar laporan tetap utuh. Gunakan Nonaktifkan.`);
    S.profiles.splice(S.profiles.indexOf(t), 1); delete S.auth[t.id]; aud('hapus_akun', 'akun', t.id, { nama: t.nama, email: t.email }); return null; };
  R.batalkan_transaksi = p => {
    need('transaksi.batal', 'Tidak punya izin membatalkan transaksi'); if (!p.p_alasan || p.p_alasan.trim().length < 3) throw new Error('Alasan pembatalan wajib diisi');
    const t = S.transactions.find(x => x.id === p.p_id); if (!t) throw new Error('Transaksi tidak ditemukan'); if (t.status === 'batal') throw new Error('Transaksi sudah dibatalkan');
    if (role !== 'admin') { if (t.user_id !== 'demo') throw new Error('Kamu hanya bisa membatalkan transaksimu sendiri'); if (!S.shifts.find(x => x.id === t.shift_id && !x.waktu_tutup)) throw new Error('Shift transaksi ini sudah ditutup. Minta admin untuk membatalkannya'); }
    const mp = S.stock_movements.filter(m => m.transaction_id === t.id && m.tipe === 'keluar'), mb = S.bahan_movements.filter(m => m.transaction_id === t.id && m.tipe === 'keluar');
    if (!mp.length && !mb.length) throw new Error('Catatan stok transaksi ini tidak ditemukan; tidak bisa dibatalkan otomatis');
    mp.forEach(m => { const pr = S.products.find(x => x.id === m.product_id); S.stock_movements.push({ id: nid(), product_id: pr.id, tipe: 'masuk', jumlah: m.jumlah, stok_sebelum: pr.stok, stok_sesudah: pr.stok + m.jumlah, catatan: 'Pembatalan ' + kode(t.id), transaction_id: t.id, perlu_dicek: false, created_at: nowI() }); pr.stok += m.jumlah; });
    mb.forEach(m => { const b = S.hpp_bahan.find(x => x.id === m.bahan_id); S.bahan_movements.push({ id: nid(), bahan_id: b.id, tipe: 'masuk', jumlah: m.jumlah, stok_sebelum: b.stok, stok_sesudah: b.stok + m.jumlah, catatan: 'Pembatalan ' + kode(t.id), transaction_id: t.id, created_at: nowI() }); b.stok += m.jumlah; });
    Object.assign(t, { status: 'batal', batal_at: nowI(), batal_oleh: 'demo', batal_alasan: p.p_alasan.trim() });
    aud('batalkan_transaksi', 'transaksi', t.id, { kode: kode(t.id), total: t.total, alasan: p.p_alasan.trim() }); return null;
  };
  R.report_rows = p => {
    need('laporan.lihat', 'Tidak punya izin melihat laporan'); const M = has('modal.lihat');
    if (!['transaksi', 'produk', 'stok', 'bahan'].includes(p.p_jenis)) throw new Error('Jenis laporan tidak dikenal');
    if (!has('transaksi.semua')) p = { ...p, p_user_id: 'demo' };   // tanpa izin: hanya data milik sendiri
    if (['transaksi', 'produk'].includes(p.p_jenis) && !(p.p_dari <= p.p_sampai)) throw new Error('Periode tidak valid');
    const inR = t => dkey(t.created_at) >= p.p_dari && dkey(t.created_at) <= p.p_sampai, catN = pid => catOf(pid);
    const itemsOf = t => S.transaction_items.filter(i => i.transaction_id === t.id);
    if (p.p_jenis === 'transaksi') return S.transactions.filter(t => t.status !== 'batal' && inR(t) && (!p.p_user_id || t.user_id === p.p_user_id) && (!p.p_product_id || itemsOf(t).some(i => i.product_id === p.p_product_id)) && (!p.p_category_id || itemsOf(t).some(i => S.products.find(x => x.id === i.product_id)?.category_id === p.p_category_id)))
      .map(t => ({ kode: kode(t.id), waktu: new Date(t.created_at).toLocaleString('sv-SE', { timeZone: J }).slice(0, 16), kasir: S.profiles.find(x => x.id === t.user_id)?.nama || '-', metode: t.metode_bayar, item: itemsOf(t).reduce((a, i) => a + i.jumlah, 0), total: t.total, status: t.status || 'selesai', laba: M ? itemsOf(t).reduce((a, i) => a + i.subtotal - i.harga_beli * i.jumlah, 0) : null })).sort((a, b) => a.waktu < b.waktu ? -1 : 1);
    if (p.p_jenis === 'produk') { const g = {}; S.transactions.filter(t => t.status !== 'batal' && inR(t) && (!p.p_user_id || t.user_id === p.p_user_id)).forEach(t => itemsOf(t).forEach(i => { const pr = S.products.find(x => x.id === i.product_id); if ((p.p_product_id && i.product_id !== p.p_product_id) || (p.p_category_id && pr?.category_id !== p.p_category_id)) return;
        const x = g[i.product_id] ??= { produk: i.nama_produk, kategori: catN(i.product_id), qty: 0, omzet: 0, modal: 0 }; x.qty += i.jumlah; x.omzet += i.subtotal; x.modal += i.harga_beli * i.jumlah; }));
      return Object.values(g).map(x => ({ produk: x.produk, kategori: x.kategori, qty: x.qty, omzet: x.omzet, modal: M ? x.modal : null, laba: M ? x.omzet - x.modal : null, margin: M ? (x.omzet ? Math.round((x.omzet - x.modal) * 1000 / x.omzet) / 10 : 0) : null })).sort((a, b) => b.qty - a.qty); }
    if (p.p_jenis === 'stok') return S.products.filter(x => x.aktif && trk(x) && (!p.p_product_id || x.id === p.p_product_id) && (!p.p_category_id || x.category_id === p.p_category_id)).map(x => ({ produk: x.nama, sku: x.sku, barcode: x.barcode, kategori: catN(x.id), satuan: x.satuan, stok: x.stok, minimum: x.stok_minimum, status: x.stok === 0 ? 'Habis' : x.stok <= x.stok_minimum ? 'Menipis' : 'Aman', harga_jual: x.harga_jual, modal: M ? x.harga_beli : null, nilai_stok: M ? x.harga_beli * x.stok : null })).sort((a, b) => a.produk < b.produk ? -1 : 1);
    need('hpp.lihat', 'Tidak punya izin melihat bahan');
    return S.hpp_bahan.map(b => ({ bahan: b.nama, satuan: b.satuan, stok: b.stok, minimum: b.stok_minimum, status: b.stok <= 0 ? 'Habis' : b.stok_minimum > 0 && b.stok <= b.stok_minimum ? 'Menipis' : 'Aman', harga_satuan: has('modal.lihat') ? b.harga_per_satuan : null, nilai_stok: has('modal.lihat') ? b.harga_per_satuan * b.stok : null }));
  };
  // izin per fungsi (meniru has_perm di database) + audit stok/resep
  const PERM = { restock_product: ['stok.tambah'], adjust_stock: ['stok.koreksi'], tandai_sudah_dicek: ['stok.koreksi'], open_shift: ['transaksi.buat'], close_shift: ['transaksi.buat'], create_sale: ['transaksi.buat'], restock_bahan: ['stok.tambah'], adjust_bahan: ['stok.koreksi'], terapkan_hpp: ['hpp.edit'], buat_produk_dari_rakitan: ['hpp.edit', 'barang.tambah'], hubungkan_rakitan_produk: ['hpp.edit'], report_summary: ['laporan.lihat'], report_daily: ['laporan.lihat'], report_top_products: ['laporan.lihat'], report_top_categories: ['laporan.lihat'] };
  Object.entries(PERM).forEach(([fn, ks]) => { const f = R[fn]; R[fn] = p => { ks.forEach(k => need(k, 'Tidak punya izin untuk tindakan ini')); return f(p); }; });
  { const f = R.restock_product; R.restock_product = p => { const r = f(p), pr = S.products.find(x => x.id === p.p_product_id); aud('tambah_stok', 'produk', pr.id, { nama: pr.nama, jumlah: p.p_jumlah }); return r; };
    const g = R.adjust_stock; R.adjust_stock = p => { const pr = S.products.find(x => x.id === p.p_product_id), dari = pr?.stok, r = g(p); aud('koreksi_stok', 'produk', pr.id, { nama: pr.nama, dari, ke: p.p_stok_baru }); return r; };
    const h = R.restock_bahan; R.restock_bahan = p => { const r = h(p), b = S.hpp_bahan.find(x => x.id === p.p_bahan_id); aud('tambah_stok_bahan', 'bahan', b.id, { nama: b.nama, jumlah: p.p_jumlah }); return r; };
    const i = R.adjust_bahan; R.adjust_bahan = p => { const b = S.hpp_bahan.find(x => x.id === p.p_bahan_id), dari = b?.stok, r = i(p); aud('koreksi_stok_bahan', 'bahan', b.id, { nama: b.nama, dari, ke: p.p_stok_baru }); return r; };
    const j = R.simpan_rakitan; R.simpan_rakitan = p => { need(p.p_id ? 'hpp.edit' : 'hpp.tambah', 'Tidak punya izin mengubah resep'); const r = j(p); aud(p.p_id ? 'ubah_resep' : 'tambah_resep', 'rakitan', r, { nama: p.p_nama.trim() }); return r; };
    R.sync_sale = () => { throw new Error('permission denied for function sync_sale'); }; }

  // ---- perbaikan V3: stok pecahan, mode rakitan, produksi ----
  { const f = R.restock_product, g = R.adjust_stock;
    R.restock_product = p => { need('stok.tambah', 'Tidak punya izin menambah stok'); const pr = S.products.find(x => x.id === p.p_product_id), j = r4(p.p_jumlah);
      if (!(j > 0)) throw new Error('Jumlah harus lebih dari 0 (minimal 0,0001)'); if (!pr) throw new Error('Produk tidak ditemukan');
      if (pr.is_rakitan) throw new Error('Produk rakitan tidak ditambah lewat sini. Catat produksi (mode dengan stok produk jadi) atau tambah stok bahan/komponennya');
      const r = f({ ...p, p_jumlah: j }); pr.stok = r4(pr.stok); return r; };
    R.adjust_stock = p => { need('stok.koreksi', 'Tidak punya izin koreksi stok'); const pr = S.products.find(x => x.id === p.p_product_id), v = r4(p.p_stok_baru);
      if (!(v >= 0)) throw new Error('Stok baru tidak valid'); if (!pr) throw new Error('Produk tidak ditemukan');
      if (!trk(pr)) throw new Error('Produk rakitan tanpa stok produk jadi tidak punya stok sendiri. Koreksi stok bahan/komponennya');
      return g({ ...p, p_stok_baru: v }); }; }
  R.atur_mode_rakitan = p => { need('hpp.edit', 'Tidak punya izin mengubah mode rakitan');
    if (!['tanpa_stok_jadi', 'dengan_stok_jadi'].includes(p.p_mode)) throw new Error('Mode tidak valid');
    const r = S.hpp_rakitan.find(x => x.id === p.p_rakitan_id); if (!r) throw new Error('Rakitan tidak ditemukan'); if (!r.product_id) throw new Error('Jadikan produk jualan dulu (hubungkan ke produk) sebelum memilih mode stok');
    const pr = S.products.find(x => x.id === r.product_id);
    if (p.p_mode !== r.mode_stok && p.p_mode === 'tanpa_stok_jadi' && pr.stok !== 0) throw new Error(`Stok produk jadi masih ${pr.stok} . Habiskan atau koreksi ke 0 dulu sebelum mengubah ke mode tanpa stok produk jadi`);
    r.mode_stok = p.p_mode; aud('ubah_mode_rakitan', 'rakitan', r.id, { nama: r.nama, mode: p.p_mode }); return null; };
  R.catat_produksi = p => { need('produksi.catat', 'Tidak punya izin mencatat produksi'); const j = r4(p.p_jumlah); if (!(j > 0)) throw new Error('Jumlah produksi harus lebih dari 0');
    const r = S.hpp_rakitan.find(x => x.id === p.p_rakitan_id); if (!r) throw new Error('Resep tidak ditemukan'); if (!r.product_id) throw new Error(`Resep \"${r.nama}\" belum dijadikan produk jualan`);
    if (r.mode_stok !== 'dengan_stok_jadi') throw new Error(`Resep \"${r.nama}\" memakai mode tanpa stok produk jadi; tidak perlu produksi`);
    const its = S.hpp_rakitan_item.filter(i => i.rakitan_id === r.id); if (!its.length) throw new Error(`Resep \"${r.nama}\" belum punya komponen`);
    const pr = S.products.find(x => x.id === r.product_id), runId = nextId(S.production_runs), hpp = hppCalc(r, 'beli'), plan = [];
    for (const c of its) { const n = r4(c.jumlah * j / r.hasil_porsi); if (n <= 0) throw new Error(`Kebutuhan komponen resep \"${r.nama}\" terlalu kecil (di bawah presisi 4 desimal). Perbesar jumlah produksi`);
      const src = c.bahan_id ? S.hpp_bahan.find(x => x.id === c.bahan_id) : S.products.find(x => x.id === c.product_id);
      if (src.stok < n) throw new Error(c.bahan_id ? `Stok bahan \"${src.nama}\" tidak cukup (sisa ${src.stok}, perlu ${n})` : `Stok \"${src.nama}\" tidak cukup untuk produksi (sisa ${src.stok}, perlu ${n})`); plan.push([c, src, n]); }
    plan.forEach(([c, src, n]) => { const bf = src.stok; src.stok = r4(bf - n);
      if (c.bahan_id) S.bahan_movements.push({ id: nid(), bahan_id: src.id, tipe: 'keluar', jumlah: n, stok_sebelum: bf, stok_sesudah: src.stok, catatan: `Produksi #${runId} ${pr.nama}`, production_id: runId, created_at: nowI() });
      else S.stock_movements.push({ id: nid(), product_id: src.id, tipe: 'keluar', jumlah: n, stok_sebelum: bf, stok_sesudah: src.stok, catatan: `Dipakai produksi #${runId} ${pr.nama}`, production_id: runId, perlu_dicek: false, created_at: nowI() }); });
    const sb = pr.stok, hb = pr.harga_beli, beli = Math.round((sb * hb + j * hpp) / (sb + j) * 100) / 100; pr.stok = r4(sb + j); pr.harga_beli = beli;
    const mv = { id: nid(), product_id: pr.id, tipe: 'masuk', jumlah: j, stok_sebelum: sb, stok_sesudah: pr.stok, catatan: `Hasil produksi #${runId}`, production_id: runId, perlu_dicek: false, created_at: nowI() }; S.stock_movements.push(mv);
    S.production_runs.push({ id: runId, rakitan_id: r.id, product_id: pr.id, nama_produk: pr.nama, jumlah: j, hpp_satuan: hpp, total_modal: Math.round(hpp * j * 100) / 100, stok_sebelum: sb, stok_sesudah: pr.stok, harga_beli_sebelum: hb, harga_beli_sesudah: beli, masuk_movement_id: mv.id,
      catatan: String(p.p_catatan || '').trim() || null, status: 'selesai', user_id: 'demo', created_at: nowI(), batal_at: null, batal_alasan: null });
    if (hb !== beli) aud('ubah_modal', 'produk', pr.id, { nama: pr.nama, dari: hb, ke: beli });
    aud('catat_produksi', 'produksi', runId, { nama: pr.nama, jumlah: j }); return runId; };
  R.batalkan_produksi = p => { need('produksi.batal', 'Tidak punya izin membatalkan produksi'); if (!p.p_alasan || p.p_alasan.trim().length < 3) throw new Error('Alasan pembatalan wajib diisi');
    const run = S.production_runs.find(x => x.id === p.p_id); if (!run) throw new Error('Batch produksi tidak ditemukan'); if (run.status === 'batal') throw new Error('Batch ini sudah dibatalkan');
    const pr = S.products.find(x => x.id === run.product_id);
    if (S.stock_movements.some(m => m.product_id === run.product_id && m.id > run.masuk_movement_id)) throw new Error('Produk ini sudah punya pergerakan stok setelah batch (penjualan, koreksi, atau produksi berikutnya). Pembatalan otomatis ditolak; lakukan koreksi manual');
    if (pr.stok < run.jumlah) throw new Error('Stok produk jadi kurang dari jumlah batch; lakukan koreksi manual');
    S.bahan_movements.filter(m => m.production_id === run.id && m.tipe === 'keluar').forEach(m => { const b = S.hpp_bahan.find(x => x.id === m.bahan_id), bf = b.stok; b.stok = r4(bf + m.jumlah);
      S.bahan_movements.push({ id: nid(), bahan_id: b.id, tipe: 'masuk', jumlah: m.jumlah, stok_sebelum: bf, stok_sesudah: b.stok, catatan: `Pembatalan produksi #${run.id}`, production_id: run.id, created_at: nowI() }); });
    S.stock_movements.filter(m => m.production_id === run.id && m.tipe === 'keluar' && m.product_id !== run.product_id).forEach(m => { const q = S.products.find(x => x.id === m.product_id), bf = q.stok; q.stok = r4(bf + m.jumlah);
      S.stock_movements.push({ id: nid(), product_id: q.id, tipe: 'masuk', jumlah: m.jumlah, stok_sebelum: bf, stok_sesudah: q.stok, catatan: `Pembatalan produksi #${run.id}`, production_id: run.id, perlu_dicek: false, created_at: nowI() }); });
    const sisa = r4(pr.stok - run.jumlah), beli = sisa === 0 || pr.harga_beli === run.harga_beli_sesudah ? run.harga_beli_sebelum : Math.max(0, Math.round((pr.stok * pr.harga_beli - run.jumlah * run.hpp_satuan) / sisa * 100) / 100);
    S.stock_movements.push({ id: nid(), product_id: pr.id, tipe: 'keluar', jumlah: run.jumlah, stok_sebelum: pr.stok, stok_sesudah: sisa, catatan: `Pembatalan produksi #${run.id}`, production_id: run.id, perlu_dicek: false, created_at: nowI() });
    pr.stok = sisa; pr.harga_beli = beli; Object.assign(run, { status: 'batal', batal_at: nowI(), batal_oleh: 'demo', batal_alasan: p.p_alasan.trim() });
    aud('batalkan_produksi', 'produksi', run.id, { nama: run.nama_produk, jumlah: run.jumlah, alasan: p.p_alasan.trim() }); return null; };
  if (QS.get('seed') === 'produksi') {   // data contoh produksi (opsional): ?seed=produksi
    const kopi = S.products.find(x => x.nama === 'Kopi Sachet');
    const b = { id: nid(), nama: 'Susu Cair', satuan: 'ml', harga_per_satuan: 20, catatan: null, stok: 5000, stok_minimum: 100, harga_kemasan: null, isi_kemasan: null }; S.hpp_bahan.push(b);
    const r = { id: nextId(S.hpp_rakitan), nama: 'Kopi Susu', product_id: null, hasil_porsi: 1, biaya_lain: 0, catatan: null, mode_stok: 'dengan_stok_jadi' }; S.hpp_rakitan.push(r);
    S.hpp_rakitan_item.push({ id: nid(), rakitan_id: r.id, bahan_id: null, product_id: kopi.id, jumlah: 0.75 }, { id: nid(), rakitan_id: r.id, bahan_id: b.id, product_id: null, jumlah: 100 });
    const pr = { id: nid(), nama: 'Kopi Susu', sku: 'KS-001', barcode: null, gambar_url: null, satuan: 'Porsi', category_id: 2, harga_beli: hppCalc(r, 'beli'), harga_jual: 9000, stok: 0, stok_minimum: 0, aktif: true, is_rakitan: true }; S.products.push(pr); r.product_id = pr.id;
    aud('ubah_modal', 'produk', pr.id, { nama: 'Kopi Susu', dari: 0, ke: pr.harga_beli }); aud('ubah_hpp_bahan', 'bahan', b.id, { nama: 'Susu Cair', dari: 18, ke: 20 });
  }
  window.__demo = { S };   // khusus tes (demo.js dibuang dari APK)
  window.supabase = { createClient: () => ({
    auth: { getSession: async () => ({ data: { session: out ? null : { user: { id: 'demo' } } } }), signInWithPassword: async () => (out = false, { error: null }), signOut: async () => (out = true, {}), updateUser: async o => ({ data: {}, error: (o.password || '').length < 8 ? { message: 'Password minimal 8 karakter' } : null }),
      signUp: async o => { const em = o.email.toLowerCase(); if (S.profiles.some(x => x.email === em)) return { data: { user: { id: null, identities: [] }, session: null }, error: null };
        const id = 'u' + nid(); S.profiles.push({ id, nama: o.options?.data?.nama || em.split('@')[0], email: em, role: 'kasir', aktif: false, perms: [] }); S.auth[id] = { ok: false, riwayat: false }; return { data: { user: { id, identities: [{}] }, session: null }, error: null }; } },
    from: QB, rpc: async (fn, p) => { try { return { data: R[fn](p || {}), error: null }; } catch (e) { return { data: null, error: { message: e.message } }; } },
    storage: { from: () => ({ upload: async (path, f) => (files[path] = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); }), { error: null }), remove: async paths => (paths.forEach(p => delete files[p]), { error: null }), getPublicUrl: path => ({ data: { publicUrl: files[path] } }) }) } }) };
  document.addEventListener('DOMContentLoaded', () => { const d = document.createElement('div'); d.textContent = 'MODE DEMO · data contoh, hilang saat refresh · ' + role; d.style.cssText = 'position:fixed;top:2px;right:6px;font:11px sans-serif;background:#222;color:#fff;padding:2px 8px;border-radius:8px;z-index:60;pointer-events:none'; document.body.append(d); });
})();
