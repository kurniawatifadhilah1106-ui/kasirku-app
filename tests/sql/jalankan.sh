#!/usr/bin/env bash
# Uji SQL di PostgreSQL SUNGGUHAN (tiruan Supabase ringan: role + auth.uid()).
# Pemakaian:  PGURL=postgresql://postgres:postgres@localhost:5432 bash tests/sql/jalankan.sh
# Butuh: psql dan server PostgreSQL 15+ yang bisa membuat database baru. Jalankan dari akar proyek.
set -euo pipefail
: "${PGURL:?isi PGURL, mis. postgresql://postgres:postgres@localhost:5432}"
DB=kasir_uji
psql "$PGURL/postgres" -q -c "drop database if exists $DB" -c "create database $DB"
run() { psql "$PGURL/$DB" -v ON_ERROR_STOP=1 -q -f "$1" 2>&1 | grep -E "ERROR|GAGAL|lulus|error" || true; }
for f in tests/sql/00_shim_supabase.sql docs/schema_kasir_terpadu.sql docs/migrasi_v2.sql docs/migrasi_v3.sql docs/migrasi_v3_tahap2.sql docs/migrasi_v3_perbaikan.sql; do
  echo "== $f"; psql "$PGURL/$DB" -v ON_ERROR_STOP=1 -q -f "$f" >/dev/null
done
echo "== setup lengkap == migrasi bertahap?"
FULL=$(mktemp /tmp/full_setup.XXXXXX.sql); bash scripts/buat-setup-sql.sh "$FULL" >/dev/null
psql "$PGURL/postgres" -q -c "drop database if exists ${DB}_full" -c "create database ${DB}_full"
psql "$PGURL/${DB}_full" -v ON_ERROR_STOP=1 -q -f tests/sql/00_shim_supabase.sql >/dev/null 2>&1; psql "$PGURL/${DB}_full" -v ON_ERROR_STOP=1 -q -f "$FULL" >/dev/null
pg_dump -s "$PGURL/$DB" | grep -vE '^(--|\\restrict|\\unrestrict|$)' > /tmp/skema_bertahap.sql; pg_dump -s "$PGURL/${DB}_full" | grep -vE '^(--|\\restrict|\\unrestrict|$)' > /tmp/skema_full.sql
diff -q /tmp/skema_bertahap.sql /tmp/skema_full.sql >/dev/null && echo "lulus: skema setup lengkap identik dengan migrasi bertahap" || { echo "GAGAL: skema setup lengkap berbeda dari migrasi bertahap"; exit 1; }
echo "== uji perbaikan"; out=$(psql "$PGURL/$DB" -q -f tests/sql/10_uji_perbaikan.sql 2>&1 || true); echo "$out" | grep -E "lulus|GAGAL|ERROR" | sed 's/^psql:[^ ]* //'
echo "== uji migrasi ulang"; out2=$(psql "$PGURL/$DB" -q -f tests/sql/20_uji_migrasi_ulang.sql 2>&1 || true); echo "$out2" | grep -E "lulus|GAGAL|ERROR" | sed 's/^psql:[^ ]* //'
echo "== uji keamanan (serangan sebagai kasir/anon/akun nonaktif)"; out3=$(psql "$PGURL/$DB" -q -f tests/sql/30_uji_keamanan.sql 2>&1 || true); echo "$out3" | grep -E "lulus|GAGAL|ERROR" | sed 's/^psql:[^ ]* //'
echo "== uji laporan per pegawai, shift, client_id"; out4=$(psql "$PGURL/$DB" -q -f tests/sql/40_uji_laporan_shift.sql 2>&1 || true); echo "$out4" | grep -E "lulus|GAGAL|ERROR" | sed 's/^psql:[^ ]* //'
if echo "$out$out2$out3$out4" | grep -qE "GAGAL|ERROR"; then echo "ADA YANG GAGAL"; exit 1; fi
echo "SEMUA UJI SQL LULUS ($(echo "$out$out2$out3$out4" | grep -c lulus) pemeriksaan)"
