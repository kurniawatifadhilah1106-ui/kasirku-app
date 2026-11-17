// Tes patch perbaikan V3 di mode demo (tiruan database di demo.js).
// Logika SQL aslinya diuji terpisah di tests/sql (PostgreSQL sungguhan).
// ?seed=produksi menyiapkan resep "Kopi Susu" (0,75 Kopi Sachet + 100 ml Susu Cair) bermode stok produk jadi.
const { test, expect } = require('@playwright/test');
const { tab, bukaToko, tambah } = require('./helpers');

async function buka(page, qs = '') {
  await page.goto('/demo-lama.html?seed=produksi' + qs);
  await expect(page.locator('nav')).toBeVisible({ timeout: 10_000 });
}
// Panggil "database" demo dari dalam halaman (untuk menyiapkan & memeriksa data)
const db = (page, fn, arg) => page.evaluate(async ({ fn, arg }) => {
  const d = window.supabase.createClient(), f = new Function('d', 'a', `return (async () => { ${fn} })()`);
  return f(d, arg);
}, { fn, arg });
const ids = page => db(page, `
  const g = async (t, n) => (await d.from(t).select('*')).data.find(x => x.nama === n);
  return { kopi: (await g('products', 'Kopi Sachet')).id, kopiSusu: (await g('products', 'Kopi Susu')).id, susu: (await g('hpp_bahan', 'Susu Cair')).id, rak: (await g('hpp_rakitan', 'Kopi Susu')).id };`);
const stokP = (page, id) => db(page, `return (await d.from('products').select('*').eq('id', a)).data[0].stok;`, id);
const beliP = (page, id) => db(page, `return (await d.from('products').select('*').eq('id', a)).data[0].harga_beli;`, id);
const stokB = (page, id) => db(page, `return (await d.from('hpp_bahan').select('*').eq('id', a)).data[0].stok;`, id);
const rpc = (page, fn, p) => db(page, `return await d.rpc(a.fn, a.p);`, { fn, p });
const bayarPas = async page => { await page.locator('#pay').click(); await page.locator('.chip', { hasText: 'Uang pas' }).click(); await page.locator('#go').click(); await page.locator('.ov #ok').click(); };
const r2 = x => Math.round(x * 100) / 100;

test.describe('Stok pecahan', () => {
  test('tambah stok 0,5 lewat menu Stok; komponen resep 0,75 jalan; jual & batal mengembalikan stok persis', async ({ page }) => {
    await buka(page); const I = await ids(page); await rpc(page, 'atur_mode_rakitan', { p_rakitan_id: I.rak, p_mode: 'tanpa_stok_jadi' });
    const awal = await stokP(page, I.kopi);
    await tab(page, 'barang'); await page.locator('#q').fill('Kopi Sachet'); await expect(page.locator('#list .card')).toHaveCount(1);
    await page.locator('[data-act="stock"]').click(); await page.locator('#in').fill('0.5'); await page.locator('.ov #ok').click();
    await expect.poll(() => stokP(page, I.kopi)).toBe(r2(awal + 0.5));
    const dasar = r2(awal + 0.5);
    await bukaToko(page); await tambah(page, 'Kopi Susu'); await expect(page.locator('#list')).toContainText('Stok tidak dihitung');
    await bayarPas(page);
    expect(await stokP(page, I.kopi)).toBe(r2(dasar - 0.75)); expect(await stokB(page, I.susu)).toBe(4900); expect(await stokP(page, I.kopiSusu)).toBe(0);
    await tab(page, 'transaksi'); await page.locator('#main .card').filter({ hasText: 'TRK-' }).first().click();
    await page.locator('#bt').click(); await page.locator('#al').fill('uji batal pecahan'); await page.locator('#ok2').click(); await expect(page.locator('#toast')).toContainText('dibatalkan');
    expect(await stokP(page, I.kopi)).toBe(dasar); expect(await stokB(page, I.susu)).toBe(5000);
  });

  test('kebutuhan komponen di bawah presisi 4 desimal ditolak jelas; komponen kurang menolak seluruh transaksi', async ({ page }) => {
    await buka(page); const I = await ids(page); await rpc(page, 'atur_mode_rakitan', { p_rakitan_id: I.rak, p_mode: 'tanpa_stok_jadi' });
    await rpc(page, 'open_shift', { p_kas_awal: 0 });
    const mikro = await rpc(page, 'simpan_rakitan', { p_id: null, p_nama: 'Mikro', p_hasil_porsi: 10, p_biaya_lain: 0, p_catatan: null, p_items: [{ product_id: I.kopi, jumlah: 0.0001 }] });
    const pm = await rpc(page, 'buat_produk_dari_rakitan', { p_rakitan_id: mikro.data, p_harga_jual: 1000, p_category_id: null, p_sku: 'MK-T' });
    const e1 = await rpc(page, 'create_sale', { p_items: [{ product_id: pm.data, jumlah: 1 }], p_bayar: 1000, p_metode: 'tunai', p_client_id: null });
    expect(e1.error.message).toContain('presisi');
    await rpc(page, 'adjust_bahan', { p_bahan_id: I.susu, p_stok_baru: 50 }); const kopi0 = await stokP(page, I.kopi);
    const e2 = await rpc(page, 'create_sale', { p_items: [{ product_id: I.kopiSusu, jumlah: 1 }], p_bayar: 9000, p_metode: 'tunai', p_client_id: null });
    expect(e2.error.message).toContain('tidak cukup'); expect(await stokP(page, I.kopi)).toBe(kopi0); expect(await stokB(page, I.susu)).toBe(50);
  });
});

test.describe('Rakitan dengan stok produk jadi', () => {
  test('mode, produksi, jual dari stok jadi, modal rata-rata, batal batch, dan penolakan batal batch lama', async ({ page }) => {
    await buka(page); const I = await ids(page); const kopiBeli = (await db(page, `return (await d.from('products').select('*').eq('id', a)).data[0].harga_beli;`, I.kopi));
    const kopi0 = await stokP(page, I.kopi);
    // Mode stok tampil & bisa diubah dari menu HPP
    await tab(page, 'hpp'); await page.locator('[data-s="rakitan"]').click();
    await expect(page.locator('#rl')).toContainText('Dengan stok produk jadi');
    // Produksi batch 1 (10 porsi)
    await tab(page, 'produksi'); await expect(page.locator('#pl')).toContainText('Kopi Susu');
    await page.locator('[data-pr]').click(); await page.locator('#jm').fill('10'); await page.locator('.ov #ok').click();
    await expect(page.locator('#pl')).toContainText('Stok jadi 10'); await expect(page.locator('#ph')).toContainText('10 porsi');
    const h1 = r2(0.75 * kopiBeli + 100 * 20);
    expect(await stokP(page, I.kopiSusu)).toBe(10); expect(await stokP(page, I.kopi)).toBe(r2(kopi0 - 7.5)); expect(await stokB(page, I.susu)).toBe(4000); expect(await beliP(page, I.kopiSusu)).toBe(h1);
    // Kasir: tampil stok produk jadi, jual 2 -> stok 8 dan bahan tidak berkurang lagi
    await bukaToko(page); await tambah(page, 'Kopi Susu'); await expect(page.locator('#list')).toContainText('Stok 10'); await page.locator('#list [data-a="inc"]').click(); await bayarPas(page);
    expect(await stokP(page, I.kopiSusu)).toBe(8); expect(await stokB(page, I.susu)).toBe(4000);
    // Harga bahan naik, batch 2: modal rata-rata tertimbang
    await db(page, `await d.from('hpp_bahan').update({ harga_per_satuan: 30 }).eq('id', a);`, I.susu);
    expect(await beliP(page, I.kopiSusu)).toBe(h1);
    await tab(page, 'produksi'); await page.locator('[data-pr]').click(); await page.locator('#jm').fill('10'); await page.locator('.ov #ok').click(); await expect(page.locator('#pl')).toContainText('Stok jadi 18');
    const h2 = r2(0.75 * kopiBeli + 100 * 30), rata = r2((8 * h1 + 10 * h2) / 18);
    expect(await beliP(page, I.kopiSusu)).toBe(rata);
    // Batal batch 1: ditolak karena sudah ada penjualan/produksi lanjutan
    await page.locator('[data-pb]').last().click(); await page.locator('#al').fill('batal batch lama'); await page.locator('.ov #ok').click();
    await expect(page.locator('#toast')).toContainText('pergerakan stok'); await page.locator('.ov').evaluate(n => n.remove());
    // Mode tidak boleh diubah ke "tanpa stok jadi" selama stok > 0
    await tab(page, 'hpp'); await page.locator('[data-s="rakitan"]').click(); await page.locator('[data-rm]').click();
    await page.locator('input[name=ms][value=tanpa_stok_jadi]').check(); await page.locator('.ov #ok').click(); await expect(page.locator('#toast')).toContainText('Stok produk jadi masih');
    await page.locator('.ov').evaluate(n => n.remove());
    // Batal batch terakhir: stok, bahan, komponen, dan modal kembali
    await tab(page, 'produksi'); await page.locator('[data-pb]').first().click(); await page.locator('#al').fill('salah input'); await page.locator('.ov #ok').click(); await expect(page.locator('#toast')).toContainText('dibatalkan');
    expect(await stokP(page, I.kopiSusu)).toBe(8); expect(await stokB(page, I.susu)).toBe(4000); expect(await stokP(page, I.kopi)).toBe(r2(kopi0 - 7.5)); expect(await beliP(page, I.kopiSusu)).toBe(h1);
    await expect(page.locator('#ph')).toContainText('Dibatalkan');
  });

  test('batal transaksi campuran (barang biasa + rakitan tanpa stok + rakitan stok jadi) mengembalikan semua stok persis', async ({ page }) => {
    await buka(page); const I = await ids(page);
    await rpc(page, 'catat_produksi', { p_rakitan_id: I.rak, p_jumlah: 10 });
    const mk = await rpc(page, 'simpan_rakitan', { p_id: null, p_nama: 'Es Kopi', p_hasil_porsi: 1, p_biaya_lain: 0, p_catatan: null, p_items: [{ bahan_id: I.susu, jumlah: 50 }] });
    const es = await rpc(page, 'buat_produk_dari_rakitan', { p_rakitan_id: mk.data, p_harga_jual: 8000, p_category_id: null, p_sku: 'ES-T' });
    const teh = (await db(page, `return (await d.from('products').select('*').eq('nama', 'Teh Botol 450ml')).data[0].id;`));
    const snap = () => db(page, `const p = (await d.from('products').select('*')).data.map(x => [x.id, x.stok]), b = (await d.from('hpp_bahan').select('*')).data.map(x => [x.id, x.stok]); return JSON.stringify({ p, b });`);
    const sebelum = await snap(); await rpc(page, 'open_shift', { p_kas_awal: 0 });
    const s = await rpc(page, 'create_sale', { p_items: [{ product_id: teh, jumlah: 2 }, { product_id: I.kopiSusu, jumlah: 2 }, { product_id: es.data, jumlah: 1 }], p_bayar: 100000, p_metode: 'tunai', p_client_id: null });
    expect(s.error).toBeNull(); expect(await snap()).not.toBe(sebelum);
    const b = await rpc(page, 'batalkan_transaksi', { p_id: s.data, p_alasan: 'batal campuran' }); expect(b.error).toBeNull();
    expect(await snap()).toBe(sebelum);
  });

  test('client_id sama tidak membuat transaksi ganda', async ({ page }) => {
    await buka(page); const I = await ids(page); await rpc(page, 'open_shift', { p_kas_awal: 0 });
    await rpc(page, 'catat_produksi', { p_rakitan_id: I.rak, p_jumlah: 5 });
    const n0 = await db(page, `return (await d.from('transactions').select('*')).data.length;`);
    const p = { p_items: [{ product_id: I.kopiSusu, jumlah: 1 }], p_bayar: 9000, p_metode: 'tunai', p_client_id: 'c1c1c1c1-0000-4000-8000-000000000001' };
    const a = await rpc(page, 'create_sale', p), b = await rpc(page, 'create_sale', p);
    expect(b.data).toBe(a.data); expect(await db(page, `return (await d.from('transactions').select('*')).data.length;`)).toBe(n0 + 1); expect(await stokP(page, I.kopiSusu)).toBe(4);
  });
});

test.describe('Hak akses dan kerahasiaan modal', () => {
  test('Petugas Stok: menu Produksi tanpa HPP; bisa produksi tapi tidak melihat modal; tidak bisa membatalkan', async ({ page }) => {
    await buka(page, '&role=gudang');
    await expect(page.locator('nav button[data-t="produksi"]')).toHaveCount(1); await expect(page.locator('nav button[data-t="hpp"]')).toHaveCount(0);
    await tab(page, 'produksi'); await expect(page.locator('#pl')).toContainText('Kopi Susu');
    await page.locator('[data-pr]').click(); await page.locator('#jm').fill('4'); await page.locator('.ov #ok').click(); await expect(page.locator('#pl')).toContainText('Stok jadi 4');
    await expect(page.locator('#ph')).toContainText('4 porsi');
    await expect(page.locator('#main')).not.toContainText('HPP'); await expect(page.locator('#main')).not.toContainText('total modal'); await expect(page.locator('#main')).not.toContainText('Rp');
    await expect(page.locator('[data-pb]')).toHaveCount(0);
    const v = await db(page, `return (await d.from('v_production_runs').select('*')).data;`); expect(v).toHaveLength(1); expect(v[0].hpp_satuan).toBeNull(); expect(v[0].total_modal).toBeNull();
    const r = await rpc(page, 'create_sale', { p_items: [], p_bayar: 0, p_metode: 'tunai', p_client_id: null }); expect(r.error.message).toContain('izin');
  });

  test('Kasir tidak punya menu Produksi dan tidak bisa mencatat produksi', async ({ page }) => {
    await buka(page, '&role=kasir'); await expect(page.locator('nav button[data-t="produksi"]')).toHaveCount(0);
    const r = await rpc(page, 'catat_produksi', { p_rakitan_id: 1, p_jumlah: 1 }); expect(r.error.message).toContain('izin');
    expect(await db(page, `return (await d.from('v_production_runs').select('*')).data.length;`)).toBe(0);
  });

  test('audit: tanpa modal.lihat angka modal disembunyikan; admin melihat angkanya', async ({ page }) => {
    await buka(page, '&role=custom&perms=audit.lihat'); await tab(page, 'audit');
    await expect(page.locator('#main')).toContainText('angka modal disembunyikan'); await expect(page.locator('#main')).not.toContainText('Rp2.900');
    const rows = await db(page, `return (await d.from('v_audit_log').select('*')).data;`);
    expect(rows.filter(x => ['ubah_modal', 'ubah_hpp_bahan'].includes(x.aksi)).every(x => x.detail.dari === undefined && x.detail.ke === undefined)).toBe(true);
    const raw = await db(page, `return (await d.from('audit_log').select('*')).error;`); expect(raw.message).toContain('permission denied');   // tabel mentah tidak dibuka lewat API
    const raw2 = await db(page, `return (await d.from('production_runs').select('*')).error;`); expect(raw2.message).toContain('permission denied');
    await buka(page); await tab(page, 'audit'); await expect(page.locator('#main')).toContainText('Rp2.900');
  });

  test('izin: dependensi ditolak, izin Produksi ada di editor akses, tidak bisa memberi izin yang tidak dimiliki', async ({ page }) => {
    await buka(page);
    const bad = await rpc(page, 'set_user_access', { p_user: 'u2', p_role: 'custom', p_perms: ['stok.tambah'], p_aktif: null, p_nama: null }); expect(bad.error.message).toContain('tidak lengkap');
    const bad2 = await rpc(page, 'set_user_access', { p_user: 'u2', p_role: 'custom', p_perms: ['produksi.catat'], p_aktif: null, p_nama: null }); expect(bad2.error.message).toContain('tidak lengkap');
    const ok = await rpc(page, 'set_user_access', { p_user: 'u2', p_role: 'custom', p_perms: ['stok.lihat', 'stok.tambah'], p_aktif: null, p_nama: null }); expect(ok.error).toBeNull();
    await tab(page, 'akun'); await page.locator('#ul .card', { hasText: 'Kasir Budi' }).locator('[data-act="akses"]').click();
    await page.locator('input[data-k="produksi.catat"]').check(); await expect(page.locator('input[data-k="produksi.lihat"]')).toBeChecked();   // Tambah otomatis menyertakan Lihat
    await page.locator('input[data-k="produksi.lihat"]').uncheck(); await expect(page.locator('input[data-k="produksi.catat"]')).not.toBeChecked();
    await buka(page, '&role=custom&perms=akun.lihat,akun.edit,stok.lihat');
    const e = await rpc(page, 'set_user_access', { p_user: 'u2', p_role: 'custom', p_perms: ['stok.lihat', 'stok.tambah'], p_aktif: null, p_nama: null }); expect(e.error.message).toContain('tidak kamu miliki');
  });
});

test.describe('Laporan', () => {
  test('laporan stok memasukkan rakitan dengan stok jadi saja; transaksi batal tidak dihitung; filter pegawai dibatasi', async ({ page }) => {
    await buka(page); const I = await ids(page);
    const mk = await rpc(page, 'simpan_rakitan', { p_id: null, p_nama: 'Es Kopi', p_hasil_porsi: 1, p_biaya_lain: 0, p_catatan: null, p_items: [{ bahan_id: I.susu, jumlah: 50 }] });
    const es = await rpc(page, 'buat_produk_dari_rakitan', { p_rakitan_id: mk.data, p_harga_jual: 8000, p_category_id: null, p_sku: 'ES-T' });
    const hari = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
    const stok = await rpc(page, 'report_rows', { p_jenis: 'stok', p_dari: null, p_sampai: null }); const n = stok.data.map(x => x.produk);
    expect(n).toContain('Kopi Susu'); expect(n).not.toContain('Es Kopi');
    await rpc(page, 'catat_produksi', { p_rakitan_id: I.rak, p_jumlah: 3 }); await rpc(page, 'open_shift', { p_kas_awal: 0 });
    const t1 = await rpc(page, 'create_sale', { p_items: [{ product_id: I.kopiSusu, jumlah: 1 }], p_bayar: 9000, p_metode: 'tunai', p_client_id: null });
    const t2 = await rpc(page, 'create_sale', { p_items: [{ product_id: es.data, jumlah: 1 }], p_bayar: 8000, p_metode: 'tunai', p_client_id: null });
    await rpc(page, 'batalkan_transaksi', { p_id: t2.data, p_alasan: 'batal laporan' });
    const tr = await rpc(page, 'report_rows', { p_jenis: 'transaksi', p_dari: hari, p_sampai: hari, p_user_id: 'demo', p_product_id: null, p_category_id: null });
    expect(tr.data.some(x => x.kode.endsWith(String(t2.data).padStart(5, '0')))).toBe(false); expect(tr.data.some(x => x.kode.endsWith(String(t1.data).padStart(5, '0')))).toBe(true);
    const pr = await rpc(page, 'report_rows', { p_jenis: 'produk', p_dari: hari, p_sampai: hari, p_user_id: null, p_product_id: null, p_category_id: null });
    expect(pr.data.map(x => x.produk)).not.toContain('Es Kopi');
    // pegawai tanpa izin "transaksi.semua": filter pegawai lain diabaikan (hanya data miliknya)
    const adminFilter = await rpc(page, 'report_rows', { p_jenis: 'transaksi', p_dari: hari, p_sampai: hari, p_user_id: 'u2', p_product_id: null, p_category_id: null }); expect(adminFilter.data).toHaveLength(0);
    await buka(page, '&role=custom&perms=laporan.lihat');
    const sendiri = await rpc(page, 'report_rows', { p_jenis: 'transaksi', p_dari: hari, p_sampai: hari, p_user_id: 'u2', p_product_id: null, p_category_id: null }); expect(sendiri.data.length).toBeGreaterThan(0);
  });
});
