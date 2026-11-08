# KasirKu (web + Android)

Aplikasi kasir berbasis web (Supabase) yang dibungkus jadi aplikasi Android dengan Capacitor.

Mulai dari **[PANDUAN.md](PANDUAN.md)**. Setelah update v2, jalankan **docs/migrasi_v2.sql** di Supabase dulu. Untuk V3 (tahap 1) baca **docs/CATATAN_V3.md**: backup, lalu jalankan **docs/migrasi_v3.sql** lalu **docs/migrasi_v3_tahap2.sql**.

Tes otomatis: `npm ci` lalu `npx playwright test` (mode demo, tanpa Supabase). Uji SQL di PostgreSQL: `PGURL=postgresql://postgres:postgres@localhost:5432 bash tests/sql/jalankan.sh`.

## Database: dua jalur
- **Project baru/kosong:** jalankan `docs/KASIRKU_V3_FULL_SETUP.sql` sekali (dibuat otomatis oleh `scripts/buat-setup-sql.sh` dari file migrasi; tes memastikan hasilnya identik dengan migrasi bertahap).
- **Database lama berisi data:** backup, lalu migrasi bertahap `migrasi_v2` → `migrasi_v3` → `migrasi_v3_tahap2` → `migrasi_v3_perbaikan`.
- Keamanan: `docs/KEAMANAN.md`. Backup/pemulihan: `docs/BACKUP_PEMULIHAN.md`.
