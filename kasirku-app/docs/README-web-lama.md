# KasirKu Web

Versi web dari aplikasi Flutter KasirKu. Memakai database Supabase yang sama (`schema_kasir_terpadu.sql`).

## Cara pakai
1. Supabase > SQL Editor: jalankan `schema_kasir_terpadu.sql` (sekali saja, di project baru).
2. Supabase > Authentication > Users: buat user (email + password).
3. Jadikan admin (default semua user = kasir):
   `update public.profiles set role='admin' where id = (select id from auth.users where email='emailkamu@contoh.com');`
4. Isi `config.js` (Project URL + anon key). Kalau dikosongkan, aplikasi menampilkan form setup saat dibuka.
5. Cukup klik dua kali index.html (butuh internet). Untuk online: upload folder ke Netlify / Vercel / GitHub Pages.

## Fitur
- Dashboard (penjualan hari ini, status stok, perlu restok, stok perlu dicek), Riwayat transaksi + cetak struk, Riwayat stok per barang, Pengaturan toko (admin)
- Login, peran admin/kasir
- Kasir: buka/tutup toko (shift), cari + scan barcode, keranjang, bayar tunai/QRIS/transfer
- Barang: cari, filter kategori, tambah/edit/nonaktifkan, foto, kelola kategori, tambah stok & penyesuaian stok (admin)
- Laporan (admin): harian/mingguan/bulanan, cetak atau simpan sebagai PDF lewat dialog cetak browser

Scan kamera butuh HTTPS atau localhost (tidak jalan dari file://); ketik barcode manual jika perlu.

## Mode demo (tanpa Supabase)
Buka `demo.html` (klik dua kali). Berisi data contoh; semua fitur bisa dicoba, data hilang saat refresh.
Untuk mencoba tampilan kasir (non-admin): buka `demo.html?role=kasir` lewat server lokal / hosting.

## Pembaruan
- Perbaikan bug: keranjang otomatis kosong setelah bayar, struk memuat nama toko & tidak ikut mencetak daftar transaksi, tanda minus di riwayat stok, tab direset saat logout.
- **Mode offline**: kalau internet putus saat aplikasi terbuka, transaksi disimpan di HP dan dikirim otomatis lewat `sync_sale` begitu online (badge "menunggu sinkron", tombol Sinkronkan di tab Profil). Daftar barang terakhir disimpan untuk dipakai saat offline. Syarat: toko sudah dibuka dan halaman Kasir sudah pernah dimuat saat online.
- Kasir: filter kategori. Barang: ringkasan stok & jumlah barang, foto otomatis dikecilkan (lebar 800, kualitas 75).
- Laporan: tab Kustom (pilih tanggal), grafik tren batang, **Unduh PDF** (file langsung terunduh), **Unduh CSV** (buka di Excel), dan tombol Cetak.
- Scan barcode: pakai `BarcodeDetector` bila ada, kalau tidak otomatis memakai library `html5-qrcode` (butuh HTTPS atau localhost).
- Splash screen & tab Profil. Library (supabase-js, jsPDF, html5-qrcode) sudah disertakan di `js/vendor/`, jadi tidak perlu CDN.
- SQL: ditambah `revoke execute ... from public, anon` (bagian 10). Jalankan bagian itu saja jika database sudah terlanjur dibuat.
