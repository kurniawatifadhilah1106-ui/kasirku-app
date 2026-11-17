#!/usr/bin/env bash
# Menyusun docs/KASIRKU_V3_FULL_SETUP.sql (instalasi BARU) dari file-file sumber, urutan tetap.
# Database lama yang sudah berisi data: jalankan file migrasi satu per satu (lihat docs/CATATAN_V3.md), JANGAN file ini.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-docs/KASIRKU_V3_FULL_SETUP.sql}"
{
  echo "-- KASIRKU V3 - SETUP LENGKAP untuk project Supabase BARU/KOSONG."
  echo "-- Dihasilkan otomatis oleh scripts/buat-setup-sql.sh. Jangan diedit; ubah file sumber lalu jalankan skrip itu."
  echo "-- Jangan dijalankan pada database yang sudah berisi data (bukan skrip upgrade)."
  for f in schema_kasir_terpadu migrasi_v2 migrasi_v3 migrasi_v3_tahap2 migrasi_v3_perbaikan migrasi_v3_akun_admin; do
    printf '\n-- =====================================================================\n-- SUMBER: docs/%s.sql\n-- =====================================================================\n' "$f"
    cat "docs/$f.sql"
  done
} > "$OUT"
echo "Dibuat: $OUT ($(wc -l < "$OUT") baris)"
