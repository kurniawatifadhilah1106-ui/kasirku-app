// Jembatan ke fitur Android (Capacitor). Di browser biasa semua fungsi ini diam saja,
// jadi web tetap jalan seperti semula.
(function () {
  const C = window.Capacitor;
  const isNative = !!(C && C.isNativePlatform && C.isNativePlatform());
  const P = (C && C.Plugins) || {};

  const toBase64 = blob => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1]);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });

  // Simpan file ke cache lalu buka menu Bagikan Android (simpan ke Drive, WhatsApp, dll.)
  async function shareBlob(name, blob) {
    const { Filesystem, Share } = P;
    if (!Filesystem || !Share) throw new Error('Plugin Filesystem/Share belum terpasang');
    const data = await toBase64(blob);
    const f = await Filesystem.writeFile({ path: name, data, directory: 'CACHE', recursive: true });
    await Share.share({ title: name, url: f.uri, dialogTitle: 'Simpan atau bagikan' });
  }

  // Struk 80mm sebagai PDF (pengganti window.print yang tidak jalan di WebView)
  async function shareReceipt(r) {
    if (!window.jspdf) throw new Error('Library PDF belum termuat');
    const W = 80, M = 4, TW = W - M * 2, rp = r.rp, L = [];
    const d0 = new window.jspdf.jsPDF({ unit: 'mm', format: [W, 300] });
    d0.setFontSize(8);
    const line = (txt, o = {}) => L.push({ txt, ...o });
    line(r.toko.nama_toko || 'KasirKu', { bold: true, center: true, size: 11 });
    if (r.toko.alamat) line(r.toko.alamat, { center: true });
    if (r.toko.telepon) line(r.toko.telepon, { center: true });
    line('-'.repeat(46), { center: true });
    line(r.kode, { bold: true }); line(r.waktu); line('Metode: ' + String(r.metode).toUpperCase());
    line('-'.repeat(46), { center: true });
    (r.items || []).forEach(i => { line(i.nama_produk); line(`${i.jumlah} x ${rp(i.harga_satuan)}`, { right: rp(i.subtotal) }); });
    line('-'.repeat(46), { center: true });
    line('Total', { bold: true, right: rp(r.total) }); line('Bayar', { right: rp(r.bayar) }); line('Kembalian', { right: rp(r.kembalian) });
    line('-'.repeat(46), { center: true }); line('Terima kasih', { center: true });
    const LH = 4, h = L.reduce((a, x) => a + d0.splitTextToSize(x.txt, TW).length * LH, 0) + M * 2 + 4;
    const d = new window.jspdf.jsPDF({ unit: 'mm', format: [W, Math.max(h, 60)] });
    let y = M + 3;
    L.forEach(x => {
      d.setFont('helvetica', x.bold ? 'bold' : 'normal'); d.setFontSize(x.size || 8);
      d.splitTextToSize(x.txt, TW).forEach(t => {
        if (x.center) d.text(t, W / 2, y, { align: 'center' }); else d.text(t, M, y);
        if (x.right) d.text(x.right, W - M, y, { align: 'right' });
        y += LH;
      });
    });
    await shareBlob(`struk-${r.kode}.pdf`, d.output('blob'));
  }

  // Tombol Back Android: tutup popup -> kembali ke tab Kasir -> keluar aplikasi
  function initBack() {
    const App = P.App; if (!App) return;
    App.addListener('backButton', () => {
      const ov = document.querySelectorAll('.ov');
      if (ov.length) { ov[ov.length - 1].remove(); return; }
      const on = document.querySelector('nav button.on'), home = document.querySelector('nav button[data-t="kasir"]');
      if (on && home && on !== home) { home.click(); return; }
      App.exitApp();
    });
  }

  window.KasirNative = { isNative, shareBlob, shareReceipt };
  if (isNative) {
    document.documentElement.classList.add('native');
    initBack();
    // sembunyikan splash bawaan Android begitu halaman siap
    if (P.SplashScreen) P.SplashScreen.hide().catch(() => {});
  }
})();
