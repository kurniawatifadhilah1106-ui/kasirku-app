// Menirukan Capacitor (Android) di browser untuk menguji kode khusus aplikasi:
// bagikan file, struk PDF, dan tombol Back. Plugin aslinya diganti tiruan yang mencatat panggilan.
const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.__calls = { write: [], share: [], exit: 0 };
    window.__back = null;
    window.Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        Filesystem: { writeFile: async o => { window.__calls.write.push(o); return { uri: 'file:///cache/' + o.path }; } },
        Share: { share: async o => { window.__calls.share.push(o); return {}; } },
        App: { addListener: (n, cb) => { if (n === 'backButton') window.__back = cb; }, exitApp: () => { window.__calls.exit++; } },
        SplashScreen: { hide: async () => {} },
      },
    };
  });
  await page.goto('/demo.html');
  await expect(page.locator('nav')).toBeVisible({ timeout: 10_000 });
});

test('Android: laporan PDF & CSV dibagikan lewat menu Bagikan', async ({ page }) => {
  await page.locator('nav button[data-t="laporan"]').click();
  await expect(page.getByText('Ringkasan').first()).toBeVisible();
  await page.locator('#pdf').click();
  await expect.poll(() => page.evaluate(() => window.__calls.share.length)).toBe(1);
  let c = await page.evaluate(() => window.__calls);
  expect(c.write[0].path).toMatch(/\.pdf$/);
  expect(c.write[0].data.startsWith('JVBER')).toBe(true); // isi file benar-benar PDF (%PDF)
  expect(c.share[0].url).toContain('file:///cache/');

  await page.locator('#csv').click();
  await expect.poll(() => page.evaluate(() => window.__calls.share.length)).toBe(2);
  c = await page.evaluate(() => window.__calls);
  expect(c.write[1].path).toMatch(/\.csv$/);

  await page.locator('#pr').click(); // tombol Cetak = bagikan PDF di Android
  await expect.poll(() => page.evaluate(() => window.__calls.share.length)).toBe(3);
});

test('Android: struk dibuat sebagai PDF dan dibagikan', async ({ page }) => {
  await page.locator('nav button[data-t="transaksi"]').click();
  await page.locator('#main .card').filter({ hasText: 'TRK-' }).first().click();
  await page.getByRole('button', { name: 'Cetak struk' }).click();
  await expect.poll(() => page.evaluate(() => window.__calls.share.length)).toBe(1);
  const c = await page.evaluate(() => window.__calls);
  expect(c.write[0].path).toMatch(/^struk-TRK-\d+\.pdf$/);
  expect(c.write[0].data.startsWith('JVBER')).toBe(true);
});

test('Android: tombol Back menutup popup, lalu ke tab Kasir, lalu keluar', async ({ page }) => {
  const back = () => page.evaluate(() => window.__back());
  await page.locator('nav button[data-t="barang"]').click();
  await page.getByRole('button', { name: '+ Tambah barang baru' }).click();
  await expect(page.locator('.ov')).toHaveCount(1);

  await back(); // 1) popup tertutup
  await expect(page.locator('.ov')).toHaveCount(0);
  await expect(page.locator('nav button.on')).toHaveAttribute('data-t', 'barang');

  await back(); // 2) kembali ke tab Kasir
  await expect(page.locator('nav button.on')).toHaveAttribute('data-t', 'kasir');
  expect(await page.evaluate(() => window.__calls.exit)).toBe(0);

  await back(); // 3) di Kasir -> keluar aplikasi
  expect(await page.evaluate(() => window.__calls.exit)).toBe(1);
});
