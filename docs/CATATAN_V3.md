# KasirKu V3 - catatan perubahan

## Urutan memasang (PENTING)
1. **Backup Supabase** dulu (Database > Backups, atau ekspor tabel). Sebaiknya coba dulu di project Supabase salinan.
2. SQL Editor, jalankan **berurutan**: `migrasi_v2.sql` (kalau belum), `migrasi_v3.sql`, lalu `migrasi_v3_tahap2.sql`. Masing-masing satu transaksi dan aman diulang; jika error, tidak ada yang berubah.
3. Baru pasang web / APK versi ini (aplikasi memanggil fungsi yang hanya ada setelah migrasi).
4. Build APK: workflow sekarang memakai `npm install` (plugin scanner baru belum ada di package-lock.json). Setelah build pertama berhasil, boleh jalankan `npm install` di komputer lalu commit `package-lock.json` yang baru dan kembalikan ke `npm ci`.

## Yang dikerjakan
| Area | Perubahan |
|---|---|
| Hak akses | Peran awal Admin / Kasir / Petugas Stok / Custom; izin per fitur (Lihat/Tambah/Edit/Hapus) + izin khusus (ubah harga jual, lihat modal & laba, cetak ulang struk, lihat transaksi semua pegawai, unduh laporan, lihat audit). Dicek di database (RLS + fungsi), bukan hanya menyembunyikan menu. Tidak bisa mengubah akses sendiri, dan non-admin tidak bisa memberi izin yang tidak ia punya |
| Keamanan | Kolom modal (harga_beli) ditutup dari akses API langsung; laba tidak dikirim ke yang tak berizin; sync_sale dikunci; kunci anti-transaksi-ganda; struk memakai data tersimpan di server |
| HPP | Bahan takaran + stok; resep campuran (barang toko utuh + bahan takaran); modal asli vs patokan harga; buat/hubungkan produk; stok berkurang otomatis |
| Transaksi | Pembatalan (alasan wajib, stok dan bahan dikembalikan, laporan/dashboard/tutup kas mengabaikan transaksi batal) |
| Audit | Harga jual, modal, stok, pembatalan, pengaturan toko, akun/izin, resep |
| Toko | Kolom deskripsi (tampil di header laporan); ukuran kertas per printer (per HP) |
| Struk | Setelah bayar: Cetak Bluetooth, Unduh PDF, Bagikan, Selesai; juga dari Riwayat (sesuai izin) |
| Laporan | Jenis: Ringkasan, Transaksi, Penjualan per produk, Stok barang, Stok bahan; periode, filter kategori/produk/kasir, pilih kolom, Portrait/Landscape, pratinjau, PDF A4 (header berulang, nomor halaman) dan CSV; tanpa cetak langsung |
| Unduh | PDF/CSV tersimpan ke Download/KasirKu (Android 10+) atau pemilih lokasi (Android 9-), lalu muncul lokasi dan tombol Buka file |
| Printer | Hanya untuk struk (cetak label thermal dihapus); sambung ulang otomatis sekali jika gagal terhubung (tidak mencetak dobel) |
| Scanner | ML Kit native (Android) dengan cadangan kamera web + ketik manual; tombol dadu dihapus |
| Offline | Seluruh kode antrean offline dihapus (full online) |

## Catatan jujur: belum teruji
- SQL belum dijalankan di Postgres/Supabase (tidak tersedia saat penyusunan).
- Kode Java (FileSaverPlugin, perubahan BtPrinterPlugin) belum dikompilasi; plugin ML Kit belum pernah di-build.
- Tes Playwright sudah ditulis/diperbarui tetapi belum dijalankan. Logika dicek dengan simulasi Node (demo.js) dan harness render DOM tiruan: 0 error.
- Printer Bluetooth fisik dan scan kemasan asli belum diuji.
- Izin "Unduh laporan" hanya mengatur tombol di aplikasi; data tetap bisa dilihat oleh yang punya izin "Lihat laporan".
- Kolom baru di tabel products / transaction_items perlu `grant select (kolom) ... to authenticated` manual.
- Diskon: aplikasi belum punya fitur diskon, jadi belum ada izin diskon.
