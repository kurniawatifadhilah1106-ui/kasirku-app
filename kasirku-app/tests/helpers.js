// Fungsi bantu bersama untuk semua tes.
const { expect } = require('@playwright/test');

async function masuk(page, role = '') {
  await page.goto('/demo-lama.html' + (role ? `?role=${role}` : ''));
  await expect(page.locator('nav')).toBeVisible({ timeout: 10_000 }); // splash ~1 detik
}
const tab = (page, nama) => page.locator(`nav button[data-t="${nama}"]`).click();

// Pencarian punya jeda 400 ms; tunggu sampai hasilnya tinggal 1 barang.
async function cariBarangKasir(page, nama) {
  await page.locator('#q').fill(nama);
  await expect(page.locator('#list .card')).toHaveCount(1);
  await expect(page.locator('#list')).toContainText(nama.split(' ')[0]); // pastikan daftar sudah terfilter (bukan hasil pencarian sebelumnya)
}
async function bukaToko(page) {
  await tab(page, 'kasir');
  await page.getByRole('button', { name: 'Buka toko' }).click();
  await page.locator('.ov #ok').click(); // kas awal 0
  await expect(page.getByText('Tutup toko')).toBeVisible();
}
// Tambah barang (cari lalu +) ke keranjang
async function tambah(page, nama, kali = 1) {
  await cariBarangKasir(page, nama);
  for (let i = 0; i < kali; i++) await page.locator('#list [data-a="inc"]').click();
}
// PNG 200x200 hitam dibuat di browser (untuk uji unggah QRIS)
async function pngBuffer(page) {
  const b64 = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 200; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 200, 200); return c.toDataURL('image/png').split(',')[1]; });
  return Buffer.from(b64, 'base64');
}
module.exports = { masuk, tab, cariBarangKasir, bukaToko, tambah, pngBuffer };
