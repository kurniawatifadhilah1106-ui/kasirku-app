// Kelola akun oleh admin: konfirmasi email, ganti password, ubah email, hapus akun, ganti password sendiri.
const { test, expect } = require('@playwright/test');
const { masuk, tab } = require('./helpers');

const kartu = (page, nama) => page.locator('#ul .card', { hasText: nama });
const lainnya = async (page, nama, aksi) => { await kartu(page, nama).locator('[data-act="lain"]').click(); await page.locator(`.ov #${aksi}`).click(); };

test.describe('Kelola akun oleh admin', () => {
  test('akun yang belum terkonfirmasi diberi tanda dan bisa dikonfirmasi admin', async ({ page }) => {
    await masuk(page); await tab(page, 'akun');
    await expect(kartu(page, 'Siti Baru')).toContainText('Email belum dikonfirmasi');
    await expect(kartu(page, 'Kasir Budi')).not.toContainText('Email belum dikonfirmasi');
    page.once('dialog', d => d.accept());
    await kartu(page, 'Siti Baru').locator('[data-act="konfirmasi"]').click();
    await expect(page.locator('#toast')).toContainText('Email dikonfirmasi');
    await expect(kartu(page, 'Siti Baru')).not.toContainText('Email belum dikonfirmasi');
  });

  test('akun baru langsung terkonfirmasi (bisa masuk tanpa menunggu email)', async ({ page }) => {
    await masuk(page); await tab(page, 'akun'); await page.locator('#au').click();
    await page.locator('#nm').fill('Rina'); await page.locator('#em').fill('rina@toko.com'); await page.locator('#pw').fill('rahasia1'); await page.locator('.ov #ok').click();
    await expect(page.locator('#toast')).toContainText('langsung bisa masuk');
    await expect(kartu(page, 'Rina')).toBeVisible(); await expect(kartu(page, 'Rina')).not.toContainText('Email belum dikonfirmasi');
  });

  test('ganti password akun lain: minimal 8 karakter, tercatat di audit', async ({ page }) => {
    await masuk(page); await tab(page, 'akun');
    await lainnya(page, 'Kasir Budi', 'k-pw');
    await page.locator('#np').fill('pendek'); await page.locator('.ov #ok').click(); await expect(page.locator('#toast')).toContainText('minimal 8');
    await page.locator('#np').fill('passwordbaru1'); await page.locator('.ov #ok').click();
    await expect(page.locator('#toast')).toContainText('Password diganti'); await expect(page.locator('.ov')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.__demo.S.audit_log.some(a => a.aksi === 'reset_password'))).toBe(true);
  });

  test('ubah email akun: format salah dan email kembar ditolak', async ({ page }) => {
    await masuk(page); await tab(page, 'akun');
    await lainnya(page, 'Kasir Budi', 'k-em');
    await page.locator('#ne').fill('bukan-email'); await page.locator('.ov #ok').click(); await expect(page.locator('#toast')).toContainText('Format email tidak valid');
    await page.locator('#ne').fill('Siti@Toko.com'); await page.locator('.ov #ok').click(); await expect(page.locator('#toast')).toContainText('sudah dipakai');
    await page.locator('#ne').fill('budi.baru@toko.com'); await page.locator('.ov #ok').click();
    await expect(page.locator('#toast')).toContainText('Email diubah'); await expect(kartu(page, 'Kasir Budi')).toContainText('budi.baru@toko.com');
  });

  test('hapus akun: akun baru bisa dihapus, akun yang sudah punya riwayat ditolak, akun sendiri tanpa tombol', async ({ page }) => {
    await masuk(page); await tab(page, 'akun');
    await expect(kartu(page, 'Admin Demo').locator('[data-act="lain"]')).toHaveCount(0);
    page.once('dialog', d => d.accept()); await lainnya(page, 'Kasir Budi', 'k-del');
    await expect(page.locator('#toast')).toContainText('sudah punya riwayat'); await expect(kartu(page, 'Kasir Budi')).toBeVisible();
    page.once('dialog', d => d.accept()); await lainnya(page, 'Siti Baru', 'k-del');
    await expect(page.locator('#toast')).toContainText('Akun dihapus'); await expect(kartu(page, 'Siti Baru')).toHaveCount(0);
  });

  test('ganti password sendiri di Profil: harus sama dan minimal 8 karakter', async ({ page }) => {
    await masuk(page); await tab(page, 'profil'); await page.locator('#gp').click();
    await page.locator('#p1').fill('abc'); await page.locator('#p2').fill('abc'); await page.locator('.ov #ok').click(); await expect(page.locator('#toast')).toContainText('minimal 8');
    await page.locator('#p1').fill('passwordbaru1'); await page.locator('#p2').fill('passwordlain2'); await page.locator('.ov #ok').click(); await expect(page.locator('#toast')).toContainText('sama persis');
    await page.locator('#p2').fill('passwordbaru1'); await page.locator('.ov #ok').click(); await expect(page.locator('#toast')).toContainText('Password diganti');
  });
});
