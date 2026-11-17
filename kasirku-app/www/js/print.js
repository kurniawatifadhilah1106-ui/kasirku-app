// Struk: satu susunan baris dipakai untuk PDF dan printer thermal ESC/POS,
// jadi hasil di layar/PDF dan di kertas selalu sama.
(function () {
  const COLS = { 58: 32, 80: 48 };        // karakter per baris (font A)
  const DOTS = { 58: 384, 80: 576 };      // lebar cetak dalam titik (untuk gambar/barcode)
  const KEY = 'kasirku_printer';
  const KN = () => window.KasirNative;

  const fmt = n => { n = Math.round(+n || 0); return (n < 0 ? '-' : '') + 'Rp' + Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.'); };
  // Printer thermal murah hanya paham ASCII: buang aksen dan karakter khusus.
  const ascii = s => String(s ?? '').replace(/×/g, 'x').replace(/[–—]/g, '-').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e\n]/g, '?');

  function wrap(text, w) {
    const out = [];
    String(ascii(text)).split('\n').forEach(para => {
      let line = '';
      para.split(/\s+/).filter(Boolean).forEach(word => {
        let wd = word;
        while (wd.length > w) { if (line) { out.push(line); line = ''; } out.push(wd.slice(0, w)); wd = wd.slice(w); }
        if (!line) line = wd; else if ((line + ' ' + wd).length <= w) line += ' ' + wd; else { out.push(line); line = wd; }
      });
      if (line) out.push(line);
    });
    return out;
  }
  const center = (t, w) => ' '.repeat(Math.max(0, Math.floor((w - t.length) / 2))) + t;
  const lr = (left, right, w) => {
    left = ascii(left); right = ascii(right);
    if (left.length + right.length + 1 > w) left = left.slice(0, Math.max(0, w - right.length - 1));
    return left + ' '.repeat(w - left.length - right.length) + right;
  };

  // r: { toko:{nama_toko,alamat,telepon,footer_struk}, kode, waktu, metode, items:[{nama_produk,jumlah,harga_satuan,subtotal}], total, bayar, kembalian }
  function lines(r, cols) {
    const t = r.toko || {}, L = [], sep = '-'.repeat(cols), add = (txt, b) => L.push({ t: txt, b: !!b });
    wrap(t.nama_toko || 'KasirKu', cols).forEach(x => add(center(x, cols), true));
    wrap(t.alamat || '', cols).forEach(x => add(center(x, cols)));
    if (t.telepon) wrap('Telp ' + t.telepon, cols).forEach(x => add(center(x, cols)));
    add(sep);
    add(('No   : ' + ascii(r.kode)).slice(0, cols));
    add(('Waktu: ' + ascii(r.waktu)).slice(0, cols));
    add(('Bayar: ' + String(r.metode).toUpperCase()).slice(0, cols));
    add(sep);
    (r.items || []).forEach(i => {
      wrap(i.nama_produk, cols).forEach(x => add(x));
      add(lr(`${i.jumlah} x ${fmt(i.harga_satuan)}`, fmt(i.subtotal), cols));
    });
    add(sep);
    add(lr('TOTAL', fmt(r.total), cols), true);
    if (String(r.metode).toLowerCase() === 'tunai') { add(lr('Tunai', fmt(r.bayar), cols)); add(lr('Kembalian', fmt(r.kembalian), cols)); }
    else add(lr('Dibayar via', String(r.metode).toUpperCase(), cols));
    add(sep);
    wrap(t.footer_struk || 'Terima kasih', cols).forEach(x => add(center(x, cols)));
    return L;
  }

  const concat = parts => {
    const arrs = parts.map(p => (p instanceof Uint8Array ? p : Uint8Array.from(p)));
    const out = new Uint8Array(arrs.reduce((a, p) => a + p.length, 0)); let o = 0;
    arrs.forEach(p => { out.set(p, o); o += p.length; }); return out;
  };
  const enc = s => { const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 0x7f; return a; };

  // ESC/POS teks: ESC @ (reset), ESC E (tebal), LF, ESC d (maju kertas), GS V (potong, hanya 80mm)
  function escposText(L, lebar) {
    const parts = [[0x1b, 0x40]];
    L.forEach(l => { parts.push([0x1b, 0x45, l.b ? 1 : 0], enc(l.t), [0x0a]); });
    parts.push([0x1b, 0x45, 0], [0x1b, 0x64, lebar === 80 ? 4 : 3]);
    if (lebar === 80) parts.push([0x1d, 0x56, 0x42, 0x00]);
    return concat(parts);
  }

  // Gambar (canvas) -> ESC/POS raster (GS v 0), dipotong per 200 baris supaya aman di printer murah.
  function rasterBytes(canvas) {
    const w = canvas.width, h = canvas.height, wb = Math.ceil(w / 8), px = canvas.getContext('2d').getImageData(0, 0, w, h).data, parts = [[0x1b, 0x40]];
    for (let y0 = 0; y0 < h; y0 += 200) {
      const hh = Math.min(200, h - y0), buf = new Uint8Array(wb * hh);
      for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
        const i = ((y0 + y) * w + x) * 4;
        if (px[i + 3] > 128 && px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114 < 140) buf[y * wb + (x >> 3)] |= 0x80 >> (x & 7);
      }
      parts.push([0x1d, 0x76, 0x30, 0, wb & 255, wb >> 8, hh & 255, hh >> 8], buf);
    }
    parts.push([0x1b, 0x64, 3]);
    return concat(parts);
  }

  function b64(bytes) {
    let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }

  // Struk sebagai PDF selebar kertas (58 / 80 mm), huruf monospace supaya sama dengan printer.
  function receiptPdf(r, lebar) {
    lebar = +lebar === 80 ? 80 : 58;
    const cols = COLS[lebar], L = lines(r, cols), { jsPDF } = window.jspdf, m = 2, cw = (lebar - m * 2) / cols;
    const fs = cw / (0.6 * 0.352778), lh = fs * 0.352778 * 1.25, H = Math.max(40, L.length * lh + m * 2 + 6);
    // Tanpa 'orientation', jsPDF menukar lebar/tinggi kalau halaman lebih lebar dari tingginya (struk pendek jadi salah ukuran).
    const d = new jsPDF({ orientation: lebar > H ? 'landscape' : 'portrait', unit: 'mm', format: [lebar, H] });
    d.setFontSize(fs);
    L.forEach((l, i) => { d.setFont('courier', l.b ? 'bold' : 'normal'); d.text(l.t, m, m + lh * (i + 1) - lh * 0.25); });
    return d.output('blob');
  }

  const printer = {
    get() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } },
    // ukuran kertas disimpan per printer (per HP): ganti printer => ukuran ikut printer itu
    set(p) { const o = this.get(); localStorage.setItem(KEY, JSON.stringify({ name: p.name, address: p.address, lebar: p.lebar ?? (o && o.address === p.address ? o.lebar : undefined) })); },
    setLebar(w) { const o = this.get(); if (o) localStorage.setItem(KEY, JSON.stringify({ ...o, lebar: +w === 80 ? 80 : 58 })); },
    clear() { localStorage.removeItem(KEY); },
    async list() {
      const bp = KN()?.plugin('BtPrinter'); if (!bp) throw new Error('Plugin printer tidak tersedia');
      return (await bp.list()).devices || [];
    },
    async openSettings() { const bp = KN()?.plugin('BtPrinter'); if (bp) await bp.openSettings(); },
    async send(bytes, address) {
      const bp = KN()?.plugin('BtPrinter'); if (!bp) throw new Error('Plugin printer tidak tersedia');
      const data = b64(bytes);
      try { await bp.print({ address, data }); }
      catch (e) {   // sambungkan ulang sekali kalau koneksi gagal dibuat (belum ada yang tercetak, jadi tidak dobel)
        if (e && e.code === 'CONNECT_FAILED') { await new Promise(r => setTimeout(r, 1200)); await bp.print({ address, data }); } else throw e;
      }
    },
  };

  // Kirim struk ke printer yang dipilih. Melempar error code 'NO_PRINTER' kalau belum ada printer.
  async function printReceipt(r) {
    const pr = printer.get(), lebar = +(pr && pr.lebar || r.lebar) === 80 ? 80 : 58;
    if (!pr) throw Object.assign(new Error('Printer belum dipilih'), { code: 'NO_PRINTER' });
    await printer.send(escposText(lines(r, COLS[lebar]), lebar), pr.address);
  }

  window.KasirPrint = { COLS, DOTS, fmt, ascii, wrap, lines, concat, escposText, rasterBytes, b64, receiptPdf, printer, printReceipt };
})();
