# KasirKu V3 — status keamanan

Dasar: daftar risiko yang diberikan pemilik. Setiap baris diuji dengan **serangan nyata** (bukan hanya dibaca), kecuali yang ditandai *manual*.
Uji otomatis: `tests/sql/30_uji_keamanan.sql`, `40_uji_laporan_shift.sql` (PostgreSQL), `tests/keamanan.spec.js` (aplikasi).

| Risiko | Status | Bukti / yang dilakukan |
|---|---|---|
| Pengguna biasa jadi admin | **Tertutup** | UPDATE/INSERT/DELETE `profiles` oleh kasir tidak mengubah apa pun; `set_user_access` ke admin ditolak; pendaftar baru dengan `role: admin` di metadata tetap kasir & nonaktif; hak tulis `profiles` dicabut dari API. |
| Kasir memanggil fitur admin lewat API | **Tertutup** | 20+ RPC sensitif (stok, bahan, resep, produksi, laporan, batal transaksi, `audit`, `sync_sale`) ditolak untuk kasir; `audit()` dan `sync_sale` tidak bisa dieksekusi pengguna. |
| Harga transaksi dimanipulasi | **Tertutup** | `create_sale` memakai harga dari database; `harga_satuan`/`subtotal` kiriman klien diabaikan; jumlah negatif/nol/pecahan, melebihi stok, bayar kurang, metode asing, produk fiktif, dan SQL di `product_id` ditolak. Insert langsung ke transaksi/item ditolak. |
| Stok diubah tanpa izin / minus | **Tertutup** | Stok tidak bisa diubah langsung, **termasuk oleh admin** (trigger; sebelumnya admin bisa); hanya lewat fungsi yang mencatat pergerakan. `CHECK stok >= 0` + penolakan jual melebihi stok. |
| Kasir membaca modal / ubah resep | **Tertutup** | Kolom `harga_beli` tidak bisa di-select; tabel HPP kosong bagi kasir; `hpp_hitung` tidak membocorkan; resep tidak bisa diubah. |
| Bukti pembayaran | **Tidak ada fitur** | Aplikasi tidak menyimpan bukti pembayaran. Satu-satunya bucket: foto produk (publik, memang untuk katalog). Dibatasi **jpeg/png/webp, maks 2 MB** (tanpa SVG). Jangan menyimpan bukti privat di bucket ini. |
| Laporan tanpa izin | **Tertutup** | Laporan & dashboard butuh izin; tanpa `transaksi.semua` hanya data milik sendiri; periode divalidasi (maks 366 hari); laba/modal tersembunyi tanpa `modal.lihat`. Petugas Stok: tanpa angka omzet sama sekali. |
| Pembatalan transaksi | **Tertutup** | Butuh `transaksi.batal`; alasan wajib; stok kembali persis (diuji transaksi campuran); transaksi V2 lama yang stoknya tak bisa ditautkan ditolak (stok tidak ditebak); dua kali batal ditolak. |
| Audit log diubah/dihapus | **Tertutup di database** | Tidak bisa ditulis/diubah/dihapus/TRUNCATE lewat API; **trigger** menolak UPDATE/DELETE/TRUNCATE bahkan dari pemilik/service_role. Pemilik database yang sengaja mematikan trigger masih bisa; untuk bukti kuat simpan cadangan di luar (lihat backup). |
| Backup | **Tersedia, perlu Anda aktifkan** | `.github/workflows/backup-db.yml` + `docs/BACKUP_PEMULIHAN.md` (terenkripsi; alur pulih teruji lokal). Isi secret dan uji pemulihan bulanan. |
| Kunci `service_role` di aplikasi | **Aman** | Tes memindai `www/` dan `android/`: tidak ada `service_role`, `sb_secret_`, maupun JWT ber-role service_role. Hanya anon/publishable key. |
| Storage privat | **Lihat baris bukti pembayaran** | Tidak ada data privat di Storage. |
| RPC sensitif dipanggil tanpa izin | **Tertutup** | Lihat baris kedua; `anon` dicabut dari semua tabel/fungsi; hak INSERT/UPDATE/DELETE/TRUNCATE ke tabel transaksi/stok/audit dicabut (lapis kedua di bawah RLS). `CREATE` pada schema `public` dicabut; `search_path` fungsi `SECURITY DEFINER` = `pg_catalog, public, pg_temp`. |
| Ubah role/status sendiri | **Tertutup** | Lihat baris pertama; mengubah izin sendiri & memberi izin yang tak dimiliki ditolak; kombinasi izin tidak lengkap ditolak. |
| Login brute-force / akun tak sah | **Manual (Supabase)** | Tidak bisa dijamin kode aplikasi. Atur di Supabase → Authentication: *Rate limits*, aktifkan **CAPTCHA**, **Leaked password protection**, password minimal 8 (aplikasi sudah memaksa 8 untuk akun baru). Pendaftar baru otomatis **nonaktif** sampai admin mengaktifkan. |
| XSS / validasi input | **Teruji** | Nama/keterangan berisi skrip diisi ke produk, kategori, bahan, resep, toko, akun, alasan batal, catatan produksi; 10 layar + detail struk dibuka: tidak ada yang dieksekusi. **CSP** diaktifkan (tanpa `unsafe-eval`, tanpa skrip/handler inline). Jika memakai domain Supabase kustom, tambahkan ke `connect-src` di `www/index.html`. |
| Sesi akun nonaktif | **Tertutup** | Server memeriksa status aktif di **setiap** permintaan (akun nonaktif: tidak melihat produk/transaksi/toko/shift, semua RPC ditolak). Aplikasi juga memeriksa ulang tiap 60 dtk & saat kembali ke aplikasi, lalu keluar otomatis; perubahan izin berlaku tanpa login ulang. |
| Transaksi gagal tercatat berhasil | **Teruji** | Tes "tanpa internet: bayar ditolak, tidak ada antrean offline"; `client_id` mencegah transaksi ganda (juga saat bersamaan); `client_id` milik pengguna lain ditolak tanpa membocorkan ID. |
| Dependensi | **Produksi bersih** | `npm audit --omit=dev`: 0 kerentanan. Sisa temuan hanya alat build (`@capacitor/assets`, `serve`) yang tidak ikut ke aplikasi; perbaikannya butuh pembaruan mayor. Aktifkan Dependabot di GitHub. |

## Batas klaim
Ini bukan sertifikasi keamanan dan bukan pentest Supabase asli. Tes database memakai PostgreSQL 16 dengan tiruan ringan Supabase (role, `auth.uid()`); RLS dan hak akses di Supabase asli tetap perlu diuji di project salinan. Belum diuji: build APK, printer Bluetooth, scanner, dan perilaku CSP di WebView perangkat nyata.
