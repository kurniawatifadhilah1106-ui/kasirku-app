# KasirKu (web + Android)

Aplikasi kasir berbasis web (Supabase) yang dibungkus jadi aplikasi Android dengan Capacitor.

Mulai dari **[PANDUAN.md](PANDUAN.md)**. Setelah update v2, jalankan **docs/migrasi_v2.sql** di Supabase dulu. Untuk V3 (tahap 1) baca **docs/CATATAN_V3.md**: backup, lalu jalankan **docs/migrasi_v3.sql** lalu **docs/migrasi_v3_tahap2.sql**.

Tes otomatis: `npm install` lalu `npx playwright test` (mode demo, tanpa Supabase). Uji SQL di PostgreSQL: `PGURL=postgresql://postgres:postgres@localhost:5432 bash tests/sql/jalankan.sh`.
