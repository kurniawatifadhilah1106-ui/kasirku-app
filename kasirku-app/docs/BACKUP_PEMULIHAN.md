# Backup & pemulihan KasirKu

## Yang dicadangkan
Workflow `.github/workflows/backup-db.yml` membuat cadangan **schema `public`** (produk, stok, transaksi, shift, resep/HPP, produksi, audit, profil, beserta fungsi, kebijakan RLS, trigger, dan hak akses) dengan `pg_dump`, **dienkripsi AES-256**, disimpan sebagai artifact GitHub selama 30 hari.

Tidak termasuk: akun login (`auth.users`, milik Supabase Auth), file foto di Storage, dan konfigurasi Supabase. Untuk itu andalkan backup bawaan Supabase (paket Pro: harian; PITR: add-on) dan simpan salinan foto produk bila penting.

> Paket gratis Supabase **tidak** punya backup otomatis. Tanpa workflow ini data transaksi tidak punya cadangan sama sekali.

## Pasang (sekali)
1. Repositori GitHub harus **privat**.
2. Supabase → Project Settings → Database → *Connection string* → pilih **Session pooler** → salin (isi password database).
3. GitHub → Settings → Secrets and variables → Actions → New repository secret:
   - `SUPABASE_DB_URL` = connection string tadi
   - `BACKUP_PASSPHRASE` = kata sandi acak, minimal 16 karakter. **Simpan juga di pengelola password / catatan fisik.** Tanpa ini cadangan tidak bisa dibuka dan tidak ada cara memulihkannya.
4. Actions → *Backup database (terenkripsi)* → Run workflow. Pastikan hijau dan artifact `kasirku-backup-...` muncul.

## Pulihkan data di project yang SAMA (akun login masih ada)
> **Coba dulu di project salinan.** Langkah 2 menghapus seluruh schema `public` lalu mengisinya dari cadangan; data yang dibuat setelah tanggal cadangan hilang.

```bash
# 1. unduh artifact (zip) dari GitHub Actions, ekstrak, lalu dekripsi (diminta BACKUP_PASSPHRASE)
gpg --output pulih.dump --decrypt kasirku-backup-YYYYMMDD-HHMM.dump.gpg

# 2. ganti schema public dengan isi cadangan, SATU TRANSAKSI: gagal = tidak ada yang berubah
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -c "drop schema public cascade"
pg_restore --dbname "$SUPABASE_DB_URL" --single-transaction --exit-on-error --no-owner pulih.dump

# 3. pasang ulang kebijakan Storage foto produk (ikut terhapus oleh langkah 2)
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f docs/pulihkan_storage_policy.sql
```
Setelah itu login sebagai admin, cek Riwayat transaksi dan Stok, lalu jalankan satu transaksi uji.

**Jangan** memakai `pg_restore --clean`: pemulihan berhenti di tengah (kebijakan Storage bergantung pada fungsi `public`) dan meninggalkan database setengah rusak. Hal ini ditemukan saat pengujian.

## Belum didukung / belum diuji
- Memulihkan ke project Supabase **baru**: tabel `profiles` terhubung ke `auth.users`, dan ID akun di project baru berbeda. Untuk kasus ini gunakan backup bawaan Supabase, atau hubungi pembuat aplikasi sebelum mencoba.
- Pemulihan di Supabase asli. Alur di atas diuji di PostgreSQL 16 lokal (dump → enkripsi → dekripsi → hapus schema → pulihkan): jumlah baris di 7 tabel dan checksum transaksi identik, hak akses (anon/authenticated) dan trigger audit kembali, passphrase salah ditolak. Perbedaan versi/ekstensi Supabase bisa muncul, karena itu uji di project salinan.

## Uji pemulihan (wajib, tiap bulan)
Cadangan yang belum pernah diuji pulih belum bisa dianggap cadangan. Pulihkan ke project Supabase **terpisah** dan bandingkan jumlah baris `transactions`, `products`, `audit_log`.
