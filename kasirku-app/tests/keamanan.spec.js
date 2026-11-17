// Tes keamanan sisi aplikasi (mode demo). Uji keamanan DATABASE ada di tests/sql/30_uji_keamanan.sql.
const { test, expect } = require('@playwright/test');
const fs = require('fs'), path = require('path');
const { tab } = require('./helpers');

const P = `"><img src=x onerror="window.__xss=(window.__xss||0)+1"><svg onload="window.__xss=(window.__xss||0)+1"><script>window.__xss=(window.__xss||0)+1</script>`;
const db = (page, fn, arg) => page.evaluate(({ fn, arg }) => new Function('d', 'a', `return (async () => { ${fn} })()`)(window.supabase.createClient(), arg), { fn, arg });

async function buka(page, qs = '') {
  await page.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', e => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)); });
  page.on('dialog', d => { throw new Error('dialog tidak terduga (XSS?): ' + d.message()); });
  await page.goto('/demo-lama.html?seed=produksi' + qs); await expect(page.locator('nav')).toBeVisible({ timeout: 10_000 });
}

test.describe('XSS & CSP', () => {
  test('nama/keterangan berisi skrip tidak dieksekusi di semua layar, dan tidak ada pelanggaran CSP', async ({ page }) => {
    await buka(page);
    await db(page, `
      const P = a, cat = (await d.from('categories').insert({ nama: P })).data[0];
      const pr = (await d.from('products').insert({ nama: P, sku: 'XSS-1', barcode: '999000111', satuan: P, harga_beli: 1000, harga_jual: 2000, stok: 50, stok_minimum: 1, category_id: cat.id, aktif: true })).data[0];
      const b = (await d.from('hpp_bahan').insert({ nama: P, satuan: P, harga_per_satuan: 10, stok: 100, stok_minimum: 1, catatan: P })).data[0];
      await d.rpc('simpan_rakitan', { p_id: null, p_nama: P, p_hasil_porsi: 1, p_biaya_lain: 0, p_catatan: P, p_items: [{ bahan_id: b.id, jumlah: 1 }] });
      await d.from('store_settings').update({ nama_toko: P, alamat: P, telepon: P, footer_struk: P, deskripsi: P }).eq('id', 1);
      await d.rpc('set_user_access', { p_user: 'u2', p_role: 'custom', p_perms: ['stok.lihat'], p_aktif: null, p_nama: P });
      await d.rpc('open_shift', { p_kas_awal: 0 });
      const s1 = await d.rpc('create_sale', { p_items: [{ product_id: pr.id, jumlah: 1 }], p_bayar: 2000, p_metode: 'tunai', p_client_id: null });
      await d.rpc('create_sale', { p_items: [{ product_id: pr.id, jumlah: 2 }], p_bayar: 4000, p_metode: 'tunai', p_client_id: null });
      await d.rpc('batalkan_transaksi', { p_id: s1.data, p_alasan: P });
      const rk = (await d.from('hpp_rakitan').select('*')).data.find(x => x.nama === 'Kopi Susu');
      await d.rpc('catat_produksi', { p_rakitan_id: rk.id, p_jumlah: 1, p_catatan: P });`, P);
    for (const t of ['kasir', 'barang', 'hpp', 'produksi', 'transaksi', 'laporan', 'audit', 'akun', 'pengaturan', 'dashboard']) {
      await tab(page, t); await page.waitForTimeout(250);
      expect(await page.evaluate(() => window.__xss), `XSS di layar ${t}`).toBeUndefined();
    }
    // layar lanjutan: detail struk, daftar bahan & resep HPP, ubah barang
    await tab(page, 'transaksi'); await page.locator('#main .card').filter({ hasText: 'TRK-' }).first().click(); await page.waitForTimeout(250);
    await page.locator('.ov').evaluate(n => n.remove());
    await tab(page, 'hpp'); await page.locator('[data-s="rakitan"]').click(); await page.waitForTimeout(250);
    await tab(page, 'barang'); await page.locator('#q').fill('999000111'); await page.waitForTimeout(600); await page.locator('[data-act="edit"]').first().click().catch(() => {}); await page.waitForTimeout(250);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    expect(await page.locator('img[src="x"]').count()).toBe(0);
    expect(await page.evaluate(() => window.__csp), 'pelanggaran CSP').toEqual([]);
  });

  test('CSP aktif di index.html & demo.html, tanpa unsafe-eval / script inline / handler inline', async () => {
    for (const f of ['index.html', 'demo.html']) {
      const h = fs.readFileSync(path.join(__dirname, '..', 'www', f), 'utf8');
      const m = h.match(/Content-Security-Policy" content="([^"]+)"/); expect(m, `${f} tanpa CSP`).not.toBeNull();
      expect(m[1]).toContain("script-src 'self'"); expect(m[1]).not.toContain('unsafe-eval'); expect(m[1]).not.toMatch(/script-src[^;]*unsafe-inline/); expect(m[1]).toContain("object-src 'none'");
      expect(/<script(?![^>]*\ssrc=)[^>]*>/i.test(h), `${f} punya script inline`).toBe(false);
    }
    for (const f of fs.readdirSync(path.join(__dirname, '..', 'www', 'js')).filter(x => x.endsWith('.js'))) {
      const s = fs.readFileSync(path.join(__dirname, '..', 'www', 'js', f), 'utf8');
      expect(/\son(click|error|load|mouseover|focus|input|change)=/i.test(s), `${f} memakai handler inline (diblokir CSP)`).toBe(false);
    }
  });
});

test.describe('Rahasia & sesi', () => {
  test('tidak ada service_role / secret key di berkas aplikasi (web & aset Android)', async () => {
    const akar = path.join(__dirname, '..'), hasil = [];
    const jelajah = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name);
      if (e.isDirectory()) { if (!['node_modules', '.git', 'res'].includes(e.name)) jelajah(p); } else if (/\.(js|html|json|xml|properties|gradle|yml|java|md|txt)$/i.test(e.name) && !/package-lock|vendor/.test(p)) hasil.push(p); } };
    jelajah(path.join(akar, 'www')); jelajah(path.join(akar, 'android')); hasil.push(path.join(akar, 'capacitor.config.json'));
    for (const f of hasil) {
      const s = fs.readFileSync(f, 'utf8');
      expect(/sb_secret_/.test(s), `${f}: secret key Supabase`).toBe(false);
      for (const jwt of s.match(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]*/g) || []) {
        const role = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString()).role;
        expect(role, `${f}: JWT dengan role ${role}`).not.toBe('service_role');
      }
      if (!/config\.js$/.test(f)) expect(/service_role/.test(s) && /www[\\/]/.test(f) && !/\.md$/.test(f), `${f} menyebut service_role`).toBe(false);
    }
  });

  test('akun dinonaktifkan saat sesi berjalan: tampilan langsung keluar ke halaman login', async ({ page }) => {
    await buka(page, '&role=kasir');
    await page.evaluate(() => { __demo.S.profiles.find(x => x.id === 'demo').aktif = false; });   // admin menonaktifkan akun ini dari perangkat lain
    await page.evaluate(() => window.__cekSesi());
    await expect(page.locator('#e')).toBeVisible(); await expect(page.locator('#toast')).toContainText('dinonaktifkan');
  });

  test('hak akses diubah admin saat sesi berjalan: menu langsung menyesuaikan', async ({ page }) => {
    await buka(page, '&role=kasir'); await expect(page.locator('nav button[data-t="laporan"]')).toHaveCount(0);
    await page.evaluate(() => { const p = __demo.S.profiles.find(x => x.id === 'demo'); p.perms = [...p.perms, 'laporan.lihat']; });
    await page.evaluate(() => window.__cekSesi());
    await expect(page.locator('nav button[data-t="laporan"]')).toHaveCount(1); await expect(page.locator('#toast')).toContainText('diperbarui');
  });
});

test.describe('Dashboard sesuai izin', () => {
  test('Petugas Stok: halaman awal tidak kosong dan tanpa angka penjualan; kasir hanya angka miliknya', async ({ page }) => {
    await buka(page, '&role=gudang');
    await tab(page, 'dashboard'); await expect(page.getByText('Status stok')).toBeVisible();
    await expect(page.getByText('Total Penjualan')).toHaveCount(0); await expect(page.getByText('Laba Kotor')).toHaveCount(0);
    const r = await db(page, `return (await d.rpc('dashboard_today')).data[0];`); expect(r.penjualan_hari_ini).toBe(0); expect(r.estimasi_laba).toBeNull();
    await buka(page, '&role=kasir'); await tab(page, 'dashboard'); await expect(page.getByText('Total Penjualan')).toBeVisible(); await expect(page.getByText('Laba Kotor')).toHaveCount(0);
  });
});
