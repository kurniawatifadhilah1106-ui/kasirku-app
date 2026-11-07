\set ON_ERROR_STOP on
set client_min_messages = notice;
\i docs/migrasi_v3_perbaikan.sql
select t.login('00000000-0000-0000-0000-0000000000a1');
select t.ok((select stok_tertaut from public.transactions where id = (select max(id) from public.transactions)) = false, 'migrasi ulang aman; transaksi lama tanpa tautan stok ditandai tidak tertaut');
select t.ok((select count(*) from public.transactions where stok_tertaut) = 3, 'transaksi baru (V3) tetap tertaut');
select t.fails('select public.batalkan_transaksi((select max(id) from public.transactions), ''coba batal lama'')', 'tidak dapat ditautkan', 'transaksi V2 lama ditolak dibatalkan otomatis');
select t.ok(t.num('select stok from public.products where id=2') = 60, 'stok tidak ditebak/diubah saat ditolak');
select t.ok((select status from public.transactions where id = (select max(id) from public.transactions)) = 'selesai', 'status transaksi lama tidak berubah');
select t.ok(t.num('select stok from public.products where id=3') = 18, 'data setelah migrasi ulang utuh (stok jadi 18)');
