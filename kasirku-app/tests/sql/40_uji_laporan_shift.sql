-- Laporan per pegawai, validasi periode, akses shift, client_id lintas pengguna. Dijalankan SETELAH 10, 20, 30.
\set ON_ERROR_STOP on
set client_min_messages = notice;
select t.login('00000000-0000-0000-0000-0000000000a1');
select t.ok((select count(*) from public.shifts where waktu_tutup is null) = 1, 'ada 1 shift terbuka (dibuka admin)');

-- kasir: melihat shift yang sedang berjalan (agar tidak terkunci), tapi hanya miliknya sendiri selain itu
select t.login('00000000-0000-0000-0000-0000000000b1');
set role authenticated;
select t.ok((select count(*) from public.shifts where waktu_tutup is null) = 1, 'kasir melihat shift yang sedang berjalan walau dibuka orang lain');
select t.tolak($q$select public.open_shift(0, 'ganda')$q$, 'kasir tidak bisa membuka shift kedua');
select t.ok((select count(*) from public.shifts where user_id <> '00000000-0000-0000-0000-0000000000b1' and waktu_tutup is not null) = 0, 'kasir tidak melihat shift lama milik orang lain');
reset role;
-- pemegang laporan.lihat + transaksi.buat: laporan hanya transaksi miliknya sendiri
select t.login('00000000-0000-0000-0000-0000000000a1');
select public.set_user_access('00000000-0000-0000-0000-0000000000f1', 'custom', array['laporan.lihat', 'transaksi.buat', 'transaksi.lihat'], true, null);
select t.login('00000000-0000-0000-0000-0000000000f1');
select public.create_sale('[{"product_id":2,"jumlah":1}]'::jsonb, 5000, 'tunai', null);
set role authenticated;
select t.ok((select jumlah_transaksi from public.report_summary(current_date, current_date)) = 1 and (select count(*) from public.transactions where status = 'selesai') = 1, 'laporan.lihat tanpa transaksi.semua: report_summary hanya transaksinya sendiri (1)');
select t.ok((select laba_bersih from public.report_summary(current_date, current_date)) is null, 'laba tersembunyi tanpa modal.lihat');
select t.ok((select coalesce(sum(jumlah_transaksi), 0) from public.report_daily(current_date, current_date)) = 1, 'report_daily hanya miliknya');
select t.ok((select jumlah_transaksi from public.dashboard_today()) = 1, 'dashboard hanya miliknya');
reset role;
-- kasir biasa (tanpa laporan.lihat) tidak boleh membuka laporan sama sekali
select t.login('00000000-0000-0000-0000-0000000000b1');
select t.fails($q$select * from public.report_summary(current_date, current_date)$q$, 'izin', 'kasir biasa tanpa laporan.lihat ditolak');
reset role;
select t.login('00000000-0000-0000-0000-0000000000a1');
select t.ok((select jumlah_transaksi from public.report_summary(current_date, current_date)) = (select count(*) from public.transactions where status = 'selesai'), 'admin: report_summary seluruh toko');
-- periode tidak valid
select t.fails($q$select * from public.report_summary(null, current_date)$q$, 'tidak valid', 'periode null ditolak');
select t.fails($q$select * from public.report_summary(current_date, current_date - 1)$q$, 'tidak valid', 'periode terbalik ditolak');
select t.fails($q$select * from public.report_summary(current_date - 400, current_date)$q$, 'tidak valid', 'periode > 366 hari ditolak');
select t.fails($q$select * from public.report_daily(current_date, current_date - 5)$q$, 'tidak valid', 'report_daily: periode terbalik ditolak');
select t.fails($q$select * from public.report_top_products(current_date, current_date, 100000)$q$, 'Batas hasil tidak valid', 'report_top_products: limit di atas 100 ditolak');
select t.fails($q$select * from public.report_top_products(current_date, current_date, 0)$q$, 'Batas hasil tidak valid', 'report_top_products: limit 0 ditolak');
select t.ok((select count(*) from public.report_top_products(current_date, current_date, 5)) >= 0, 'report_top_products: limit 5 diterima');
-- laporan.lihat tanpa transaksi.semua: tetap hanya data sendiri
select t.login('00000000-0000-0000-0000-0000000000a1');
select public.set_user_access('00000000-0000-0000-0000-0000000000f1', 'custom', array['laporan.lihat'], true, null);
select t.login('00000000-0000-0000-0000-0000000000f1');
set role authenticated;
select t.ok((select jumlah_transaksi from public.report_summary(current_date, current_date)) = 1, 'laporan.lihat saja: tetap hanya data sendiri (1 dari banyak)');
select t.ok((select jumlah_transaksi from public.dashboard_today()) = 1, 'dashboard: sama, hanya data sendiri');
reset role;
-- dengan transaksi.semua: lintas kasir
select t.login('00000000-0000-0000-0000-0000000000a1');
select public.set_user_access('00000000-0000-0000-0000-0000000000f1', 'custom', array['laporan.lihat', 'transaksi.lihat', 'transaksi.semua'], true, null);
select t.login('00000000-0000-0000-0000-0000000000f1');
select t.ok((select jumlah_transaksi from public.report_summary(current_date, current_date)) = (select count(*) from public.transactions where status = 'selesai'), 'transaksi.semua: laporan lintas kasir');

-- client_id milik pengguna lain
select t.login('00000000-0000-0000-0000-0000000000a1');
select public.create_sale('[{"product_id":2,"jumlah":1}]'::jsonb, 5000, 'tunai', '20000000-0000-0000-0000-000000000002');
select t.login('00000000-0000-0000-0000-0000000000b1');
select t.fails($q$select public.create_sale('[{"product_id":2,"jumlah":1}]'::jsonb, 5000, 'tunai', '20000000-0000-0000-0000-000000000002')$q$, 'pengguna lain', 'client_id pengguna lain ditolak, ID tidak bocor');
select t.ok((select count(*) from public.transactions where client_id = '20000000-0000-0000-0000-000000000002') = 1, 'tidak ada transaksi ganda lintas pengguna');
select 'selesai-laporan-shift' as info;
