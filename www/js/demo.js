// MODE DEMO: tiruan Supabase di dalam browser (data contoh, hilang saat halaman di-refresh)
(function () {
  const J = 'Asia/Jakarta', role = new URLSearchParams(location.search).get('role') === 'kasir' ? 'kasir' : 'admin';
  const dkey = t => new Date(t).toLocaleDateString('en-CA', { timeZone: J });
  const nowI = () => new Date().toISOString();
  let out = false, seq = 1000, s0 = 7; const nid = () => ++seq, rnd = () => (s0 = (s0 * 9301 + 49297) % 233280) / 233280, files = {};
  const nextId = a => Math.max(0, ...a.map(x => x.id)) + 1, kode = id => 'TRK-' + String(id).padStart(5, '0');
  const S = { categories: ['Sembako', 'Minuman', 'Makanan Ringan', 'Kebersihan'].map((nama, i) => ({ id: i + 1, nama })), products: [], shifts: [{ id: 1, nama_shift: 'Pagi', user_id: 'demo', kas_awal: 100000, waktu_tutup: nowI() }], transactions: [], transaction_items: [], stock_movements: [],
    hpp_bahan: [], hpp_rakitan: [], hpp_rakitan_item: [],
    store_settings: [{ id: 1, nama_toko: 'Toko Berkah (Demo)', alamat: 'Jl. Contoh No. 1', telepon: '0812-0000-0000', qris_url: null, rekening: [], lebar_kertas: 58, footer_struk: null }],
    profiles: [{ id: 'demo', nama: role === 'admin' ? 'Admin Demo' : 'Kasir Demo', email: 'admin@toko.com', role, aktif: true }, { id: 'u2', nama: 'Kasir Budi', email: 'budi@toko.com', role: 'kasir', aktif: true }, { id: 'u3', nama: 'Siti Baru', email: 'siti@toko.com', role: 'kasir', aktif: false }] };
  [['Beras Premium 5kg', 'BRS-001', '8991001000011', 1, 'Pack', 58000, 64000, 24, 5], ['Minyak Goreng 1L', 'MYK-001', '8991001000028', 1, 'Botol', 15500, 17500, 40, 10], ['Gula Pasir 1kg', 'GLA-001', '8991001000035', 1, 'Pack', 14000, 16000, 3, 8], ['Telur Ayam 1kg', 'TLR-001', '', 1, 'Kg', 26000, 29000, 0, 5],
   ['Teh Botol 450ml', 'TEH-001', '8991001000042', 2, 'Botol', 3500, 5000, 60, 12], ['Air Mineral 600ml', 'AIR-001', '8991001000059', 2, 'Botol', 2000, 3500, 100, 20], ['Kopi Sachet', 'KOP-001', '8991001000066', 2, 'Bungkus', 1200, 2000, 150, 30], ['Keripik Singkong', 'KRP-001', '8991001000073', 3, 'Bungkus', 6500, 9000, 18, 6],
   ['Biskuit Cokelat', 'BSK-001', '8991001000080', 3, 'Pack', 7000, 10000, 5, 6], ['Mie Instan Goreng', 'MIE-001', '8991001000097', 1, 'Bungkus', 2800, 3500, 200, 40], ['Sabun Cuci Piring', 'SBN-001', '8991001000103', 4, 'Botol', 9000, 12500, 14, 5], ['Deterjen 800g', 'DTR-001', '8991001000110', 4, 'Pack', 17000, 21000, 9, 5]]
    .forEach((r, i) => S.products.push({ id: i + 1, nama: r[0], sku: r[1], barcode: r[2] || null, category_id: r[3], satuan: r[4], gambar_url: null, harga_beli: r[5], harga_jual: r[6], stok: r[7], stok_minimum: r[8], aktif: true }));
  for (let d = 9; d >= 0; d--) for (let n = 4 + Math.floor(rnd() * 3); n > 0; n--) {
    const id = nextId(S.transactions), at = new Date(new Date(Date.now() - d * 864e5).setHours(8 + Math.floor(rnd() * 11), Math.floor(rnd() * 60))).toISOString(); let tot = 0;
    for (let k = 1 + Math.floor(rnd() * 3); k > 0; k--) { const p = S.products[Math.floor(rnd() * S.products.length)], q = 1 + Math.floor(rnd() * 4);
      S.transaction_items.push({ id: nid(), transaction_id: id, product_id: p.id, nama_produk: p.nama, jumlah: q, harga_satuan: p.harga_jual, harga_beli: p.harga_beli, subtotal: p.harga_jual * q }); tot += p.harga_jual * q; }
    S.transactions.push({ id, created_at: at, metode_bayar: ['tunai', 'tunai', 'qris', 'transfer'][Math.floor(rnd() * 4)], total: tot, bayar: tot, kembalian: 0, user_id: 'demo', shift_id: 1 });
  }
  S.stock_movements.push({ id: nid(), product_id: 1, tipe: 'masuk', jumlah: 30, stok_sebelum: 0, stok_sesudah: 30, catatan: 'Barang masuk', perlu_dicek: false, created_at: nowI() },
    { id: nid(), product_id: 3, tipe: 'keluar', jumlah: 5, stok_sebelum: 3, stok_sesudah: 0, catatan: 'Penjualan offline TRK-00003: stok sistem kurang 2 unit, mohon dicek', perlu_dicek: true, created_at: nowI() });

  const T = n => {
    if (n === 'v_products') return S.products.map(p => ({ ...p, kategori: S.categories.find(c => c.id === p.category_id)?.nama ?? null, margin: p.harga_jual - p.harga_beli, status_stok: p.stok == 0 ? 'habis' : p.stok <= p.stok_minimum ? 'menipis' : 'aman' }));
    if (n === 'v_transactions') return S.transactions.map(t => ({ ...t, kode: kode(t.id), jumlah_barang: S.transaction_items.filter(i => i.transaction_id === t.id).reduce((a, i) => a + i.jumlah, 0) }));
    if (n === 'v_stock_summary') { const a = S.products.filter(p => p.aktif); return [{ stok_aman: a.filter(p => p.stok > p.stok_minimum).length, hampir_habis: a.filter(p => p.stok > 0 && p.stok <= p.stok_minimum).length, stok_habis: a.filter(p => p.stok == 0).length }]; }
    if (n === 'low_stock_products') return S.products.filter(p => p.aktif && p.stok <= p.stok_minimum).sort((a, b) => a.stok - b.stok);
    if (n === 'v_stock_alerts') return S.stock_movements.filter(m => m.perlu_dicek).map(m => ({ ...m, nama_produk: S.products.find(p => p.id === m.product_id).nama }));
    return S[n];
  };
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
      const defaults = ({ products: { stok: 0, aktif: true, stok_minimum: 5 }, hpp_bahan: { satuan: 'Pcs', catatan: null }, hpp_rakitan: { hasil_porsi: 1, biaya_lain: 0, product_id: null } })[table] || {};
      if (q.op === 'insert' || q.op === 'upsert') {
        const out = [];
        for (const x of [].concat(q.pl)) {
          let ex = null; if (q.op === 'upsert') { const keys = String(q.oc || 'id').split(','); ex = S[table].find(r => keys.every(k => r[k] == x[k])); }
          if (ex) { Object.assign(ex, x); out.push(ex); continue; }
          const r = { ...defaults, ...x, id: nid() }, e = chk(r); if (e) return e; S[table].push(r); out.push(r);
        }
        return { data: out, error: null };
      }
      if (q.op === 'update' || q.op === 'delete') {
        const base = S[table].filter(r => q.f.every(f => f(r)));
        if (q.op === 'update') {
          for (const r of base) { const nr = { ...r, ...q.pl }, e = chk(nr, r); if (e) return e;
            if (table === 'profiles' && r.role === 'admin' && r.aktif !== false && (nr.role !== 'admin' || nr.aktif === false) && !S.profiles.some(x => x !== r && x.role === 'admin' && x.aktif !== false)) return err('P0001', 'Harus tersisa minimal 1 admin aktif'); }
          base.forEach(r => Object.assign(r, q.pl));
        } else {
          if (table === 'hpp_bahan' && base.some(b => S.hpp_rakitan_item.some(i => i.bahan_id === b.id))) return err('23503', 'violates foreign key constraint');
          S[table] = S[table].filter(r => !base.includes(r));
          if (table === 'categories') S.products.forEach(p => { if (base.some(c => c.id === p.category_id)) p.category_id = null; });
          if (table === 'hpp_rakitan') S.hpp_rakitan_item = S.hpp_rakitan_item.filter(i => !base.some(r => r.id === i.rakitan_id));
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
  const inRange = (a, z) => { const ids = new Set(S.transactions.filter(t => dkey(t.created_at) >= a && dkey(t.created_at) <= z).map(t => t.id)); return [S.transactions.filter(t => ids.has(t.id)), S.transaction_items.filter(i => ids.has(i.transaction_id))]; };
  const catOf = pid => S.categories.find(c => c.id === S.products.find(p => p.id === pid)?.category_id)?.nama || 'Lain-lain';
  const R = {
    open_shift: p => { if (openShift()) throw new Error('Toko sudah dibuka. Tutup shift yang berjalan terlebih dahulu'); const h = parseInt(new Date().toLocaleString('en-US', { timeZone: J, hour: 'numeric', hour12: false })); const id = nextId(S.shifts);
      S.shifts.push({ id, nama_shift: h < 11 ? 'Pagi' : h < 17 ? 'Siang' : 'Malam', user_id: 'demo', kas_awal: p.p_kas_awal || 0, waktu_tutup: null }); return id; },
    close_shift: p => { const s = openShift(); if (!s) throw new Error('Tidak ada shift yang sedang buka'); const tn = S.transactions.filter(t => t.shift_id === s.id && t.metode_bayar === 'tunai').reduce((a, t) => a + t.total, 0); s.waktu_tutup = nowI();
      return [{ id_shift: s.id, modal_awal: s.kas_awal, total_tunai: tn, kas_seharusnya: s.kas_awal + tn, kas_hitung: p.p_kas_akhir, selisih: p.p_kas_akhir - (s.kas_awal + tn) }]; },
    create_sale: p => { const s = openShift(); if (!s) throw new Error('Toko belum dibuka. Buka shift terlebih dahulu'); if (!p.p_items?.length) throw new Error('Keranjang kosong'); let tot = 0;
      const rows = p.p_items.map(i => { const pr = S.products.find(x => x.id === i.product_id && x.aktif); if (!pr) throw new Error('Produk tidak ditemukan atau nonaktif'); if (pr.stok < i.jumlah) throw new Error(`Stok "${pr.nama}" tidak cukup (sisa ${pr.stok}, diminta ${i.jumlah})`); tot += pr.harga_jual * i.jumlah; return [pr, i.jumlah]; });
      if (p.p_metode === 'tunai' && (p.p_bayar == null || p.p_bayar < tot)) throw new Error('Uang bayar kurang'); const id = nextId(S.transactions), bayar = p.p_metode === 'tunai' ? p.p_bayar : tot;
      S.transactions.push({ id, created_at: nowI(), metode_bayar: p.p_metode, total: tot, bayar, kembalian: bayar - tot, user_id: 'demo', shift_id: s.id });
      rows.forEach(([pr, q]) => { S.transaction_items.push({ id: nid(), transaction_id: id, product_id: pr.id, nama_produk: pr.nama, jumlah: q, harga_satuan: pr.harga_jual, harga_beli: pr.harga_beli, subtotal: pr.harga_jual * q });
        S.stock_movements.push({ id: nid(), product_id: pr.id, tipe: 'keluar', jumlah: q, stok_sebelum: pr.stok, stok_sesudah: pr.stok - q, catatan: 'Penjualan ' + kode(id), perlu_dicek: false, created_at: nowI() }); pr.stok -= q; }); return id; },
    terapkan_hpp: p => { adm(); const r = S.hpp_rakitan.find(x => x.id === p.p_rakitan_id); if (!r) throw new Error('Rakitan tidak ditemukan'); if (!r.product_id) throw new Error('Rakitan ini belum dihubungkan ke produk');
      const tb = S.hpp_rakitan_item.filter(i => i.rakitan_id === r.id).reduce((a, i) => a + i.jumlah * S.hpp_bahan.find(b => b.id === i.bahan_id).harga_per_satuan, 0), v = Math.round((tb + r.biaya_lain) / r.hasil_porsi * 100) / 100; S.products.find(p => p.id === r.product_id).harga_beli = v; return v; },
    sync_sale: p => R.create_sale(p),
    restock_product: p => { adm(); const pr = S.products.find(x => x.id === p.p_product_id); if (!(p.p_jumlah > 0)) throw new Error('Jumlah harus lebih dari 0');
      S.stock_movements.push({ id: nid(), product_id: pr.id, tipe: 'masuk', jumlah: p.p_jumlah, stok_sebelum: pr.stok, stok_sesudah: pr.stok + p.p_jumlah, catatan: p.p_catatan || 'Barang masuk', perlu_dicek: false, created_at: nowI() }); pr.stok += p.p_jumlah; return null; },
    adjust_stock: p => { adm(); const pr = S.products.find(x => x.id === p.p_product_id); S.stock_movements.push({ id: nid(), product_id: pr.id, tipe: 'penyesuaian', jumlah: p.p_stok_baru - pr.stok, stok_sebelum: pr.stok, stok_sesudah: p.p_stok_baru, catatan: p.p_catatan || 'Penyesuaian stok', perlu_dicek: false, created_at: nowI() }); pr.stok = p.p_stok_baru; return null; },
    tandai_sudah_dicek: p => { adm(); S.stock_movements.find(m => m.id === p.p_movement_id).perlu_dicek = false; return null; },
    dashboard_today: () => { const td = dkey(Date.now()), ky = dkey(Date.now() - 864e5), [a, ai] = inRange(td, td), [k] = inRange(ky, ky), h = a.reduce((x, t) => x + t.total, 0), kk = k.reduce((x, t) => x + t.total, 0), laba = ai.reduce((x, i) => x + i.subtotal - i.harga_beli * i.jumlah, 0);
      return [{ penjualan_hari_ini: h, penjualan_kemarin: kk, persen_vs_kemarin: kk ? Math.round((h - kk) / kk * 1000) / 10 : null, jumlah_transaksi: a.length, produk_keluar: ai.reduce((x, i) => x + i.jumlah, 0), jenis_item: new Set(ai.map(i => i.product_id)).size, estimasi_laba: laba, margin_persen: h ? Math.round(laba / h * 1000) / 10 : 0 }]; },
    report_summary: p => { adm(); const [t, it] = inRange(p.p_dari, p.p_sampai), om = it.reduce((x, i) => x + i.subtotal, 0), laba = it.reduce((x, i) => x + i.subtotal - i.harga_beli * i.jumlah, 0);
      return [{ jumlah_transaksi: t.length, total_omzet: om, laba_bersih: laba, produk_terjual: it.reduce((x, i) => x + i.jumlah, 0), rata_rata_transaksi: t.length ? Math.round(om / t.length) : 0, margin_persen: om ? Math.round(laba / om * 1000) / 10 : 0 }]; },
    report_daily: p => { adm(); const r = []; for (const d = new Date(p.p_dari + 'T12:00:00Z'); d.toISOString().slice(0, 10) <= p.p_sampai; d.setUTCDate(d.getUTCDate() + 1)) { const k = d.toISOString().slice(0, 10), [t] = inRange(k, k); r.push({ tanggal: k, jumlah_transaksi: t.length, total_penjualan: t.reduce((x, y) => x + y.total, 0) }); } return r; },
    report_top_products: p => { adm(); const g = {}; inRange(p.p_dari, p.p_sampai)[1].forEach(i => { const x = g[i.product_id] ??= { product_id: i.product_id, nama_produk: i.nama_produk, nama_kategori: catOf(i.product_id), total_terjual: 0, total_penjualan: 0 }; x.total_terjual += i.jumlah; x.total_penjualan += i.subtotal; }); return Object.values(g).sort((a, b) => b.total_terjual - a.total_terjual).slice(0, p.p_limit || 5); },
    report_top_categories: p => { adm(); const g = {}; let tot = 0; inRange(p.p_dari, p.p_sampai)[1].forEach(i => { const c = catOf(i.product_id); g[c] = (g[c] || 0) + i.subtotal; tot += i.subtotal; }); return Object.entries(g).map(([kategori, total_omzet]) => ({ kategori, total_omzet, persen: Math.round(total_omzet * 1000 / tot) / 10 })).sort((a, b) => b.total_omzet - a.total_omzet); }
  };
  window.supabase = { createClient: () => ({
    auth: { getSession: async () => ({ data: { session: out ? null : { user: { id: 'demo' } } } }), signInWithPassword: async () => (out = false, { error: null }), signOut: async () => (out = true, {}),
      signUp: async o => { const em = o.email.toLowerCase(); if (S.profiles.some(x => x.email === em)) return { data: { user: { id: null, identities: [] }, session: null }, error: null };
        const id = 'u' + nid(); S.profiles.push({ id, nama: o.options?.data?.nama || em.split('@')[0], email: em, role: 'kasir', aktif: false }); return { data: { user: { id, identities: [{}] }, session: null }, error: null }; } },
    from: QB, rpc: async (fn, p) => { try { return { data: R[fn](p || {}), error: null }; } catch (e) { return { data: null, error: { message: e.message } }; } },
    storage: { from: () => ({ upload: async (path, f) => (files[path] = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); }), { error: null }), remove: async paths => (paths.forEach(p => delete files[p]), { error: null }), getPublicUrl: path => ({ data: { publicUrl: files[path] } }) }) } }) };
  document.addEventListener('DOMContentLoaded', () => { const d = document.createElement('div'); d.textContent = 'MODE DEMO · data contoh, hilang saat refresh · ' + role; d.style.cssText = 'position:fixed;top:2px;right:6px;font:11px sans-serif;background:#222;color:#fff;padding:2px 8px;border-radius:8px;z-index:60;pointer-events:none'; document.body.append(d); });
})();
