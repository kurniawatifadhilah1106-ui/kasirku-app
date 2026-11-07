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
echo "== uji perbaikan"; out=$(psql "$PGURL/$DB" -q -f tests/sql/10_uji_perbaikan.sql 2>&1 || true); echo "$out" | grep -E "lulus|GAGAL|ERROR" | sed 's/^psql:[^ ]* //'
echo "== uji migrasi ulang"; out2=$(psql "$PGURL/$DB" -q -f tests/sql/20_uji_migrasi_ulang.sql 2>&1 || true); echo "$out2" | grep -E "lulus|GAGAL|ERROR" | sed 's/^psql:[^ ]* //'
if echo "$out$out2" | grep -qE "GAGAL|ERROR"; then echo "ADA YANG GAGAL"; exit 1; fi
echo "SEMUA UJI SQL LULUS ($(echo "$out$out2" | grep -c lulus) pemeriksaan)"
