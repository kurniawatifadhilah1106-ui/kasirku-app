# KasirKu V3 - catatan perubahan

## Urutan memasang (PENTING)
1. **Backup Supabase** dulu (Database > Backups, atau ekspor tabel). Sebaiknya coba dulu di project Supabase salinan.
2. SQL Editor, jalankan **berurutan**: `migrasi_v2.sql` (kalau belum), `migrasi_v3.sql`, `migrasi_v3_tahap2.sql`, lalu `migrasi_v3_perbaikan.sql` dan `migrasi_v3_akun_admin.sql` (patch perbaikan: produksi, stok pecahan, mode rakitan, view audit aman). Masing-masing satu transaksi dan aman diulang; jika error, tidak ada yang berubah.
3. Baru pasang web / APK versi ini (aplikasi memanggil fungsi yang hanya ada setelah migrasi).
4. Build APK: `package-lock.json` sudah diperbarui dan memuat plugin scanner ML Kit. Setelah build APK debug pertama berhasil, workflow boleh dikembalikan dari `npm install` ke `npm ci`.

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
- Tes Playwright (mode demo) sudah dijalankan: 62 dari 62 lulus di Chromium. Ini hanya membuktikan tampilan dan logika demo; database Supabase asli tidak ikut diuji.
- Printer Bluetooth fisik dan scan kemasan asli belum diuji.
- Izin "Unduh laporan" hanya mengatur tombol di aplikasi; data tetap bisa dilihat oleh yang punya izin "Lihat laporan".
- Kolom baru di tabel products / transaction_items perlu `grant select (kolom) ... to authenticated` manual.
- Diskon: aplikasi belum punya fitur diskon, jadi belum ada izin diskon.

## Perbaikan tes (5 Nov 2026)
- Bug: hasil pencarian lama yang datang terlambat menimpa hasil terbaru di tab Barang dan Kasir (`app.js`, penomoran permintaan `seq`/`rseq`).
- Bug demo: data contoh hari ini bisa bertanggal di masa depan sehingga transaksi baru tidak tampil paling atas di Riwayat (`demo.js`).
- Tes disesuaikan dengan tombol V3 (Cetak Struk Bluetooth, Unduh PDF, Bagikan) dan menunggu daftar terfilter sebelum mengecek isinya.

## Kelola akun oleh admin (`migrasi_v3_akun_admin.sql`)
Jalankan sekali di SQL Editor setelah `migrasi_v3_perbaikan.sql` (aman diulang). Menambah: ganti password akun lain, ubah email, konfirmasi email, hapus akun, dan status konfirmasi email di daftar akun.
- Akun baru yang dibuat dari aplikasi otomatis dikonfirmasi, jadi bisa langsung masuk tanpa menunggu email. Untuk akun lama yang terlanjur "belum dikonfirmasi", tekan **Konfirmasi email** di menu Akun.
- Hapus akun hanya untuk akun yang belum punya riwayat (transaksi, shift, aktivitas). Yang sudah punya riwayat ditolak supaya laporan utuh; pakai **Nonaktifkan**.
- Semua dicek di server (izin `akun.edit` / `akun.hapus`); akun admin hanya bisa dikelola admin.
- Disarankan juga mematikan **Authentication > Providers > Email > Confirm email** di Supabase, supaya tidak ada email konfirmasi yang terkirim (dan kena batas kirim email).

## Patch perbaikan V3 (`migrasi_v3_perbaikan.sql`)
- **Stok pecahan**: stok barang dan komponen resep boleh 4 desimal (0,1 atau 0,75 per porsi). Kebutuhan yang membulat ke 0 ditolak dengan pesan jelas.
- **Mode rakitan**: *tanpa stok produk jadi* (bahan/komponen dipotong saat dijual; stok produk tidak dihitung) atau *dengan stok produk jadi* (dibuat lewat Produksi, dijual dari stok jadi). Diatur di menu HPP, tombol Mode stok. Mode hanya bisa kembali ke "tanpa stok" kalau stok produk jadi 0.
- **Menu Produksi** (izin `produksi.lihat/catat/batal`): Petugas Stok bisa mencatat produksi tanpa izin HPP/modal. Modal rata-rata produk jadi dihitung tertimbang; HPP per batch tersimpan. Batal batch hanya kalau belum ada pergerakan stok lanjutan.
- **View aman**: `v_production_runs`, `v_produksi_resep`, `v_audit_log`. Tabel `audit_log` dan `production_runs` tidak bisa dibaca langsung; angka modal disembunyikan tanpa izin `modal.lihat`.
- **Izin**: kombinasi izin yang tidak lengkap (mis. Tambah stok tanpa Lihat stok) ditolak database.
- **Transaksi**: client_id ganda aman walau bersamaan; transaksi V2 lama yang stoknya tidak bisa ditautkan dengan pasti ditolak pembatalannya (stok tidak ditebak).
- **Laporan**: hanya transaksi selesai; tanpa izin `transaksi.semua` filter pegawai lain diabaikan; Stok Barang memuat rakitan dengan stok jadi saja; harga bahan disembunyikan tanpa `modal.lihat`.
- **Terakhir diuji**: `tests/sql/jalankan.sh` (77 pemeriksaan di PostgreSQL 16, termasuk migrasi dijalankan dua kali) dan Playwright 72 tes lulus. Belum diuji: Supabase asli (project salinan), APK, printer Bluetooth, scanner (checklist G di QA_V3_PERBAIKAN.md).
- Catatan: ringkasan/harian/top produk di Laporan masih menghitung seluruh toko untuk pemegang `laporan.lihat`; hanya laporan rinci (Transaksi/Produk) yang dibatasi per pegawai.

## Penguatan keamanan (lanjutan)
Lihat `docs/KEAMANAN.md`. Ringkas: stok tak bisa diubah langsung (admin pun), audit_log kebal diubah (trigger), `anon` dan hak tulis ke tabel sensitif dicabut, akun nonaktif kehilangan akses seketika (juga SELECT pengaturan/kategori/shift), dashboard & laporan dibatasi per pegawai (tanpa `transaksi.semua` hanya data sendiri; Petugas Stok tanpa angka omzet), kasir tetap melihat shift yang berjalan, `client_id` lintas pengguna ditolak, `FOR UPDATE` pada shift saat checkout, `search_path` fungsi diperketat, `CREATE` pada schema `public` dicabut, foto produk dibatasi jpeg/png/webp 2 MB, CSP aktif, sesi dicek ulang tiap 60 dtk, password akun baru minimal 8.
Bagian laporan per pegawai, validasi periode, `FOR UPDATE` shift, penolakan `client_id` lintas pengguna, dan pengetatan `search_path` diadopsi dari paket `kasirku-app-v3-hardened-r3` (digabung; regresi shift & dashboard di paket itu diperbaiki).
- Uji: `tests/sql/jalankan.sh` (SQL, termasuk uji serangan) dan Playwright (`npx playwright test`).
