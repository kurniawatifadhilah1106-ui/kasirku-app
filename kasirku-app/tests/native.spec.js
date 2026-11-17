// Menirukan Capacitor (Android) di browser. PENTING: seperti aslinya, Capacitor.Plugins KOSONG sampai
// plugin didaftarkan lewat registerPlugin(). Tes ini gagal kalau kode memakai Capacitor.Plugins langsung.
const { test, expect } = require('@playwright/test');
const { masuk, tab, bukaToko, tambah } = require('./helpers');

const DEVICES = [{ name: 'RPP02N', address: 'AA:BB:CC:00:11:22' }, { name: 'Headset', address: 'AA:BB:CC:00:11:33' }];

test.beforeEach(async ({ page }) => {
  page.on('dialog', d => d.accept());
  await page.addInitScript(devices => {
    window.__calls = { write: [], share: [], saved: [], opened: [], scans: 0, exit: 0, prints: [], printFail: false, connFail: 0, settings: 0, registered: [] };
    window.__back = null;
    const mock = {
      Filesystem: { writeFile: async o => { window.__calls.write.push(o); return { uri: 'file:///cache/' + o.path }; } },
      Share: { share: async o => { window.__calls.share.push(o); return {}; } },
      App: { addListener: (n, cb) => { if (n === 'backButton') window.__back = cb; }, exitApp: () => { window.__calls.exit++; } },
      SplashScreen: { hide: async () => {} },
      FileSaver: {
        save: async o => { window.__calls.saved.push({ name: o.name, mime: o.mime, data: o.data }); return { uri: 'content://media/downloads/' + o.name, lokasi: 'Download/KasirKu/' + o.name, mime: o.mime }; },
        open: async o => { window.__calls.opened.push(o); },
      },
      BarcodeScanner: {
        isSupported: async () => ({ supported: true }),
        isGoogleBarcodeScannerModuleAvailable: async () => ({ available: true }),
        scan: async () => { window.__calls.scans++; return { barcodes: [{ rawValue: '8991001000042' }] }; },
      },
      BtPrinter: {
        list: async () => ({ devices }),
        print: async o => { if (window.__calls.connFail > 0) { window.__calls.connFail--; const e = new Error('Tidak bisa terhubung ke printer'); e.code = 'CONNECT_FAILED'; throw e; } if (window.__calls.printFail) throw new Error('Gagal mencetak: printer tidak merespons'); window.__calls.prints.push({ address: o.address, bytes: Array.from(atob(o.data), ch => ch.charCodeAt(0)) }); },
        openSettings: async () => { window.__calls.settings++; },
      },
    };
    window.Capacitor = {
      isNativePlatform: () => true,
      Plugins: {}, // kosong, seperti Capacitor asli tanpa bundler
      registerPlugin: name => { window.__calls.registered.push(name); const p = mock[name]; if (!p) throw new Error('plugin tidak ada: ' + name); window.Capacitor.Plugins[name] = p; return p; },
    };
  }, DEVICES);
  await masuk(page);
});

// ESC/POS -> teks polos per baris (buang perintah ESC @, ESC E n, ESC d n, GS V)
const teks = bytes => Buffer.from(bytes).toString('latin1').replace(/\x1b@|\x1bE[\x00\x01]|\x1bd[\x00-\x09]|\x1dVB\x00/g, '').split('\n');
const lebarPdf = data => +Buffer.from(data, 'base64').toString('latin1').match(/MediaBox \[0 0 ([\d.]+)/)[1] / 72 * 25.4;

async function bukaStruk(page) {
  await tab(page, 'transaksi');
  await page.locator('#main .card').filter({ hasText: 'TRK-' }).first().click();
}

test('Android: laporan PDF/CSV TERSIMPAN ke Download/KasirKu (bukan menu Share) dan bisa dibuka', async ({ page }) => {
  await tab(page, 'laporan');
  await expect(page.getByText('Ringkasan').first()).toBeVisible();
  await page.locator('#pdf').click();
  await expect.poll(() => page.evaluate(() => window.__calls.saved.length)).toBe(1);
  let c = await page.evaluate(() => window.__calls);
  expect(c.registered).toEqual(expect.arrayContaining(['FileSaver']));
  expect(c.saved[0].name).toMatch(/^laporan-ringkasan-.*\.pdf$/); expect(c.saved[0].mime).toBe('application/pdf'); expect(c.saved[0].data.startsWith('JVBER')).toBe(true);
  expect(c.share.length).toBe(0);   // tidak membuka menu Share
  await expect(page.locator('.ov')).toContainText('File tersimpan'); await expect(page.locator('.ov')).toContainText('Download/KasirKu/laporan-ringkasan');
  await page.getByRole('button', { name: 'Buka file' }).click();
  await expect.poll(() => page.evaluate(() => window.__calls.opened.length)).toBe(1);
  expect((await page.evaluate(() => window.__calls.opened))[0].mime).toBe('application/pdf');
  await page.locator('.ov #x').click();
  await page.locator('#csv').click();
  await expect.poll(() => page.evaluate(() => window.__calls.saved.length)).toBe(2);
  c = await page.evaluate(() => window.__calls); expect(c.saved[1].name).toMatch(/\.csv$/); expect(c.saved[1].mime).toContain('text/csv'); expect(c.share.length).toBe(0);
  expect(await page.locator('#pr').count()).toBe(0);   // tidak ada tombol cetak langsung di Laporan
});

test('Android: tombol Back menutup popup, lalu ke tab Kasir, lalu keluar', async ({ page }) => {
  const back = () => page.evaluate(() => window.__back());
  await tab(page, 'barang');
  await page.getByRole('button', { name: '+ Tambah barang baru' }).click();
  await expect(page.locator('.ov')).toHaveCount(1);
  await back(); await expect(page.locator('.ov')).toHaveCount(0);
  await back(); await expect(page.locator('nav button.on')).toHaveAttribute('data-t', 'kasir');
  expect(await page.evaluate(() => window.__calls.exit)).toBe(0);
  await back(); expect(await page.evaluate(() => window.__calls.exit)).toBe(1);
});

test('Struk: Unduh PDF = simpan ke HP, Bagikan = menu Share; ukuran kertas 58 lalu 80 mm', async ({ page }) => {
  await bukaStruk(page);
  await page.getByRole('button', { name: 'Unduh PDF' }).click();
  await expect.poll(() => page.evaluate(() => window.__calls.saved.length)).toBe(1);
  let c = await page.evaluate(() => window.__calls);
  expect(c.saved[0].name).toMatch(/^struk-TRK-\d+\.pdf$/); expect(c.saved[0].data.startsWith('JVBER')).toBe(true); expect(lebarPdf(c.saved[0].data)).toBeCloseTo(58, 0); expect(c.share.length).toBe(0);
  await page.locator('.ov #x').last().click(); await page.locator('.ov #x').last().click();   // tutup info "File tersimpan" lalu detail struk
  await bukaStruk(page); await page.getByRole('button', { name: 'Bagikan' }).click();
  await expect.poll(() => page.evaluate(() => window.__calls.share.length)).toBe(1);
  c = await page.evaluate(() => window.__calls); expect(c.write[0].path).toMatch(/^struk-TRK-\d+\.pdf$/); expect(lebarPdf(c.write[0].data)).toBeCloseTo(58, 0);

  await page.locator('.ov #x').click(); await tab(page, 'pengaturan'); await page.locator('[data-w="80"]').click();
  await expect(page.locator('.chip.on[data-w="80"]')).toBeVisible();
  await bukaStruk(page); await page.getByRole('button', { name: 'Unduh PDF' }).click();
  await expect.poll(() => page.evaluate(() => window.__calls.saved.length)).toBe(2);
  c = await page.evaluate(() => window.__calls); expect(lebarPdf(c.saved[1].data)).toBeCloseTo(80, 0);
});

test('Cetak struk: pilih printer Bluetooth, isi ESC/POS benar, pilihan tersimpan', async ({ page }) => {
  await bukaStruk(page);
  await page.getByRole('button', { name: 'Cetak struk' }).click();
  await expect(page.getByText('Pilih printer')).toBeVisible();
  await expect(page.locator('#pl [data-a]')).toHaveCount(2);
  await page.locator('#pl [data-a="AA:BB:CC:00:11:22"]').click();
  await expect.poll(() => page.evaluate(() => window.__calls.prints.length)).toBe(1);
  let c = await page.evaluate(() => window.__calls);
  expect(c.registered).toContain('BtPrinter');
  expect(c.prints[0].address).toBe('AA:BB:CC:00:11:22');
  expect(c.prints[0].bytes.slice(0, 2)).toEqual([0x1b, 0x40]);                       // ESC @
  const baris = teks(c.prints[0].bytes);
  expect(baris.join('\n')).toContain('Toko Berkah'); expect(baris.join('\n')).toMatch(/TOTAL\s+Rp[\d.]+/); expect(baris.join('\n')).toMatch(/No\s+: TRK-\d+/);
  expect(Math.max(...baris.map(l => l.length))).toBeLessThanOrEqual(32);             // kertas 58 mm = 32 kolom
  expect(c.prints[0].bytes.slice(-4)).not.toEqual([0x1d, 0x56, 0x42, 0x00]);         // 58 mm tanpa perintah potong

  // cetak lagi: tidak menanyakan printer lagi
  await page.locator('#x').click(); await page.locator('#main .card').filter({ hasText: 'TRK-' }).first().click();
  await page.getByRole('button', { name: 'Cetak struk' }).click();
  await expect.poll(() => page.evaluate(() => window.__calls.prints.length)).toBe(2);
  await expect(page.getByText('Pilih printer')).toHaveCount(0);
});

test('Cetak struk kertas 80 mm: 48 kolom + potong kertas', async ({ page }) => {
  await tab(page, 'pengaturan'); await page.locator('[data-w="80"]').click(); await expect(page.locator('.chip.on[data-w="80"]')).toBeVisible();
  await bukaStruk(page); await page.getByRole('button', { name: 'Cetak struk' }).click();
  await page.locator('#pl [data-a="AA:BB:CC:00:11:22"]').click();
  await expect.poll(() => page.evaluate(() => window.__calls.prints.length)).toBe(1);
  const b = (await page.evaluate(() => window.__calls)).prints[0].bytes, baris = teks(b);
  expect(Math.max(...baris.map(l => l.length))).toBeGreaterThan(40); expect(Math.max(...baris.map(l => l.length))).toBeLessThanOrEqual(48);
  expect(b.slice(-4)).toEqual([0x1d, 0x56, 0x42, 0x00]);
});

test('Cetak struk gagal: pesan jelas dan aplikasi tetap jalan', async ({ page }) => {
  await page.evaluate(() => { localStorage.setItem('kasirku_printer', JSON.stringify({ name: 'RPP02N', address: 'AA:BB:CC:00:11:22' })); window.__calls.printFail = true; });
  await bukaStruk(page); await page.getByRole('button', { name: 'Cetak struk' }).click();
  await expect(page.locator('#toast')).toContainText('printer tidak merespons');
  await expect(page.getByRole('button', { name: 'Unduh PDF' })).toBeVisible(); await expect(page.getByRole('button', { name: 'Bagikan' })).toBeVisible();
});

test('Setelah bayar: struk bisa langsung dicetak ke printer yang tersimpan', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('kasirku_printer', JSON.stringify({ name: 'RPP02N', address: 'AA:BB:CC:00:11:22' })));
  await bukaToko(page); await tambah(page, 'Teh Botol', 2);
  await page.locator('#pay').click(); await page.locator('.chip', { hasText: 'Uang pas' }).click(); await page.locator('#go').click();
  await expect(page.getByRole('heading', { name: 'Transaksi berhasil' })).toBeVisible();
  await page.locator('.ov #pt').click();
  await expect.poll(() => page.evaluate(() => window.__calls.prints.length)).toBe(1);
  const txt = teks((await page.evaluate(() => window.__calls)).prints[0].bytes).join('\n');
  expect(txt).toContain('Teh Botol 450ml'); expect(txt).toMatch(/2 x Rp5\.000\s+Rp10\.000/);
});

test('Pengaturan: pilih printer, tes cetak, lepas printer', async ({ page }) => {
  await tab(page, 'pengaturan');
  await expect(page.getByText('Belum dipilih')).toBeVisible();
  await page.locator('#pp').click(); await page.locator('#pl [data-a="AA:BB:CC:00:11:22"]').click();
  await expect(page.locator('#pc')).toContainText('RPP02N');
  await page.locator('#ptest').click();
  await expect.poll(() => page.evaluate(() => window.__calls.prints.length)).toBe(1);
  expect(teks((await page.evaluate(() => window.__calls)).prints[0].bytes).join('\n')).toContain('TES-PRINTER');
  await page.locator('#pdel').click(); await expect(page.getByText('Belum dipilih')).toBeVisible();
  await page.locator('#pp').click(); await page.locator('#bt').click();
  expect(await page.evaluate(() => window.__calls.settings)).toBe(1);
});

test('Label barcode: tidak ada cetak thermal (printer hanya untuk struk); PDF A4 tersimpan', async ({ page }) => {
  await tab(page, 'barang'); await page.locator('#q').fill('Teh Botol'); await expect(page.locator('#list .card')).toHaveCount(1);
  await page.locator('[data-act="label"]').click(); await expect(page.locator('#cv')).toBeVisible();
  await expect(page.locator('#th')).toHaveCount(0);
  await page.locator('#pdf').click(); await expect.poll(() => page.evaluate(() => window.__calls.saved.length)).toBe(1);
  expect((await page.evaluate(() => window.__calls)).prints.length).toBe(0);
});

test('Ukuran kertas dipilih per printer (80 mm di printer, 58 mm bawaan toko): struk 48 kolom', async ({ page }) => {
  await tab(page, 'pengaturan'); await page.locator('#pp').click(); await page.locator('#pl [data-a="AA:BB:CC:00:11:22"]').click();
  await page.locator('[data-pw="80"]').click(); await expect(page.locator('.chip.on[data-pw="80"]')).toBeVisible();
  await expect(page.locator('.chip.on[data-w="58"]')).toBeVisible();   // bawaan toko tetap 58
  await bukaStruk(page); await page.getByRole('button', { name: 'Cetak struk' }).click();
  await expect.poll(() => page.evaluate(() => window.__calls.prints.length)).toBe(1);
  const baris = teks((await page.evaluate(() => window.__calls)).prints[0].bytes);
  expect(Math.max(...baris.map(l => l.length))).toBeGreaterThan(40); expect(Math.max(...baris.map(l => l.length))).toBeLessThanOrEqual(48);
});

test('Printer gagal tersambung: otomatis coba sekali lagi, struk tercetak SEKALI (tidak dobel)', async ({ page }) => {
  await page.evaluate(() => { localStorage.setItem('kasirku_printer', JSON.stringify({ name: 'RPP02N', address: 'AA:BB:CC:00:11:22' })); window.__calls.connFail = 1; });
  await bukaToko(page); await tambah(page, 'Teh Botol', 1);
  await page.locator('#pay').click(); await page.locator('.chip', { hasText: 'Uang pas' }).click(); await page.locator('#go').click();
  await expect(page.getByRole('heading', { name: 'Transaksi berhasil' })).toBeVisible();
  await page.locator('.ov #pt').click();
  await expect.poll(() => page.evaluate(() => window.__calls.prints.length), { timeout: 8000 }).toBe(1);
  await page.waitForTimeout(1500); expect(await page.evaluate(() => window.__calls.prints.length)).toBe(1);
});

test('Setelah bayar: Transaksi Berhasil! punya Cetak, Unduh PDF, Bagikan, Selesai', async ({ page }) => {
  await bukaToko(page); await tambah(page, 'Teh Botol', 1);
  await page.locator('#pay').click(); await page.locator('.chip', { hasText: 'Uang pas' }).click(); await page.locator('#go').click();
  await expect(page.getByRole('heading', { name: 'Transaksi Berhasil!' })).toBeVisible();
  for (const n of ['Cetak Struk Bluetooth', 'Unduh PDF', 'Bagikan', 'Selesai']) await expect(page.getByRole('button', { name: n })).toBeVisible();
  await page.locator('.ov #pd').click(); await expect.poll(() => page.evaluate(() => window.__calls.saved.length)).toBe(1);
  expect((await page.evaluate(() => window.__calls)).share.length).toBe(0);
  await page.locator('.ov #x').click();            // tutup info file tersimpan
  await page.locator('.ov #pf').click(); await expect.poll(() => page.evaluate(() => window.__calls.share.length)).toBe(1);
  await page.locator('.ov #ok').click(); await expect(page.getByRole('heading', { name: 'Transaksi Berhasil!' })).toHaveCount(0);
});

test('Scanner native (ML Kit): hasil scan masuk keranjang di Kasir dan terisi di form barang', async ({ page }) => {
  await bukaToko(page);
  await page.locator('#sc').click();
  await expect.poll(() => page.evaluate(() => window.__calls.scans)).toBe(1);
  await expect(page.locator('#cart')).toContainText('1 item');
  await tab(page, 'barang'); await page.locator('#add').click(); await page.locator('#sb').click();
  await expect.poll(() => page.evaluate(() => window.__calls.scans)).toBe(2);
  await expect(page.locator('#bc')).toHaveValue('8991001000042');
});

test('Struk PDF: lebar kertas benar baik untuk struk pendek maupun panjang', async ({ page }) => {
  // memanggil langsung generator PDF: 1 barang (pendek) dan 40 barang (panjang), 58 dan 80 mm
  const hasil = await page.evaluate(async () => {
    const mk = n => ({ toko: { nama_toko: 'T' }, kode: 'TRK-1', waktu: 'x', metode: 'tunai', items: Array.from({ length: n }, (_, i) => ({ nama_produk: 'Barang ' + i, jumlah: 1, harga_satuan: 1000, subtotal: 1000 })), total: 1000 * n, bayar: 1000 * n, kembalian: 0 });
    const out = {};
    for (const w of [58, 80]) for (const n of [1, 40]) { const b = window.KasirPrint.receiptPdf(mk(n), w); const t = await b.text(); const m = t.match(/MediaBox \[0 0 ([\d.]+) ([\d.]+)/); out[w + '/' + n] = [+m[1] / 72 * 25.4, +m[2] / 72 * 25.4]; }
    return out;
  });
  for (const [k, [w, h]] of Object.entries(hasil)) { expect(w, 'lebar ' + k).toBeCloseTo(+k.split('/')[0], 0); expect(h, 'tinggi ' + k).toBeGreaterThan(30); }
});
