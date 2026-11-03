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
    const kode = (await page.locator('.ov .kv').first().innerText()).match(/TRK-\d+/)[0];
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
  await page.getByRole('button', { name: 'Cetak struk' }).click(); expect(await page.evaluate(() => window.__printed)).toBe(1);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Bagikan PDF' }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^struk-TRK-\d+\.pdf$/);
});

// ---------------- Akun & hak akses ----------------
test.describe('Akun dan hak akses', () => {
  test('admin melihat semua akun; akun sendiri tidak bisa diturunkan/dinonaktifkan', async ({ page }) => {
    await masuk(page); await tab(page, 'akun');
    await expect(page.locator('#ul .card')).toHaveCount(3);
    const diri = page.locator('#ul .card', { hasText: 'Admin Demo' });
    await expect(diri.locator('[data-act="role"]')).toBeDisabled(); await expect(diri.locator('[data-act="aktif"]')).toBeDisabled();
    await expect(page.locator('#ul .card', { hasText: 'Siti Baru' })).toContainText('Nonaktif');
  });

  test('ubah peran dan status aktif akun lain', async ({ page }) => {
    await masuk(page); await tab(page, 'akun');
    const budi = page.locator('#ul .card', { hasText: 'Kasir Budi' });
    await budi.locator('[data-act="role"]').click(); await expect(page.locator('#ul .card', { hasText: 'Kasir Budi' })).toContainText('Peran: admin');
    await page.locator('#ul .card', { hasText: 'Kasir Budi' }).locator('[data-act="role"]').click(); await expect(page.locator('#ul .card', { hasText: 'Kasir Budi' })).toContainText('Peran: kasir');
    await page.locator('#ul .card', { hasText: 'Siti Baru' }).locator('[data-act="aktif"]').click(); await expect(page.locator('#ul .card', { hasText: 'Siti Baru' })).toContainText('Aktif');
    await page.locator('#ul .card', { hasText: 'Kasir Budi' }).locator('[data-act="aktif"]').click(); await expect(page.locator('#ul .card', { hasText: 'Kasir Budi' })).toContainText('Nonaktif');
  });

  test('ubah nama akun', async ({ page }) => {
    await masuk(page); await tab(page, 'akun');
    await page.locator('#ul .card', { hasText: 'Kasir Budi' }).locator('[data-act="nama"]').click();
    await page.locator('#nm').fill('Budi Santoso'); await page.locator('.ov #ok').click();
    await expect(page.locator('#ul')).toContainText('Budi Santoso');
  });

  test('tambah akun kasir baru langsung aktif; email kembar ditolak; validasi input', async ({ page }) => {
    await masuk(page); await tab(page, 'akun'); await page.locator('#au').click();
    await page.locator('#nm').fill('Dewi'); await page.locator('#em').fill('dewi@toko.com'); await page.locator('#pw').fill('123'); await page.locator('.ov #ok').click();
    await expect(page.locator('#toast')).toContainText('minimal 6');
    await page.locator('#pw').fill('rahasia1'); await page.locator('.ov #ok').click();
    await expect(page.locator('#ul .card')).toHaveCount(4); await expect(page.locator('#ul .card', { hasText: 'Dewi' })).toContainText('Aktif');
    await page.locator('#au').click(); await page.locator('#nm').fill('Dewi 2'); await page.locator('#em').fill('Dewi@Toko.com'); await page.locator('#pw').fill('rahasia1'); await page.locator('.ov #ok').click();
    await expect(page.locator('#toast')).toContainText('sudah terdaftar');
  });

  test('kasir tidak melihat menu admin (HPP, Akun, Pengaturan, Laporan) dan tidak ada tombol Label', async ({ page }) => {
    await masuk(page, 'kasir');
    for (const t of ['hpp', 'akun', 'pengaturan', 'laporan']) await expect(page.locator(`nav button[data-t="${t}"]`)).toHaveCount(0);
    await tab(page, 'barang'); await expect(page.locator('[data-act="label"]')).toHaveCount(0);
  });
});

// ---------------- HPP ----------------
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

  test('rakitan: HPP dihitung, dihubungkan ke produk, diterapkan ke modal, ikut berubah saat harga bahan naik', async ({ page }) => {
    await masuk(page); await tab(page, 'hpp');
    await tambahBahan(page, 'Kopi bubuk', 'gram', 200); await tambahBahan(page, 'Susu cair', 'ml', 20); await tambahBahan(page, 'Gula', 'gram', 15);
    await page.locator('[data-s="rakitan"]').click(); await page.locator('#ra').click();
    await page.locator('#nm').fill('Kopi Susu Gelas'); await page.locator('#pd').selectOption({ label: 'Beras Premium 5kg' }); await page.locator('#bl').fill('1500');
    await page.locator('[data-b="0"]').selectOption({ label: 'Kopi bubuk (Rp200/gram)' }); await page.locator('[data-j="0"]').fill('10');
    await page.locator('#ab').click(); await page.locator('[data-b="1"]').selectOption({ label: 'Susu cair (Rp20/ml)' }); await page.locator('[data-j="1"]').fill('150');
    await page.locator('#ab').click(); await page.locator('[data-b="2"]').selectOption({ label: 'Gula (Rp15/gram)' }); await page.locator('[data-j="2"]').fill('20');
    await expect(page.locator('#sm')).toContainText('Rp6.800'); await expect(page.locator('#sm')).toContainText('margin');
    await page.locator('.ov #ok').click();
    const kartu = page.locator('#rl .card', { hasText: 'Kopi Susu Gelas' });
    await expect(kartu).toContainText('Rp6.800'); await expect(kartu).toContainText('3 bahan'); await expect(kartu).toContainText('Beras Premium 5kg'); await expect(kartu).toContainText('modal tercatat Rp58.000');

    await kartu.locator('[data-ra]').click(); await expect(page.locator('#toast')).toContainText('Rp6.800');
    await expect(page.locator('#rl .card', { hasText: 'Kopi Susu Gelas' }).locator('[data-ra]')).toHaveCount(0);
    await tab(page, 'barang'); await page.locator('#q').fill('Beras'); await expect(page.locator('#list .card')).toHaveCount(1); await expect(page.locator('#list .card')).toContainText('Rp6.800');

    await tab(page, 'hpp'); await page.locator('[data-s="bahan"]').click(); await page.locator('#bl .card', { hasText: 'Kopi bubuk' }).locator('[data-be]').click();
    await page.locator('#hg').fill('250'); await page.locator('.ov #ok').click();
    await page.locator('[data-s="rakitan"]').click(); await expect(page.locator('#rl .card', { hasText: 'Kopi Susu Gelas' })).toContainText('Rp7.300');
    await expect(page.locator('#rall')).toBeVisible(); await page.locator('#rall').click(); await expect(page.locator('#rall')).toHaveCount(0);
  });

  test('ubah rakitan (hapus satu bahan) dan hapus rakitan; bahan terpakai tidak bisa dihapus', async ({ page }) => {
    await masuk(page); await tab(page, 'hpp');
    await tambahBahan(page, 'Tepung', 'gram', 10); await tambahBahan(page, 'Telur', 'butir', 2000);
    await page.locator('[data-s="rakitan"]').click(); await page.locator('#ra').click(); await page.locator('#nm').fill('Kue'); await page.locator('#hs').fill('10');
    await page.locator('[data-b="0"]').selectOption({ label: 'Telur (Rp2.000/butir)' }); await page.locator('[data-j="0"]').fill('2');
    await page.locator('#ab').click(); await page.locator('[data-b="1"]').selectOption({ label: 'Tepung (Rp10/gram)' }); await page.locator('[data-j="1"]').fill('500');
    await expect(page.locator('#sm')).toContainText('Rp900'); await page.locator('.ov #ok').click();
    await expect(page.locator('#rl .card', { hasText: 'Kue' })).toContainText('Rp900');

    await page.locator('[data-re]').click(); await page.locator('[data-d="1"]').click(); await expect(page.locator('#sm')).toContainText('Rp400'); await page.locator('.ov #ok').click();
    await expect(page.locator('#rl .card', { hasText: 'Kue' })).toContainText('1 bahan'); await expect(page.locator('#rl .card', { hasText: 'Kue' })).toContainText('Rp400');

    await page.locator('[data-s="bahan"]').click(); await page.locator('#bl .card', { hasText: 'Telur' }).locator('[data-bd]').click();
    await expect(page.locator('#toast')).toContainText('masih dipakai'); await expect(page.locator('#bl')).toContainText('Telur');
    await page.locator('#bl .card', { hasText: 'Tepung' }).locator('[data-bd]').click(); await expect(page.locator('#bl')).not.toContainText('Tepung'); // tidak dipakai lagi

    await page.locator('[data-s="rakitan"]').click(); await page.locator('[data-rd]').click(); await expect(page.locator('#rl')).toContainText('Belum ada rakitan');
    await page.locator('[data-s="bahan"]').click(); await page.locator('#bl [data-bd]').click(); await expect(page.locator('#bl')).toContainText('Belum ada bahan');
  });

  test('validasi rakitan: butuh bahan & jumlah; produk hanya boleh punya satu rakitan', async ({ page }) => {
    await masuk(page); await tab(page, 'hpp');
    await page.locator('[data-s="rakitan"]').click(); await page.locator('#ra').click(); await expect(page.locator('#toast')).toContainText('Tambah bahan dulu');
    await page.locator('[data-s="bahan"]').click(); await tambahBahan(page, 'Gula', 'gram', 15);
    await page.locator('[data-s="rakitan"]').click(); await page.locator('#ra').click(); await page.locator('#nm').fill('A'); await page.locator('.ov #ok').click();
    await expect(page.locator('#toast')).toContainText('minimal 1 bahan');
    await page.locator('[data-j="0"]').fill('5'); await page.locator('#pd').selectOption({ label: 'Teh Botol 450ml' }); await page.locator('.ov #ok').click();
    await expect(page.locator('#rl')).toContainText('Teh Botol 450ml');
    await page.locator('#ra').click(); await expect(page.locator('#pd option', { hasText: 'Teh Botol 450ml' })).toHaveCount(0); // sudah dipakai rakitan lain
  });
});

// ---------------- Barcode batang ----------------
test.describe('Barcode batang', () => {
  test('form barang: buat barcode EAN-13 otomatis + pratinjau batang + bisa disimpan', async ({ page }) => {
    await masuk(page); await tab(page, 'barang'); await page.locator('#add').click();
    await page.locator('#gb').click();
    const kode = await page.locator('#bc').inputValue();
    expect(kode).toMatch(/^20\d{11}$/);
    const cek = (10 - [...kode.slice(0, 12)].reduce((a, d, i) => a + +d * (i % 2 ? 3 : 1), 0) % 10) % 10; expect(+kode[12]).toBe(cek); // digit pemeriksa EAN-13 benar
    await expect(page.locator('#bcv')).toBeVisible();
    expect(await page.locator('#bcv').evaluate(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let hitam = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 80 && d[i + 3] > 200) hitam++; return hitam; })).toBeGreaterThan(500); // batang benar-benar tergambar
    await page.locator('#nama').fill('Permen Tes'); await page.locator('#beli').fill('500'); await page.locator('#jual').fill('1000'); await page.locator('.ov #ok').click();
    await page.locator('#q').fill(kode); await expect(page.locator('#list')).toContainText('Permen Tes');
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

  test('label: barang tanpa barcode bisa dibuatkan; label PDF A4 diunduh', async ({ page }) => {
    await masuk(page); await tab(page, 'barang'); await page.locator('#q').fill('Telur Ayam'); await expect(page.locator('#list .card')).toHaveCount(1); // Telur tidak punya barcode
    await page.locator('[data-act="label"]').click(); await expect(page.locator('.ov')).toContainText('belum punya barcode');
    await page.locator('#gen').click(); await expect(page.locator('#toast')).toContainText('Barcode dibuat');
    await page.locator('#q').fill('Teh Botol'); await expect(page.locator('#list .card')).toHaveCount(1);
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
    await page.goto('/demo.html'); await expect(page.locator('#sp')).toHaveText('Mode Online');
    await expect(page.locator('nav')).toBeVisible({ timeout: 10_000 }); await tab(page, 'profil');
    await expect(page.locator('#main')).not.toContainText('offline menunggu'); await expect(page.locator('#sy')).toHaveCount(0);
  });
});
