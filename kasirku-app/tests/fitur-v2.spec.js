// Tes fitur v2 di demo.html: pembayaran, QRIS/rekening, pengaturan, akun & hak akses, HPP, barcode, full online.
const { test, expect } = require('@playwright/test');
const { masuk, tab, cariBarangKasir, bukaToko, tambah, pngBuffer } = require('./helpers');

test.beforeEach(async ({ page }) => { page.on('dialog', d => d.accept()); });

// ---------------- Halaman pembayaran ----------------
test.describe('Halaman pembayaran', () => {
  test('menampilkan detail item, bisa tambah/kurang/hapus, total ikut berubah', async ({ page }) => {
    await masuk(page); await bukaToko(page);
    await tambah(page, 'Teh Botol', 2); await tambah(page, 'Air Mineral', 1);
    await page.locator('#pay').click();
    await expect(page.locator('.ov .ci')).toHaveCount(2);
    await expect(page.locator('.ov #sum')).toHaveText('2 barang · 3 item');
    await expect(page.locator('.ov #tt')).toHaveText('Rp13.500');
    await expect(page.locator('.ov .ci').first()).toContainText('Teh Botol 450ml');
    await expect(page.locator('.ov .ci').first()).toContainText('Rp5.000 × 2 = Rp10.000');

    const teh = page.locator('.ov .ci', { hasText: 'Teh Botol' });
    await teh.locator('[data-q="inc"]').click(); await expect(page.locator('.ov #tt')).toHaveText('Rp18.500');
    await teh.locator('[data-q="dec"]').click(); await teh.locator('[data-q="dec"]').click(); await expect(page.locator('.ov #tt')).toHaveText('Rp8.500');
    await page.locator('.ov .ci', { hasText: 'Air Mineral' }).locator('[data-q="del"]').click(); // pembeli batal beli air
    await expect(page.locator('.ov .ci')).toHaveCount(1); await expect(page.locator('.ov #sum')).toHaveText('1 barang · 1 item');
    await expect(page.locator('.ov #tt')).toHaveText('Rp5.000');
    await expect(page.locator('#cart')).toContainText('1 barang (1 item)'); // keranjang di belakang ikut berubah
  });

  test('semua item dihapus: pembayaran dibatalkan, tidak ada transaksi', async ({ page }) => {
    await masuk(page); await bukaToko(page); await tambah(page, 'Teh Botol', 1);
    await page.locator('#pay').click();
    await page.locator('.ov .ci [data-q="del"]').click();
    await expect(page.locator('.ov')).toHaveCount(0);
    await expect(page.locator('#toast')).toContainText('Keranjang kosong');
    await expect(page.locator('#cart')).toBeHidden();
  });

  test('tombol + di pembayaran tidak boleh melebihi stok; "Kembali ke keranjang" menutup', async ({ page }) => {
    await masuk(page); await bukaToko(page); await tambah(page, 'Gula Pasir', 3);
    await page.locator('#pay').click();
    await page.locator('.ov .ci [data-q="inc"]').click();
    await expect(page.locator('#toast')).toContainText('tersisa 3');
    await expect(page.locator('.ov #sum')).toHaveText('1 barang · 3 item');
    await page.locator('.ov #bt').click(); await expect(page.locator('.ov')).toHaveCount(0);
    await expect(page.locator('#cart')).toContainText('3 item');
  });

  test('uang pas ikut menyesuaikan setelah item diubah', async ({ page }) => {
    await masuk(page); await bukaToko(page); await tambah(page, 'Teh Botol', 2);
    await page.locator('#pay').click();
    await page.locator('.ov .ci [data-q="dec"]').click();
    await page.locator('.chip', { hasText: 'Uang pas' }).click();
    await expect(page.locator('#b')).toHaveValue('5000'); await expect(page.getByText('Kembalian: Rp0')).toBeVisible();
  });
});

// ---------------- QRIS & rekening ----------------
test.describe('QRIS dan transfer', () => {
  test('default: pesan "belum diatur" untuk QRIS dan transfer', async ({ page }) => {
    await masuk(page); await bukaToko(page); await tambah(page, 'Teh Botol'); await page.locator('#pay').click();
    await page.locator('[data-m="qris"]').click(); await expect(page.locator('#qr .warn')).toContainText('QRIS belum diatur');
    await expect(page.locator('#go')).toHaveText('Pembayaran sudah diterima');
    await page.locator('[data-m="transfer"]').click(); await expect(page.locator('#tf .warn')).toContainText('Rekening belum diatur');
  });

  test('admin unggah QRIS & isi rekening di Pengaturan, langsung tampil di pembayaran; bayar QRIS tercatat', async ({ page }) => {
    await masuk(page); await tab(page, 'pengaturan');
    await page.setInputFiles('#qf', { name: 'qris.png', mimeType: 'image/png', buffer: await pngBuffer(page) });
    await page.locator('#qs').click(); await expect(page.locator('#qimg')).toBeVisible(); await expect(page.locator('#toast')).toContainText('QRIS tersimpan');
    await page.locator('#ra').click(); await page.locator('#bk').fill('BCA'); await page.locator('#no').fill('1234567890'); await page.locator('#an').fill('Toko Berkah'); await page.locator('.ov #ok').click();
    await page.locator('#ra').click(); await page.locator('#bk').fill('DANA'); await page.locator('#no').fill('081200001111'); await page.locator('.ov #ok').click();
    await expect(page.locator('#main')).toContainText('BCA'); await expect(page.locator('#main')).toContainText('081200001111');

    await bukaToko(page); await tambah(page, 'Teh Botol', 2); await page.locator('#pay').click();
    await page.locator('[data-m="qris"]').click(); await expect(page.locator('#qr img')).toBeVisible(); await expect(page.locator('#cash')).toBeHidden();
    await page.locator('[data-m="transfer"]').click(); await expect(page.locator('#tf')).toContainText('1234567890'); await expect(page.locator('#tf')).toContainText('a.n. Toko Berkah');
    await page.locator('#tf [data-cp="1"]').click(); await expect(page.locator('#toast')).toContainText('081200001111');
    await page.locator('[data-m="qris"]').click();
    await expect(page.locator('#go')).toBeEnabled(); await page.locator('#go').click();
    await expect(page.getByRole('heading', { name: 'Transaksi berhasil' })).toBeVisible(); await expect(page.locator('.ov')).toContainText('QRIS');
    const kode = (await page.locator('.ov').innerText()).match(/TRK-\d+/)[0];
    await page.locator('.ov #ok').click();
    await tab(page, 'transaksi'); await expect(page.locator('#main .card', { hasText: kode })).toContainText('QRIS'); await expect(page.locator('#main .card', { hasText: kode })).toContainText('Rp10.000');
  });

  test('ubah dan hapus rekening, hapus QRIS', async ({ page }) => {
    await masuk(page); await tab(page, 'pengaturan');
    await page.setInputFiles('#qf', { name: 'qris.png', mimeType: 'image/png', buffer: await pngBuffer(page) }); await page.locator('#qs').click(); await expect(page.locator('#qimg')).toBeVisible();
    await page.locator('#ra').click(); await page.locator('#bk').fill('BRI'); await page.locator('#no').fill('1111222233'); await page.locator('.ov #ok').click();
    await page.locator('[data-re="0"]').click(); await page.locator('#no').fill('9999888877'); await page.locator('.ov #ok').click();
    await expect(page.locator('#main')).toContainText('9999888877'); await expect(page.locator('#main')).not.toContainText('1111222233');
    await page.locator('[data-rd="0"]').click(); await expect(page.locator('#main')).toContainText('Belum ada rekening');
    await page.locator('#qd').click(); await expect(page.locator('#qimg')).toHaveCount(0); await expect(page.locator('#main')).toContainText('Belum ada QRIS');
  });

  test('validasi rekening: nomor harus angka', async ({ page }) => {
    await masuk(page); await tab(page, 'pengaturan'); await page.locator('#ra').click();
    await page.locator('#bk').fill('BCA'); await page.locator('#no').fill('abc'); await page.locator('.ov #ok').click();
    await expect(page.locator('#toast')).toContainText('angka');
  });
});

// ---------------- Pengaturan ----------------
test('ganti nama toko: header ikut berubah dan tampil di struk', async ({ page }) => {
  await masuk(page); await tab(page, 'pengaturan');
  await page.locator('#n').fill('Warung Maju Jaya'); await page.locator('#f').fill('Makasih, datang lagi!'); await page.locator('#sv').click();
  await expect(page.locator('#hn')).toHaveText('Warung Maju Jaya');
  await tab(page, 'transaksi'); await page.locator('#main .card').filter({ hasText: 'TRK-' }).first().click();
  await expect(page.locator('.ov')).toContainText('Warung Maju Jaya'); await expect(page.locator('.ov')).toContainText('Makasih, datang lagi!');
});

test('ukuran kertas tersimpan (58 / 80 mm)', async ({ page }) => {
  await masuk(page); await tab(page, 'pengaturan');
  await expect(page.locator('.chip.on[data-w="58"]')).toBeVisible();
  await page.locator('[data-w="80"]').click(); await expect(page.locator('.chip.on[data-w="80"]')).toBeVisible(); await expect(page.locator('#toast')).toContainText('80 mm');
  await tab(page, 'dashboard'); await tab(page, 'pengaturan'); await expect(page.locator('.chip.on[data-w="80"]')).toBeVisible();
});

test('struk web (non-Android) tetap memakai dialog cetak browser', async ({ page }) => {
  await masuk(page); await page.addInitScript(() => {}); await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
  await tab(page, 'transaksi'); await page.locator('#main .card').filter({ hasText: 'TRK-' }).first().click();
  await page.getByRole('button', { name: 'Cetak Struk' }).click(); expect(await page.evaluate(() => window.__printed)).toBe(1);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Unduh PDF' }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^struk-TRK-\d+\.pdf$/);
});

// ---------------- Akun & hak akses ----------------
test.describe('Akun dan hak akses', () => {
  test('admin melihat semua akun; akun sendiri tidak punya tombol ubah akses/nonaktif', async ({ page }) => {
    await masuk(page); await tab(page, 'akun');
    await expect(page.locator('#ul .card')).toHaveCount(4);
    const diri = page.locator('#ul .card', { hasText: 'Admin Demo' });
    await expect(diri).toContainText('(kamu)'); await expect(diri.locator('[data-act]')).toHaveCount(0);
    await expect(page.locator('#ul .card', { hasText: 'Siti Baru' })).toContainText('Nonaktif');
  });

  test('atur akses: pilih peran awal, ubah izin per fitur (otomatis jadi Custom), simpan', async ({ page }) => {
    await masuk(page); await tab(page, 'akun');
    await page.locator('#ul .card', { hasText: 'Kasir Budi' }).locator('[data-act="akses"]').click();
    await expect(page.locator('#ae-role')).toHaveValue('kasir');
    await expect(page.locator('input[data-k="transaksi.buat"]')).toBeChecked(); await expect(page.locator('input[data-k="laporan.lihat"]')).not.toBeChecked();
    await page.locator('input[data-k="laporan.lihat"]').check(); await expect(page.locator('#ae-role')).toHaveValue('custom');
    await page.locator('input[data-k="laporan.unduh"]').check();
    await page.locator('input[data-k="barang.edit"]').check(); await expect(page.locator('input[data-k="barang.lihat"]')).toBeChecked();   // Edit otomatis menyertakan Lihat
    await page.locator('.ov #ok').click(); await expect(page.locator('#toast')).toContainText('Hak akses disimpan');
    const budi = page.locator('#ul .card', { hasText: 'Kasir Budi' }); await expect(budi).toContainText('Peran: Custom'); await expect(budi).toContainText('8 izin');
    // template Petugas Stok
    await budi.locator('[data-act="akses"]').click(); await page.locator('#ae-role').selectOption('gudang');
    await expect(page.locator('input[data-k="stok.tambah"]')).toBeChecked(); await expect(page.locator('input[data-k="transaksi.buat"]')).not.toBeChecked();
    await page.locator('.ov #ok').click(); await expect(page.locator('#ul .card', { hasText: 'Kasir Budi' })).toContainText('Petugas Stok');
    // admin: semua izin & kotak terkunci
    await page.locator('#ul .card', { hasText: 'Kasir Budi' }).locator('[data-act="akses"]').click(); await page.locator('#ae-role').selectOption('admin');
    await expect(page.locator('input[data-k="akun.edit"]')).toBeDisabled(); await expect(page.locator('input[data-k="akun.edit"]')).toBeChecked(); await page.locator('.ov #x').click();
  });

  test('aktifkan / nonaktifkan akun, ubah nama', async ({ page }) => {
    await masuk(page); await tab(page, 'akun');
    await page.locator('#ul .card', { hasText: 'Siti Baru' }).locator('[data-act="aktif"]').click(); await expect(page.locator('#ul .card', { hasText: 'Siti Baru' })).toContainText('Aktif');
    await page.locator('#ul .card', { hasText: 'Kasir Budi' }).locator('[data-act="aktif"]').click(); await expect(page.locator('#ul .card', { hasText: 'Kasir Budi' })).toContainText('Nonaktif');
    await page.locator('#ul .card', { hasText: 'Kasir Budi' }).locator('[data-act="nama"]').click(); await page.locator('#nm').fill('Budi Santoso'); await page.locator('.ov #ok').click();
    await expect(page.locator('#ul')).toContainText('Budi Santoso');
  });

  test('tambah akun baru langsung aktif dengan izin yang dipilih; email kembar ditolak; validasi input', async ({ page }) => {
    await masuk(page); await tab(page, 'akun'); await page.locator('#au').click();
    await page.locator('#nm').fill('Dewi'); await page.locator('#em').fill('dewi@toko.com'); await page.locator('#pw').fill('1234567'); await page.locator('.ov #ok').click();
    await expect(page.locator('#toast')).toContainText('minimal 8');
    await page.locator('#ae-role').selectOption('gudang'); await page.locator('#pw').fill('rahasia1'); await page.locator('.ov #ok').click();
    await expect(page.locator('#ul .card')).toHaveCount(5); const dewi = page.locator('#ul .card', { hasText: 'Dewi' }); await expect(dewi).toContainText('Aktif'); await expect(dewi).toContainText('Petugas Stok');
    await page.locator('#au').click(); await page.locator('#nm').fill('Dewi 2'); await page.locator('#em').fill('Dewi@Toko.com'); await page.locator('#pw').fill('rahasia1'); await page.locator('.ov #ok').click();
    await expect(page.locator('#toast')).toContainText('sudah terdaftar');
  });

  test('kasir hanya melihat menu sesuai izin dan tidak ada tombol Label/Edit', async ({ page }) => {
    await masuk(page, 'kasir');
    for (const t of ['hpp', 'akun', 'pengaturan', 'laporan', 'audit']) await expect(page.locator(`nav button[data-t="${t}"]`)).toHaveCount(0);
    for (const t of ['kasir', 'barang', 'transaksi']) await expect(page.locator(`nav button[data-t="${t}"]`)).toHaveCount(1);
    await tab(page, 'barang'); for (const a of ['label', 'edit', 'stock', 'tog']) await expect(page.locator(`[data-act="${a}"]`)).toHaveCount(0);
    await expect(page.locator('#add')).toHaveCount(0); await expect(page.locator('#list')).not.toContainText('Modal');
  });

  test('petugas stok (gudang): tidak ada Kasir/Transaksi/Laporan, boleh tambah & koreksi stok, tidak melihat modal/laba', async ({ page }) => {
    await masuk(page, 'gudang');
    for (const t of ['kasir', 'transaksi', 'laporan', 'hpp', 'akun', 'pengaturan']) await expect(page.locator(`nav button[data-t="${t}"]`)).toHaveCount(0);
    await tab(page, 'dashboard'); await expect(page.getByText('Status stok')).toBeVisible(); await expect(page.getByText('Total Penjualan')).toHaveCount(0); await expect(page.getByText('Modal Barang Terjual')).toHaveCount(0);   // tanpa izin penjualan: tidak ada omzet await expect(page.getByText('Laba Kotor', { exact: true })).toHaveCount(0);
    await tab(page, 'barang'); await page.locator('#q').fill('Teh Botol'); await expect(page.locator('#list .card')).toHaveCount(1);
    await expect(page.locator('[data-act="edit"]')).toHaveCount(0); await expect(page.locator('#list')).not.toContainText('Modal');
    await page.locator('[data-act="stock"]').click(); await page.locator('#in').fill('10'); await page.locator('.ov #ok').click(); await expect(page.locator('#list')).toContainText('Sisa 70');
  });

  test('akun custom hanya dengan izin "Ubah harga jual": bisa ubah harga, tidak bisa edit data lain', async ({ page }) => {
    await page.goto('/demo-lama.html?role=custom&perms=barang.lihat,harga.ubah_jual'); await expect(page.locator('nav')).toBeVisible({ timeout: 10_000 });
    await tab(page, 'barang'); await page.locator('#q').fill('Teh Botol'); await expect(page.locator('#list .card')).toHaveCount(1);
    await expect(page.locator('[data-act="edit"]')).toHaveCount(0); await page.locator('[data-act="harga"]').click();
    await page.locator('#hj').fill('5500'); await page.locator('.ov #ok').click(); await expect(page.locator('#toast')).toContainText('Harga jual diperbarui'); await expect(page.locator('#list')).toContainText('Rp5.500');
  });
});

test.describe('Pembatalan transaksi dan audit', () => {
  test('batalkan transaksi: alasan wajib, stok kembali, tidak dihitung di dashboard, tercatat di audit', async ({ page }) => {
    await masuk(page); await bukaToko(page); await tambah(page, 'Teh Botol', 3);
    await page.locator('#pay').click(); await page.locator('.chip', { hasText: 'Uang pas' }).click(); await page.locator('#go').click(); await page.locator('.ov #ok').click();
    await tab(page, 'barang'); await page.locator('#q').fill('Teh Botol'); await expect(page.locator('#list .card')).toHaveCount(1); await expect(page.locator('#list .card')).toContainText('Sisa 57');
    await tab(page, 'transaksi'); await page.locator('#main .card').filter({ hasText: 'TRK-' }).first().click();
    await page.locator('#bt').click(); await page.locator('#ok2').click(); await expect(page.locator('#toast')).toContainText('Alasan wajib');
    await page.locator('#al').fill('salah input'); await page.locator('#ok2').click(); await expect(page.locator('#toast')).toContainText('dibatalkan');
    await expect(page.locator('#main .card').filter({ hasText: 'TRK-' }).first()).toContainText('Batal');
    await tab(page, 'barang'); await page.locator('#q').fill('Teh Botol'); await expect(page.locator('#list .card')).toHaveCount(1); await expect(page.locator('#list .card')).toContainText('Sisa 60');
    await tab(page, 'audit'); await expect(page.locator('#main')).toContainText('Batalkan transaksi'); await expect(page.locator('#main')).toContainText('salah input');
  });

  test('transaksi yang sudah batal tidak bisa dibatalkan lagi dan tidak bisa dicetak ulang', async ({ page }) => {
    await masuk(page); await bukaToko(page); await tambah(page, 'Teh Botol', 1);
    await page.locator('#pay').click(); await page.locator('.chip', { hasText: 'Uang pas' }).click(); await page.locator('#go').click(); await page.locator('.ov #ok').click();
    await tab(page, 'transaksi'); await page.locator('#main .card').filter({ hasText: 'TRK-' }).first().click(); await page.locator('#bt').click(); await page.locator('#al').fill('uji batal'); await page.locator('#ok2').click();
    await page.locator('#main .card').filter({ hasText: 'TRK-' }).first().click();
    await expect(page.locator('.ov')).toContainText('DIBATALKAN'); await expect(page.locator('#bt')).toHaveCount(0); await expect(page.locator('#pt')).toHaveCount(0);
  });

  test('audit mencatat perubahan harga jual, stok, dan pengaturan toko; filter bekerja', async ({ page }) => {
    await masuk(page); await tab(page, 'barang'); await page.locator('#q').fill('Teh Botol'); await expect(page.locator('#list .card')).toHaveCount(1);
    await page.locator('[data-act="edit"]').click(); await page.locator('#jual').fill('5200'); await page.locator('.ov #ok').click();
    await page.locator('[data-act="stock"]').click(); await page.locator('#in').fill('4'); await page.locator('.ov #ok').click();
    await tab(page, 'pengaturan'); await page.locator('#n').fill('Toko Audit'); await page.locator('#sv').click();
    await tab(page, 'audit'); await expect(page.locator('#main')).toContainText('Ubah harga jual'); await expect(page.locator('#main')).toContainText('Tambah stok'); await expect(page.locator('#main')).toContainText('Ubah pengaturan toko');
    await page.locator('[data-f]', { hasText: 'Stok' }).click(); await expect(page.locator('#main')).toContainText('Tambah stok'); await expect(page.locator('#main')).not.toContainText('Ubah harga jual');
  });

  test('menu Audit hanya untuk yang berizin; kasir tidak melihatnya', async ({ page }) => {
    await masuk(page, 'kasir'); await expect(page.locator('nav button[data-t="audit"]')).toHaveCount(0);
  });
});

test.describe('Laporan custom A4', () => {
  test('pratinjau ringkasan otomatis; pilih Transaksi, sembunyikan kolom, landscape, unduh PDF dan CSV', async ({ page }) => {
    await masuk(page); await tab(page, 'laporan');
    await expect(page.locator('#rep')).toContainText('Total omzet'); await expect(page.locator('#rep')).toContainText('halaman');
    await page.locator('[data-j="transaksi"]').click(); await page.locator('[data-p="mingguan"]').click();
    await page.locator('#pv').click(); await expect(page.locator('#rep')).toContainText('TRK-'); await expect(page.locator('#rep th', { hasText: 'Kasir' })).toBeVisible();
    await page.locator('input[data-c="kasir"]').uncheck(); await page.locator('#fo').selectOption('landscape'); await page.locator('#pv').click();
    await expect(page.locator('#rep th', { hasText: 'Kasir' })).toHaveCount(0); await expect(page.locator('#rep')).toContainText('landscape'); await expect(page.locator('#rep')).toContainText('TOTAL');
    const [pdf] = await Promise.all([page.waitForEvent('download'), page.locator('#pdf').click()]); expect(pdf.suggestedFilename()).toMatch(/^laporan-transaksi-.*\.pdf$/);
    const [csv] = await Promise.all([page.waitForEvent('download'), page.locator('#csv').click()]); expect(csv.suggestedFilename()).toMatch(/^laporan-transaksi-.*\.csv$/);
  });

  test('filter produk dan kategori; laporan produk & stok; header toko ikut identitas toko', async ({ page }) => {
    await masuk(page); await tab(page, 'laporan');
    await page.locator('[data-j="produk"]').click(); await page.locator('[data-p="bulanan"]').click(); await page.locator('#fc').selectOption({ label: 'Minuman' }); await page.locator('#pv').click();
    await expect(page.locator('#rep')).toContainText('Teh Botol'); await expect(page.locator('#rep')).not.toContainText('Beras Premium');
    await page.locator('[data-j="stok"]').click(); await page.locator('#fp').selectOption({ label: 'Kopi Sachet' }); await page.locator('#pv').click();
    await expect(page.locator('#rep')).toContainText('Kopi Sachet'); await expect(page.locator('#rep')).toContainText('Toko Berkah (Demo)'); await expect(page.locator('#rep')).toContainText('Jl. Contoh No. 1');
  });

  test('laporan tanpa izin modal: kolom laba/modal tidak tersedia; tanpa izin unduh: hanya pratinjau', async ({ page }) => {
    await page.goto('/demo-lama.html?role=custom&perms=laporan.lihat,barang.lihat,transaksi.lihat'); await expect(page.locator('nav')).toBeVisible({ timeout: 10_000 }); await tab(page, 'laporan');
    await page.locator('[data-j="produk"]').click(); await expect(page.locator('input[data-c="laba"]')).toHaveCount(0); await expect(page.locator('input[data-c="modal"]')).toHaveCount(0);
    await expect(page.locator('#pdf')).toHaveCount(0); await expect(page.locator('#csv')).toHaveCount(0); await expect(page.locator('#main')).toContainText('hanya bisa melihat pratinjau');
    await page.locator('#pv').click(); await expect(page.locator('#rep')).toBeVisible();
  });

  test('deskripsi toko tersimpan dan tampil di header laporan', async ({ page }) => {
    await masuk(page); await tab(page, 'pengaturan'); await page.locator('#ds').fill('Warung kelontong dan minuman racikan'); await page.locator('#sv').click();
    await tab(page, 'laporan'); await expect(page.locator('#rep')).toContainText('Warung kelontong dan minuman racikan');
  });

  test('Pengaturan: akun tanpa izin edit hanya bisa melihat', async ({ page }) => {
    await page.goto('/demo-lama.html?role=custom&perms=toko.lihat'); await expect(page.locator('nav')).toBeVisible({ timeout: 10_000 }); await tab(page, 'pengaturan');
    await expect(page.locator('#main')).toContainText('hanya bisa melihat pengaturan'); await expect(page.locator('#sv')).toBeHidden(); await expect(page.locator('#n')).toBeDisabled();
  });
});

test.describe('HPP', () => {
  async function tambahBahan(page, nama, satuan, harga) {
    await page.locator('#ba').click(); await page.locator('#nm').fill(nama); await page.locator('#st').fill(satuan); await page.locator('#hg').fill(String(harga)); await page.locator('.ov #ok').click();
    await expect(page.locator('#bl')).toContainText(nama);
  }

  test('CRUD bahan + hitung harga dari kemasan', async ({ page }) => {
    await masuk(page); await tab(page, 'hpp');
    await expect(page.locator('#bl')).toContainText('Belum ada bahan');
    await tambahBahan(page, 'Kopi bubuk', 'gram', 200);
    await page.locator('#ba').click(); await page.locator('#nm').fill('Susu cair'); await page.locator('#st').fill('ml');
    await page.locator('#kh').fill('20000'); await page.locator('#ki').fill('1000'); await page.locator('#hh').click(); await expect(page.locator('#hg')).toHaveValue('20');
    await page.locator('.ov #ok').click(); await expect(page.locator('#bl')).toContainText('Rp20 / ml');
    await page.locator('[data-be]').first().click(); await page.locator('#hg').fill('250'); await page.locator('.ov #ok').click(); await expect(page.locator('#bl')).toContainText('Rp250 / gram');
    await page.locator('#hq').fill('susu'); await expect(page.locator('#bl .card')).toHaveCount(1);
    await page.locator('#hq').fill(''); await page.locator('#ba').click(); await page.locator('#nm').fill('KOPI BUBUK'); await page.locator('#hg').fill('1'); await page.locator('.ov #ok').click();
    await expect(page.locator('#toast')).toContainText('sudah ada');
  });

  const stokBahan = async (page, nama, jumlah) => {
    await page.locator('[data-s="bahan"]').click(); await page.locator('#bl .card', { hasText: nama }).locator('[data-bs]').click();
    await page.locator('#n').fill(String(jumlah)); await page.locator('.ov #ok').click(); await expect(page.locator('#toast')).toContainText('Stok bahan bertambah');
  };

  test('bahan takaran: stok awal, tambah stok, koreksi stok', async ({ page }) => {
    await masuk(page); await tab(page, 'hpp');
    await page.locator('#ba').click(); await page.locator('#nm').fill('Gula'); await page.locator('#st').fill('gram'); await page.locator('#hg').fill('16'); await page.locator('#sa').fill('500'); await page.locator('#sm').fill('100'); await page.locator('.ov #ok').click();
    const kartu = page.locator('#bl .card', { hasText: 'Gula' }); await expect(kartu).toContainText('500 gram');
    await kartu.locator('[data-bs]').click(); await page.locator('#n').fill('250'); await page.locator('.ov #ok').click(); await expect(page.locator('#bl .card', { hasText: 'Gula' })).toContainText('750 gram');
    await page.locator('#bl .card', { hasText: 'Gula' }).locator('[data-bk]').click(); await page.locator('#n').fill('80'); await page.locator('.ov #ok').click();
    await expect(page.locator('#bl .card', { hasText: 'Gula' })).toContainText('menipis'); // 80 <= batas 100
  });

  test('rakitan: modal asli & patokan harga, buat produk jualan, harga jual sinkron dengan Barang', async ({ page }) => {
    await masuk(page); await tab(page, 'hpp');
    await tambahBahan(page, 'Kopi bubuk', 'gram', 200); await tambahBahan(page, 'Susu cair', 'ml', 20); await tambahBahan(page, 'Gula', 'gram', 15);
    await page.locator('[data-s="rakitan"]').click(); await page.locator('#ra').click();
    await page.locator('#nm').fill('Kopi Susu Gelas'); await page.locator('#bl').fill('1500');
    await page.locator('[data-i="0"]').selectOption({ label: 'Kopi bubuk (Rp200/gram)' }); await page.locator('[data-j="0"]').fill('10');
    await page.locator('#ab').click(); await page.locator('[data-i="1"]').selectOption({ label: 'Susu cair (Rp20/ml)' }); await page.locator('[data-j="1"]').fill('150');
    await page.locator('#ab').click(); await page.locator('[data-i="2"]').selectOption({ label: 'Gula (Rp15/gram)' }); await page.locator('[data-j="2"]').fill('20');
    await expect(page.locator('#sm')).toContainText('Modal asli'); await expect(page.locator('#sm')).toContainText('Rp6.800'); await expect(page.locator('#sm')).toContainText('Patokan harga');
    await page.locator('.ov #ok').click();
    const kartu = page.locator('#rl .card', { hasText: 'Kopi Susu Gelas' });
    await expect(kartu).toContainText('Rp6.800'); await expect(kartu).toContainText('3 bahan takaran'); await expect(kartu).toContainText('Belum jadi produk');

    await kartu.locator('[data-rn]').click(); await page.locator('#hj').fill('9000'); await page.locator('.ov #ok').click(); await expect(page.locator('#toast')).toContainText('siap dijual');
    const k2 = page.locator('#rl .card', { hasText: 'Kopi Susu Gelas' }); await expect(k2).toContainText('Produk Kasir'); await expect(k2).toContainText('Rp9.000'); await expect(k2).toContainText('Rp2.200'); // laba kotor 9000-6800
    await tab(page, 'barang'); await page.locator('#q').fill('Kopi Susu'); await expect(page.locator('#list .card')).toHaveCount(1); await expect(page.locator('#list .card')).toContainText('Rp9.000'); await expect(page.locator('#list .card')).toContainText('Rakitan');

    await tab(page, 'hpp'); await page.locator('[data-s="rakitan"]').click(); await page.locator('[data-rj]').click(); await page.locator('#n').fill('6000'); await page.locator('.ov #ok').click(); // di bawah modal: dialog konfirmasi diterima otomatis
    await expect(page.locator('#rl .card', { hasText: 'Kopi Susu Gelas' })).toContainText('di bawah modal');

    await page.locator('[data-s="bahan"]').click(); await page.locator('#bl .card', { hasText: 'Kopi bubuk' }).locator('[data-be]').click();
    await page.locator('#hg').fill('250'); await page.locator('.ov #ok').click();
    await page.locator('[data-s="rakitan"]').click(); await expect(page.locator('#rl .card', { hasText: 'Kopi Susu Gelas' })).toContainText('Rp7.300');
    await expect(page.locator('#rall')).toBeVisible(); await page.locator('#rall').click(); await expect(page.locator('#rall')).toHaveCount(0);
  });

  test('resep campuran: barang toko utuh + bahan takaran; menjual rakitan mengurangi kedua stok', async ({ page }) => {
    await masuk(page); await tab(page, 'hpp');
    await tambahBahan(page, 'Gula', 'gram', 16); await stokBahan(page, 'Gula', 1000);
    await page.locator('[data-s="rakitan"]').click(); await page.locator('#ra').click(); await page.locator('#nm').fill('Kopi Manis');
    await page.locator('[data-k="0"]').selectOption('p'); await page.locator('[data-i="0"]').selectOption({ label: 'Kopi Sachet (modal Rp1.200 · jual Rp2.000)' }); await page.locator('[data-j="0"]').fill('1');
    await page.locator('#ab').click(); await page.locator('[data-i="1"]').selectOption({ label: 'Gula (Rp16/gram)' }); await page.locator('[data-j="1"]').fill('15');
    await expect(page.locator('#sm')).toContainText('Rp1.440'); await expect(page.locator('#sm')).toContainText('Rp2.240'); // modal asli 1200+240, patokan 2000+240
    await page.locator('.ov #ok').click();
    await page.locator('#rl .card', { hasText: 'Kopi Manis' }).locator('[data-rn]').click(); await page.locator('#hj').fill('5000'); await page.locator('.ov #ok').click(); await expect(page.locator('#toast')).toContainText('siap dijual');

    await bukaToko(page); await cariBarangKasir(page, 'Kopi Manis'); await expect(page.locator('#list')).toContainText('Dibuat saat dipesan');
    await page.locator('#list [data-a="inc"]').click(); await page.locator('#list [data-a="inc"]').click();
    await page.locator('#pay').click(); await page.locator('#b').fill('10000'); await page.locator('#go').click();
    await expect(page.getByRole('heading', { name: 'Transaksi berhasil' })).toBeVisible(); await page.locator('.ov #ok').click();

    await tab(page, 'hpp'); await page.locator('[data-s="bahan"]').click(); await expect(page.locator('#bl .card', { hasText: 'Gula' })).toContainText('970 gram'); // 1000 - 2x15
    await tab(page, 'barang'); await page.locator('#q').fill('Kopi Sachet'); await expect(page.locator('#list .card')).toHaveCount(1); await expect(page.locator('#list .card')).toContainText('Sisa 148'); // 150 - 2
    await tab(page, 'dashboard'); await expect(page.getByText('Modal Barang Terjual')).toBeVisible(); await expect(page.getByText('Laba Kotor', { exact: true })).toBeVisible(); await expect(page.getByText('Margin Laba Kotor', { exact: true })).toBeVisible();
  });

  test('ubah rakitan (hapus satu bahan) dan hapus rakitan; bahan terpakai tidak bisa dihapus', async ({ page }) => {
    await masuk(page); await tab(page, 'hpp');
    await tambahBahan(page, 'Tepung', 'gram', 10); await tambahBahan(page, 'Telur', 'butir', 2000);
    await page.locator('[data-s="rakitan"]').click(); await page.locator('#ra').click(); await page.locator('#nm').fill('Kue'); await page.locator('#hs').fill('10');
    await page.locator('[data-i="0"]').selectOption({ label: 'Telur (Rp2.000/butir)' }); await page.locator('[data-j="0"]').fill('2');
    await page.locator('#ab').click(); await page.locator('[data-i="1"]').selectOption({ label: 'Tepung (Rp10/gram)' }); await page.locator('[data-j="1"]').fill('500');
    await expect(page.locator('#sm')).toContainText('Rp900'); await page.locator('.ov #ok').click();
    await expect(page.locator('#rl .card', { hasText: 'Kue' })).toContainText('Rp900');

    await page.locator('[data-re]').click(); await page.locator('[data-d="1"]').click(); await expect(page.locator('#sm')).toContainText('Rp400'); await page.locator('.ov #ok').click();
    await expect(page.locator('#rl .card', { hasText: 'Kue' })).toContainText('1 bahan takaran'); await expect(page.locator('#rl .card', { hasText: 'Kue' })).toContainText('Rp400');

    await page.locator('[data-s="bahan"]').click(); await page.locator('#bl .card', { hasText: 'Telur' }).locator('[data-bd]').click();
    await expect(page.locator('#toast')).toContainText('masih dipakai'); await expect(page.locator('#bl')).toContainText('Telur');
    await page.locator('#bl .card', { hasText: 'Tepung' }).locator('[data-bd]').click(); await expect(page.locator('#bl')).not.toContainText('Tepung'); // tidak dipakai lagi

    await page.locator('[data-s="rakitan"]').click(); await page.locator('[data-rd]').click(); await expect(page.locator('#rl')).toContainText('Belum ada rakitan');
    await page.locator('[data-s="bahan"]').click(); await page.locator('#bl [data-bd]').click(); await expect(page.locator('#bl')).toContainText('Belum ada bahan');
  });

  test('validasi rakitan: butuh komponen & jumlah; barang toko boleh pecahan (min 0,0001); hubungkan produk lama', async ({ page }) => {
    await masuk(page); await tab(page, 'hpp');
    await page.locator('[data-s="rakitan"]').click(); await page.locator('#ra').click(); await page.locator('#nm').fill('A'); await page.locator('.ov #ok').click();
    await expect(page.locator('#toast')).toContainText('minimal 1 komponen');
    await page.locator('[data-k="0"]').selectOption('p'); await page.locator('[data-i="0"]').selectOption({ label: 'Kopi Sachet (modal Rp1.200 · jual Rp2.000)' });
    await page.locator('[data-j="0"]').fill('0.00001'); await page.locator('.ov #ok').click(); await expect(page.locator('#toast')).toContainText('minimal 0,0001');
    await page.locator('[data-j="0"]').fill('0.75'); await page.locator('.ov #ok').click();
    await expect(page.locator('#rl')).toContainText('1 barang toko');

    await page.locator('#rl .card', { hasText: 'A' }).locator('[data-rh]').click();
    await expect(page.locator('#pp option', { hasText: 'Kopi Sachet' })).toHaveCount(0); // sudah jadi komponen resep
    await page.locator('#pp').selectOption({ label: 'Teh Botol 450ml (jual Rp5.000)' }); await page.locator('.ov #ok').click();
    await expect(page.locator('#rl .card', { hasText: 'A' })).toContainText('Teh Botol 450ml');
  });
});

// ---------------- Barcode batang ----------------
test.describe('Barcode batang', () => {
  test('form barang: tidak ada tombol dadu; barcode EAN-13 diisi manual tergambar & bisa disimpan', async ({ page }) => {
    await masuk(page); await tab(page, 'barang'); await page.locator('#add').click();
    await expect(page.locator('#gb')).toHaveCount(0); await expect(page.locator('#sb')).toBeVisible(); // hanya tombol scan, tanpa generate acak
    const kode = '8991001000149'; await page.locator('#bc').fill(kode);
    await expect(page.locator('#bcv')).toBeVisible();
    expect(await page.locator('#bcv').evaluate(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let hitam = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 80 && d[i + 3] > 200) hitam++; return hitam; })).toBeGreaterThan(500); // batang benar-benar tergambar
    await page.locator('#nama').fill('Permen Tes'); await page.locator('#beli').fill('500'); await page.locator('#jual').fill('1000'); await page.locator('.ov #ok').click();
    await page.locator('#q').fill(kode); await expect(page.locator('#list')).toContainText('Permen Tes');
  });

  test('barang tanpa barcode tetap bisa disimpan dan dicari lewat nama/SKU', async ({ page }) => {
    await masuk(page); await tab(page, 'barang'); await page.locator('#add').click();
    await page.locator('#nama').fill('Kerupuk Curah'); await page.locator('#sku').fill('KRP-777'); await page.locator('#beli').fill('300'); await page.locator('#jual').fill('500'); await page.locator('.ov #ok').click();
    await page.locator('#q').fill('KRP-777'); await expect(page.locator('#list')).toContainText('Kerupuk Curah');
  });

  test('kasir: ketik/scan barcode lalu Enter langsung memasukkan barang ke keranjang', async ({ page }) => {
    await masuk(page); await bukaToko(page);
    await page.locator('#q').fill('8991001000042'); await page.locator('#q').press('Enter'); // Teh Botol (scanner USB/Bluetooth = mengetik + Enter)
    await expect(page.locator('#toast')).toContainText('Ditambahkan: Teh Botol 450ml'); await expect(page.locator('#cart')).toContainText('1 barang (1 item)');
    await expect(page.locator('#q')).toHaveValue('');
    await page.locator('#q').fill('8991001000042'); await page.locator('#q').press('Enter'); await expect(page.locator('#cart')).toContainText('2 item');
    await page.locator('#q').fill('0000000000000'); await page.locator('#q').press('Enter'); await expect(page.locator('#toast')).toContainText('tidak ditemukan');
    await page.locator('#q').fill('Kopi Sachet'); await page.locator('#q').press('Enter'); await expect(page.locator('#cart')).toContainText('3 item'); // satu hasil pencarian + Enter
  });

  test('label: barang tanpa barcode diarahkan mengisi barcode; label PDF A4 diunduh', async ({ page }) => {
    await masuk(page); await tab(page, 'barang'); await page.locator('#q').fill('Telur Ayam'); await expect(page.locator('#list .card')).toHaveCount(1); // Telur tidak punya barcode
    await page.locator('[data-act="label"]').click(); await expect(page.locator('.ov')).toContainText('belum punya barcode'); await expect(page.locator('#gen')).toHaveCount(0); await page.locator('.ov #x').click();
    await page.locator('#q').fill('Teh Botol'); await expect(page.locator('#list .card')).toHaveCount(1); await expect(page.locator('#list .card')).toContainText('Teh Botol');
    await page.locator('[data-act="label"]').click(); await expect(page.locator('#cv')).toBeVisible();
    await page.locator('#qt').fill('9');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#pdf').click()]);
    expect(dl.suggestedFilename()).toMatch(/^label-.*\.pdf$/);
    const buf = await require('fs').promises.readFile(await dl.path()); expect(buf.subarray(0, 4).toString()).toBe('%PDF');
  });
});

// ---------------- Full online ----------------
test.describe('Mode full online', () => {
  test('tanpa internet: bayar ditolak dengan pesan jelas, keranjang aman, tidak ada antrean offline', async ({ page, context }) => {
    await masuk(page); await bukaToko(page); await tambah(page, 'Teh Botol', 2); await page.locator('#pay').click();
    await page.locator('.chip', { hasText: 'Uang pas' }).click();
    await context.setOffline(true);
    await page.locator('#go').click();
    await expect(page.locator('#toast')).toContainText('Tidak ada koneksi internet');
    await expect(page.getByRole('heading', { name: 'Transaksi berhasil' })).toHaveCount(0); await expect(page.locator('.ov .ci')).toHaveCount(1);
    expect(await page.evaluate(() => localStorage.getItem('kasirku_q'))).toBeNull();
    await context.setOffline(false);
    await page.locator('#go').click(); await expect(page.getByRole('heading', { name: 'Transaksi berhasil' })).toBeVisible();
  });

  test('profil tidak menampilkan antrean offline & splash menyebut mode online', async ({ page }) => {
    await page.goto('/demo-lama.html'); await expect(page.locator('#sp')).toHaveText('Mode Online');
    await expect(page.locator('nav')).toBeVisible({ timeout: 10_000 }); await tab(page, 'profil');
    await expect(page.locator('#main')).not.toContainText('offline menunggu'); await expect(page.locator('#sy')).toHaveCount(0);
  });
});
