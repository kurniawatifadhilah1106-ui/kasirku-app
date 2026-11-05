// MODE DEMO: tiruan Supabase di dalam browser (data contoh, hilang saat halaman di-refresh)
(function () {
  const J = 'Asia/Jakarta', QS = new URLSearchParams(location.search), role = ['kasir', 'gudang', 'custom'].includes(QS.get('role')) ? QS.get('role') : 'admin';
  const ALL_P = ['barang.lihat','barang.tambah','barang.edit','barang.hapus','stok.lihat','stok.tambah','stok.koreksi','hpp.lihat','hpp.tambah','hpp.edit','hpp.hapus','transaksi.lihat','transaksi.buat','transaksi.semua','transaksi.batal','laporan.lihat','laporan.unduh','toko.lihat','toko.edit','akun.lihat','akun.tambah','akun.edit','akun.hapus','harga.ubah_jual','modal.lihat','struk.cetak_ulang','audit.lihat'];
  const TPL = { admin: ALL_P, kasir: ['barang.lihat', 'stok.lihat', 'transaksi.lihat', 'transaksi.buat', 'struk.cetak_ulang'], gudang: ['barang.lihat', 'stok.lihat', 'stok.tambah', 'stok.koreksi'], custom: [] };
  const myPerms = QS.get('perms') != null ? QS.get('perms').split(',').filter(Boolean) : TPL[role];
  const has = k => role === 'admin' || myPerms.includes(k), need = (k, m) => { if (!has(k)) throw new Error(m || 'Tidak punya izin untuk tindakan ini'); };
  const dkey = t => new Date(t).toLocaleDateString('en-CA', { timeZone: J });
  const nowI = () => new Date().toISOString();
  let out = false, seq = 1000, s0 = 7; const nid = () => ++seq, rnd = () => (s0 = (s0 * 9301 + 49297) % 233280) / 233280, files = {};
  const nextId = a => Math.max(0, ...a.map(x => x.id)) + 1, kode = id => 'TRK-' + String(id).padStart(5, '0');
  const S = { categories: ['Sembako', 'Minuman', 'Makanan Ringan', 'Kebersihan'].map((nama, i) => ({ id: i + 1, nama })), products: [], shifts: [{ id: 1, nama_shift: 'Pagi', user_id: 'demo', kas_awal: 100000, waktu_tutup: nowI() }], transactions: [], transaction_items: [], stock_movements: [],
    hpp_bahan: [], hpp_rakitan: [], hpp_rakitan_item: [], bahan_movements: [],
    store_settings: [{ id: 1, nama_toko: 'Toko Berkah (Demo)', alamat: 'Jl. Contoh No. 1', telepon: '0812-0000-0000', qris_url: null, rekening: [], lebar_kertas: 58, footer_struk: null, deskripsi: null }],
    profiles: [{ id: 'demo', nama: role === 'admin' ? 'Admin Demo' : 'Kasir Demo', email: 'admin@toko.com', role, aktif: true, perms: role === 'admin' ? [] : myPerms }, { id: 'u2', nama: 'Kasir Budi', email: 'budi@toko.com', role: 'kasir', aktif: true, perms: TPL.kasir }, { id: 'u3', nama: 'Siti Baru', email: 'siti@toko.com', role: 'kasir', aktif: false, perms: [] }, { id: 'u4', nama: 'Admin Dua', email: 'admin2@toko.com', role: 'admin', aktif: true, perms: [] }], audit_log: [] };
  [['Beras Premium 5kg', 'BRS-001', '8991001000011', 1, 'Pack', 58000, 64000, 24, 5], ['Minyak Goreng 1L', 'MYK-001', '8991001000028', 1, 'Botol', 15500, 17500, 40, 10], ['Gula Pasir 1kg', 'GLA-001', '8991001000035', 1, 'Pack', 14000, 16000, 3, 8], ['Telur Ayam 1kg', 'TLR-001', '', 1, 'Kg', 26000, 29000, 0, 5],
   ['Teh Botol 450ml', 'TEH-001', '8991001000042', 2, 'Botol', 3500, 5000, 60, 12], ['Air Mineral 600ml', 'AIR-001', '8991001000059', 2, 'Botol', 2000, 3500, 100, 20], ['Kopi Sachet', 'KOP-001', '8991001000066', 2, 'Bungkus', 1200, 2000, 150, 30], ['Keripik Singkong', 'KRP-001', '8991001000073', 3, 'Bungkus', 6500, 9000, 18, 6],
   ['Biskuit Cokelat', 'BSK-001', '8991001000080', 3, 'Pack', 7000, 10000, 5, 6], ['Mie Instan Goreng', 'MIE-001', '8991001000097', 1, 'Bungkus', 2800, 3500, 200, 40], ['Sabun Cuci Piring', 'SBN-001', '8991001000103', 4, 'Botol', 9000, 12500, 14, 5], ['Deterjen 800g', 'DTR-001', '8991001000110', 4, 'Pack', 17000, 21000, 9, 5]]
    .forEach((r, i) => S.products.push({ id: i + 1, nama: r[0], sku: r[1], barcode: r[2] || null, category_id: r[3], satuan: r[4], gambar_url: null, harga_beli: r[5], harga_jual: r[6], stok: r[7], stok_minimum: r[8], aktif: true }));
  for (let d = 9; d >= 0; d--) for (let n = 4 + Math.floor(rnd() * 3); n > 0; n--) {
    const id = nextId(S.transactions), at = new Date(new Date(Date.now() - d * 864e5).setHours(8 + Math.floor(rnd() * 11), Math.floor(rnd() * 60))).toISOString(); let tot = 0;
    for (let k = 1 + Math.floor(rnd() * 3); k > 0; k--) { const p = S.products[Math.floor(rnd() * S.products.length)], q = 1 + Math.floor(rnd() * 4);
      S.transaction_items.push({ id: nid(), transaction_id: id, product_id: p.id, nama_produk: p.nama, jumlah: q, harga_satuan: p.harga_jual, harga_beli: p.harga_beli, subtotal: p.harga_jual * q }); tot += p.harga_jual * q; }
    S.transactions.push({ id, created_at: at, metode_bayar: ['tunai', 'tunai', 'qris', 'transfer'][Math.floor(rnd() * 4)], total: tot, bayar: tot, kembalian: 0, user_id: 'demo', shift_id: 1, status: 'selesai' });
  }
  S.stock_movements.push({ id: nid(), product_id: 1, tipe: 'masuk', jumlah: 30, stok_sebelum: 0, stok_sesudah: 30, catatan: 'Barang masuk', perlu_dicek: false, created_at: nowI() },
    { id: nid(), product_id: 3, tipe: 'keluar', jumlah: 5, stok_sebelum: 3, stok_sesudah: 0, catatan: 'Penjualan offline TRK-00003: stok sistem kurang 2 unit, mohon dicek', perlu_dicek: true, created_at: nowI() });

  const T = n => {
    if (n === 'v_products') return S.products.map(p => ({ ...p, is_rakitan: !!p.is_rakitan, kategori: S.categories.find(c => c.id === p.category_id)?.nama ?? null, harga_beli: has('modal.lihat') ? p.harga_beli : null, margin: has('modal.lihat') ? p.harga_jual - p.harga_beli : null, margin_persen: has('modal.lihat') ? (p.harga_jual ? Math.round((p.harga_jual - p.harga_beli) / p.harga_jual * 1000) / 10 : 0) : null, status_stok: p.is_rakitan ? 'rakitan' : p.stok == 0 ? 'habis' : p.stok <= p.stok_minimum ? 'menipis' : 'aman' }));
    if (n === 'v_transactions') return S.transactions.filter(t => has('transaksi.semua') || t.user_id === 'demo').map(t => ({ ...t, status: t.status || 'selesai', batal_alasan: t.batal_alasan || null, kode: kode(t.id), jumlah_barang: S.transaction_items.filter(i => i.transaction_id === t.id).reduce((a, i) => a + i.jumlah, 0) }));
    if (n === 'v_stock_summary') { const a = S.products.filter(p => p.aktif && !p.is_rakitan); return [{ stok_aman: a.filter(p => p.stok > p.stok_minimum).length, hampir_habis: a.filter(p => p.stok > 0 && p.stok <= p.stok_minimum).length, stok_habis: a.filter(p => p.stok == 0).length }]; }
    if (n === 'low_stock_products') return S.products.filter(p => p.aktif && !p.is_rakitan && p.stok <= p.stok_minimum).sort((a, b) => a.stok - b.stok);
    if (n === 'v_stock_alerts') return S.stock_movements.filter(m => m.perlu_dicek).map(m => ({ ...m, nama_produk: S.products.find(p => p.id === m.product_id).nama }));
    if (n === 'profiles') return has('akun.lihat') ? S.profiles : S.profiles.filter(x => x.id === 'demo');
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
        if (q.op === 'select' && READ[table] && !has(READ[table])) return { data: q.one ? null : [], error: null };
      }
      const defaults = ({ products: { stok: 0, aktif: true, stok_minimum: 5 }, hpp_bahan: { satuan: 'Pcs', catatan: null, stok: 0, stok_minimum: 0, harga_kemasan: null, isi_kemasan: null }, hpp_rakitan: { hasil_porsi: 1, biaya_lain: 0, product_id: null } })[table] || {};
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
        if (pr.is_rakitan) {
          const r = S.hpp_rakitan.find(x => x.product_id === pr.id), its = r ? S.hpp_rakitan_item.filter(x => x.rakitan_id === r.id) : []; if (!its.length) throw new Error(`Resep "${pr.nama}" belum lengkap`); modal = hppCalc(r, 'beli');
          for (const c of its) { const need = Math.round(c.jumlah * i.jumlah / r.hasil_porsi * 10000) / 10000;
            if (c.bahan_id) { const b = S.hpp_bahan.find(x => x.id === c.bahan_id), bf = stB[b.id]; if (bf < need) throw new Error(`Stok bahan "${b.nama}" tidak cukup (sisa ${bf}, perlu ${need})`); stB[b.id] -= need; mvB.push({ id: nid(), bahan_id: b.id, tipe: 'keluar', jumlah: need, stok_sebelum: bf, stok_sesudah: bf - need, catatan: `Resep ${pr.nama} · ${kd}`, transaction_id: id, created_at: nowI() }); }
            else { const q = S.products.find(x => x.id === c.product_id), bf = stP[q.id]; if (need !== Math.trunc(need)) throw new Error(`Resep "${pr.nama}": jumlah barang toko per penjualan harus bulat (atur hasil porsi = 1)`); if (bf < need) throw new Error(`Stok "${q.nama}" tidak cukup untuk resep "${pr.nama}" (sisa ${bf}, perlu ${need})`); stP[q.id] -= need; mvP.push({ id: nid(), product_id: q.id, tipe: 'keluar', jumlah: need, stok_sebelum: bf, stok_sesudah: bf - need, catatan: `Dipakai resep ${pr.nama} · ${kd}`, transaction_id: id, perlu_dicek: false, created_at: nowI() }); } }
        } else { const bf = stP[pr.id]; if (bf < i.jumlah) throw new Error(`Stok "${pr.nama}" tidak cukup (sisa ${bf}, diminta ${i.jumlah})`); stP[pr.id] -= i.jumlah; mvP.push({ id: nid(), product_id: pr.id, tipe: 'keluar', jumlah: i.jumlah, stok_sebelum: bf, stok_sesudah: bf - i.jumlah, catatan: 'Penjualan ' + kd, transaction_id: id, perlu_dicek: false, created_at: nowI() }); }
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
      const seen = new Set(); p.p_items.forEach(it => { const k = it.bahan_id ? 'b' + it.bahan_id : 'p' + it.product_id; if (seen.has(k)) throw new Error('duplicate key value violates unique constraint'); seen.add(k); if (!(it.jumlah > 0)) throw new Error('check jumlah'); if (it.product_id) { if (S.products.find(x => x.id === it.product_id)?.is_rakitan) throw new Error('Produk rakitan tidak bisa dijadikan komponen resep lain'); if (it.jumlah !== Math.trunc(it.jumlah)) throw new Error('check hpp_item_produk_bulat'); } });
      if (!r) { r = { id: nextId(S.hpp_rakitan), product_id: null }; S.hpp_rakitan.push(r); } Object.assign(r, { nama: p.p_nama.trim(), hasil_porsi: p.p_hasil_porsi, biaya_lain: p.p_biaya_lain, catatan: p.p_catatan ?? null });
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
    dashboard_today: () => { const td = dkey(Date.now()), ky = dkey(Date.now() - 864e5), [a, ai] = inRange(td, td), [k] = inRange(ky, ky), h = a.reduce((x, t) => x + t.total, 0), kk = k.reduce((x, t) => x + t.total, 0), laba = ai.reduce((x, i) => x + i.subtotal - i.harga_beli * i.jumlah, 0), modal = ai.reduce((x, i) => x + i.harga_beli * i.jumlah, 0), A = has('modal.lihat');
      return [{ penjualan_hari_ini: h, penjualan_kemarin: kk, persen_vs_kemarin: kk ? Math.round((h - kk) / kk * 1000) / 10 : null, jumlah_transaksi: a.length, produk_keluar: ai.reduce((x, i) => x + i.jumlah, 0), jenis_item: new Set(ai.map(i => i.product_id)).size, estimasi_laba: A ? laba : null, margin_persen: A ? (h ? Math.round(laba / h * 1000) / 10 : 0) : null, modal_terjual: A ? modal : null }]; },
    report_summary: p => { const [t, it] = inRange(p.p_dari, p.p_sampai), om = it.reduce((x, i) => x + i.subtotal, 0), laba = it.reduce((x, i) => x + i.subtotal - i.harga_beli * i.jumlah, 0);
      return [{ jumlah_transaksi: t.length, total_omzet: om, laba_bersih: has('modal.lihat') ? laba : null, produk_terjual: it.reduce((x, i) => x + i.jumlah, 0), rata_rata_transaksi: t.length ? Math.round(om / t.length) : 0, margin_persen: has('modal.lihat') ? (om ? Math.round(laba / om * 1000) / 10 : 0) : null }]; },
    report_daily: p => { const r = []; for (const d = new Date(p.p_dari + 'T12:00:00Z'); d.toISOString().slice(0, 10) <= p.p_sampai; d.setUTCDate(d.getUTCDate() + 1)) { const k = d.toISOString().slice(0, 10), [t] = inRange(k, k); r.push({ tanggal: k, jumlah_transaksi: t.length, total_penjualan: t.reduce((x, y) => x + y.total, 0) }); } return r; },
    report_top_products: p => { const g = {}; inRange(p.p_dari, p.p_sampai)[1].forEach(i => { const x = g[i.product_id] ??= { product_id: i.product_id, nama_produk: i.nama_produk, nama_kategori: catOf(i.product_id), total_terjual: 0, total_penjualan: 0 }; x.total_terjual += i.jumlah; x.total_penjualan += i.subtotal; }); return Object.values(g).sort((a, b) => b.total_terjual - a.total_terjual).slice(0, p.p_limit || 5); },
    report_top_categories: p => { const g = {}; let tot = 0; inRange(p.p_dari, p.p_sampai)[1].forEach(i => { const c = catOf(i.product_id); g[c] = (g[c] || 0) + i.subtotal; tot += i.subtotal; }); return Object.entries(g).map(([kategori, total_omzet]) => ({ kategori, total_omzet, persen: Math.round(total_omzet * 1000 / tot) / 10 })).sort((a, b) => b.total_omzet - a.total_omzet); }
  };

  // ---- fungsi tahap 2 ----
  const ALLOWED = new Set(ALL_P);
  R.set_user_access = p => {
    const t = S.profiles.find(x => x.id === p.p_user); if (!t) throw new Error('Akun tidak ditemukan');
    if (!(has('akun.edit') || (has('akun.tambah') && !t.aktif))) throw new Error('Tidak punya izin mengelola akun');
    if (t.id === 'demo') throw new Error('Tidak boleh mengubah hak akses akunmu sendiri');
    if (!['admin', 'kasir', 'gudang', 'custom'].includes(p.p_role)) throw new Error('Peran tidak valid');
    let perms = [...new Set(p.p_perms || [])].sort(); if (perms.some(k => !ALLOWED.has(k))) throw new Error('Ada izin yang tidak dikenal'); if (p.p_role === 'admin') perms = [];
    if (role !== 'admin') { if (p.p_role === 'admin' || t.role === 'admin') throw new Error('Hanya admin yang boleh mengatur akun admin'); if (perms.some(k => !has(k))) throw new Error('Tidak boleh memberi izin yang tidak kamu miliki'); }
    if (p.p_aktif === false && t.aktif && !has('akun.hapus')) throw new Error('Tidak punya izin menonaktifkan akun');
    const nr = { ...t, role: p.p_role, perms, aktif: p.p_aktif ?? t.aktif, nama: (p.p_nama || '').trim() || t.nama };
    if (t.role === 'admin' && t.aktif && (nr.role !== 'admin' || !nr.aktif) && !S.profiles.some(x => x !== t && x.role === 'admin' && x.aktif)) throw new Error('Harus tersisa minimal 1 admin aktif');
    const add = perms.filter(k => !(t.perms || []).includes(k)), del = (t.perms || []).filter(k => !perms.includes(k));
    if (nr.role !== t.role || nr.aktif !== t.aktif || add.length || del.length) aud('ubah_akses', 'akun', t.id, { nama: nr.nama, role_dari: t.role, role_ke: nr.role, aktif_dari: t.aktif, aktif_ke: nr.aktif, izin_ditambah: add, izin_dicabut: del });
    Object.assign(t, nr); return null;
  };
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
    if (['transaksi', 'produk'].includes(p.p_jenis) && !(p.p_dari <= p.p_sampai)) throw new Error('Periode tidak valid');
    const inR = t => dkey(t.created_at) >= p.p_dari && dkey(t.created_at) <= p.p_sampai, catN = pid => catOf(pid);
    const itemsOf = t => S.transaction_items.filter(i => i.transaction_id === t.id);
    if (p.p_jenis === 'transaksi') return S.transactions.filter(t => inR(t) && (!p.p_user_id || t.user_id === p.p_user_id) && (!p.p_product_id || itemsOf(t).some(i => i.product_id === p.p_product_id)) && (!p.p_category_id || itemsOf(t).some(i => S.products.find(x => x.id === i.product_id)?.category_id === p.p_category_id)))
      .map(t => ({ kode: kode(t.id), waktu: new Date(t.created_at).toLocaleString('sv-SE', { timeZone: J }).slice(0, 16), kasir: S.profiles.find(x => x.id === t.user_id)?.nama || '-', metode: t.metode_bayar, item: itemsOf(t).reduce((a, i) => a + i.jumlah, 0), total: t.total, status: t.status || 'selesai', laba: M ? itemsOf(t).reduce((a, i) => a + i.subtotal - i.harga_beli * i.jumlah, 0) : null })).sort((a, b) => a.waktu < b.waktu ? -1 : 1);
    if (p.p_jenis === 'produk') { const g = {}; S.transactions.filter(t => t.status !== 'batal' && inR(t) && (!p.p_user_id || t.user_id === p.p_user_id)).forEach(t => itemsOf(t).forEach(i => { const pr = S.products.find(x => x.id === i.product_id); if ((p.p_product_id && i.product_id !== p.p_product_id) || (p.p_category_id && pr?.category_id !== p.p_category_id)) return;
        const x = g[i.product_id] ??= { produk: i.nama_produk, kategori: catN(i.product_id), qty: 0, omzet: 0, modal: 0 }; x.qty += i.jumlah; x.omzet += i.subtotal; x.modal += i.harga_beli * i.jumlah; }));
      return Object.values(g).map(x => ({ produk: x.produk, kategori: x.kategori, qty: x.qty, omzet: x.omzet, modal: M ? x.modal : null, laba: M ? x.omzet - x.modal : null, margin: M ? (x.omzet ? Math.round((x.omzet - x.modal) * 1000 / x.omzet) / 10 : 0) : null })).sort((a, b) => b.qty - a.qty); }
    if (p.p_jenis === 'stok') return S.products.filter(x => x.aktif && !x.is_rakitan && (!p.p_product_id || x.id === p.p_product_id) && (!p.p_category_id || x.category_id === p.p_category_id)).map(x => ({ produk: x.nama, sku: x.sku, barcode: x.barcode, kategori: catN(x.id), satuan: x.satuan, stok: x.stok, minimum: x.stok_minimum, status: x.stok === 0 ? 'Habis' : x.stok <= x.stok_minimum ? 'Menipis' : 'Aman', harga_jual: x.harga_jual, modal: M ? x.harga_beli : null, nilai_stok: M ? x.harga_beli * x.stok : null })).sort((a, b) => a.produk < b.produk ? -1 : 1);
    need('hpp.lihat', 'Tidak punya izin melihat bahan');
    return S.hpp_bahan.map(b => ({ bahan: b.nama, satuan: b.satuan, stok: b.stok, minimum: b.stok_minimum, status: b.stok <= 0 ? 'Habis' : b.stok_minimum > 0 && b.stok <= b.stok_minimum ? 'Menipis' : 'Aman', harga_satuan: b.harga_per_satuan, nilai_stok: b.harga_per_satuan * b.stok }));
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
  window.supabase = { createClient: () => ({
    auth: { getSession: async () => ({ data: { session: out ? null : { user: { id: 'demo' } } } }), signInWithPassword: async () => (out = false, { error: null }), signOut: async () => (out = true, {}),
      signUp: async o => { const em = o.email.toLowerCase(); if (S.profiles.some(x => x.email === em)) return { data: { user: { id: null, identities: [] }, session: null }, error: null };
        const id = 'u' + nid(); S.profiles.push({ id, nama: o.options?.data?.nama || em.split('@')[0], email: em, role: 'kasir', aktif: false, perms: [] }); return { data: { user: { id, identities: [{}] }, session: null }, error: null }; } },
    from: QB, rpc: async (fn, p) => { try { return { data: R[fn](p || {}), error: null }; } catch (e) { return { data: null, error: { message: e.message } }; } },
    storage: { from: () => ({ upload: async (path, f) => (files[path] = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); }), { error: null }), remove: async paths => (paths.forEach(p => delete files[p]), { error: null }), getPublicUrl: path => ({ data: { publicUrl: files[path] } }) }) } }) };
  document.addEventListener('DOMContentLoaded', () => { const d = document.createElement('div'); d.textContent = 'MODE DEMO · data contoh, hilang saat refresh · ' + role; d.style.cssText = 'position:fixed;top:2px;right:6px;font:11px sans-serif;background:#222;color:#fff;padding:2px 8px;border-radius:8px;z-index:60;pointer-events:none'; document.body.append(d); });
})();
