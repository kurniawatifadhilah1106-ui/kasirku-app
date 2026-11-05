// Tes "black-box": robot memakai aplikasi seperti pengguna sungguhan di demo.html
// (data contoh bawaan, tanpa Supabase). Tidak peduli isi kode, hanya tampilan & hasilnya.
const { test, expect } = require('@playwright/test');

// Data contoh di demo.js: Teh Botol 450ml = Rp5.000 (stok 60), Gula Pasir 1kg = stok 3.
async function masuk(page, role = '') {
  await page.goto('/demo.html' + (role ? `?role=${role}` : ''));
  await expect(page.locator('nav')).toBeVisible({ timeout: 10_000 }); // splash ~1 detik
}
const tab = (page, nama) => page.locator(`nav button[data-t="${nama}"]`).click();

// Pencarian punya jeda 400 ms; tunggu sampai hasilnya tinggal 1 barang.
async function cariBarangKasir(page, nama) {
  await page.locator('#q').fill(nama);
  await expect(page.locator('#list .card')).toHaveCount(1);
}

async function bukaToko(page) {
  await tab(page, 'kasir');
  await page.getByRole('button', { name: 'Buka toko' }).click();
  await page.locator('.ov #ok').click(); // kas awal 0
  await expect(page.getByText('Tutup toko')).toBeVisible();
}

test('dashboard tampil setelah splash', async ({ page }) => {
  await masuk(page);
  await tab(page, 'dashboard');
  await expect(page.getByRole('heading', { name: 'Hari ini' })).toBeVisible();
  await expect(page.getByText('Status stok')).toBeVisible();
});

test('kasir: buka toko, jual 2 teh, bayar tunai, kembalian benar', async ({ page }) => {
  await masuk(page);
  await bukaToko(page);
  await cariBarangKasir(page, 'Teh Botol');
  await page.locator('#list [data-a="inc"]').click();
  await page.locator('#list [data-a="inc"]').click();
  await expect(page.locator('#cart')).toContainText('Rp10.000');
  await page.locator('#pay').click();
  await page.locator('#b').fill('20000');
  await expect(page.getByText('Kembalian: Rp10.000')).toBeVisible();
  await page.locator('#go').click();
  await expect(page.getByRole('heading', { name: 'Transaksi berhasil' })).toBeVisible();
  await page.locator('.ov #ok').click();
});

test('kasir: uang kurang -> tombol bayar mati', async ({ page }) => {
  await masuk(page);
  await bukaToko(page);
  await cariBarangKasir(page, 'Teh Botol');
  await page.locator('#list [data-a="inc"]').click();
  await page.locator('#pay').click();
  await page.locator('#b').fill('1000');
  await expect(page.getByText('Uang kurang Rp4.000')).toBeVisible();
  await expect(page.locator('#go')).toBeDisabled();
});

test('kasir: tidak bisa melebihi stok', async ({ page }) => {
  await masuk(page);
  await bukaToko(page);
  await cariBarangKasir(page, 'Gula Pasir');
  for (let i = 0; i < 4; i++) await page.locator('#list [data-a="inc"]').click();
  await expect(page.locator('#toast')).toContainText('tersisa 3');
});

test('stok berkurang & transaksi tercatat setelah penjualan', async ({ page }) => {
  await masuk(page);
  await bukaToko(page);
  await cariBarangKasir(page, 'Teh Botol');
  await page.locator('#list [data-a="inc"]').click();
  await page.locator('#list [data-a="inc"]').click();
  await page.locator('#pay').click();
  await page.locator('.chip', { hasText: 'Uang pas' }).click();
  await page.locator('#go').click();
  await expect(page.getByRole('heading', { name: 'Transaksi berhasil' })).toBeVisible();
  const kode = (await page.locator('.ov .kv').first().innerText()).match(/TRK-\d+/)[0];
  await page.locator('.ov #ok').click();

  await tab(page, 'barang'); // stok awal 60 -> 58
  await page.locator('#q').fill('Teh Botol');
  await expect(page.locator('#list')).toContainText('Sisa 58 Botol'); // menunggu hasil filter

  await tab(page, 'transaksi'); // transaksi yang baru dibuat ada di riwayat
  await expect(page.locator('#main .card', { hasText: kode })).toContainText('Rp10.000');
});

test('barang: tambah barang baru muncul di daftar', async ({ page }) => {
  await masuk(page);
  await tab(page, 'barang');
  await page.getByRole('button', { name: '+ Tambah barang baru' }).click();
  await page.locator('#nama').fill('Permen Mint Tes');
  await page.locator('#beli').fill('500');
  await page.locator('#jual').fill('1000');
  await expect(page.getByText('Margin Rp500')).toBeVisible();
  await page.locator('.ov #ok').click();
  await page.locator('#q').fill('Permen Mint');
  await expect(page.locator('#list')).toContainText('Permen Mint Tes');
});

test('laporan: unduh CSV dan PDF', async ({ page }) => {
  await masuk(page);
  await tab(page, 'laporan');
  await expect(page.getByText('Ringkasan').first()).toBeVisible();
  const [csv] = await Promise.all([page.waitForEvent('download'), page.locator('#csv').click()]);
  expect(csv.suggestedFilename()).toMatch(/^laporan-ringkasan-.*\.csv$/);
  const [pdf] = await Promise.all([page.waitForEvent('download'), page.locator('#pdf').click()]);
  expect(pdf.suggestedFilename()).toMatch(/^laporan-ringkasan-.*\.pdf$/);
});

test('peran kasir: tidak ada menu Laporan & Pengaturan', async ({ page }) => {
  await masuk(page, 'kasir');
  await expect(page.locator('nav button[data-t="kasir"]')).toBeVisible();
  await expect(page.locator('nav button[data-t="laporan"]')).toHaveCount(0);
  await expect(page.locator('nav button[data-t="pengaturan"]')).toHaveCount(0);
});

test('riwayat transaksi: buka struk', async ({ page }) => {
  await masuk(page);
  await tab(page, 'transaksi');
  await page.locator('[data-t]').filter({ hasText: 'TRK-' }).first().click();
  await expect(page.getByRole('button', { name: 'Cetak Struk' })).toBeVisible(); await expect(page.getByRole('button', { name: 'Unduh PDF' })).toBeVisible();
});
