// Barcode batang: buat kode EAN-13 internal, gambar di layar, label PDF (A4) dan label thermal.
(function () {
  const ean13Check = d12 => { let s = 0; for (let i = 0; i < 12; i++) s += +d12[i] * (i % 2 ? 3 : 1); return (10 - (s % 10)) % 10; };
  const isEan13 = v => /^\d{13}$/.test(v) && ean13Check(v.slice(0, 12)) === +v[12];
  // Prefix 20 = kode untuk pemakaian internal toko (tidak bentrok dengan kode produk pabrik).
  const genEan13 = () => { let b = '20'; for (let i = 0; i < 10; i++) b += Math.floor(Math.random() * 10); return b + ean13Check(b); };

  function draw(canvas, value, o = {}) {
    if (!window.JsBarcode) throw new Error('Library barcode belum termuat');
    const format = isEan13(value) ? 'EAN13' : 'CODE128';
    window.JsBarcode(canvas, value, { format, width: o.width || 2, height: o.height || 60, displayValue: o.displayValue !== false, fontSize: o.fontSize || 14, margin: o.margin ?? 6, textMargin: 2, background: '#ffffff', lineColor: '#000000' });
    return format;
  }

  // Label untuk printer thermal: nama, barcode, harga (canvas selebar kertas dalam titik)
  function labelCanvas(p, dots, fmt) {
    const bc = document.createElement('canvas'); draw(bc, p.barcode, { width: dots >= 560 ? 3 : 2, height: 70, fontSize: 16 });
    const sc = Math.min(1, (dots - 16) / bc.width), bw = Math.round(bc.width * sc), bh = Math.round(bc.height * sc);
    const c = document.createElement('canvas'); c.width = dots; const x = c.getContext('2d');
    x.font = 'bold 26px sans-serif';
    const words = String(p.nama).split(/\s+/); const rows = []; let cur = '';
    words.forEach(w => { const t = cur ? cur + ' ' + w : w; if (x.measureText(t).width <= dots - 16 || !cur) cur = t; else { rows.push(cur); cur = w; } });
    if (cur) rows.push(cur); const nm = rows.slice(0, 2);
    c.height = 14 + nm.length * 32 + bh + 44 + 12;
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#000'; x.font = 'bold 26px sans-serif'; x.textAlign = 'center';
    nm.forEach((t, i) => x.fillText(t, dots / 2, 14 + 26 + i * 32));
    x.drawImage(bc, (dots - bw) / 2, 14 + nm.length * 32 + 4, bw, bh);
    x.font = 'bold 30px sans-serif'; x.fillText(fmt ? fmt(p.harga_jual) : String(p.harga_jual), dots / 2, c.height - 18);
    return c;
  }

  // Lembar label A4: 3 kolom x 8 baris (70 x 37 mm). items = [{ p, qty }]
  function labelPdf(items, fmt) {
    const { jsPDF } = window.jspdf, d = new jsPDF({ unit: 'mm', format: 'a4' }), CW = 70, CH = 37.1, COLS = 3, ROWS = 8; let n = 0; const imgs = {};
    items.forEach(({ p, qty }) => {
      if (!imgs[p.id]) { const bc = document.createElement('canvas'); draw(bc, p.barcode, { width: 3, height: 80, fontSize: 18 }); imgs[p.id] = { url: bc.toDataURL('image/png'), r: bc.width / bc.height }; }
      for (let k = 0; k < qty; k++, n++) {
        if (n && n % (COLS * ROWS) === 0) d.addPage();
        const i = n % (COLS * ROWS), x = (i % COLS) * CW, y = Math.floor(i / COLS) * CH, im = imgs[p.id], bw = Math.min(CW - 8, (CH - 17) * im.r), bh = bw / im.r;
        d.setDrawColor(210); d.rect(x + 1, y + 1, CW - 2, CH - 2);
        d.setFont('helvetica', 'bold'); d.setFontSize(8); d.text(d.splitTextToSize(String(p.nama), CW - 8).slice(0, 2), x + CW / 2, y + 6, { align: 'center' });
        d.addImage(im.url, 'PNG', x + (CW - bw) / 2, y + 10, bw, bh);
        d.setFontSize(10); d.text(fmt ? fmt(p.harga_jual) : String(p.harga_jual), x + CW / 2, y + CH - 4, { align: 'center' });
      }
    });
    return d.output('blob');
  }

  window.KasirBarcode = { ean13Check, isEan13, genEan13, draw, labelCanvas, labelPdf };
})();
