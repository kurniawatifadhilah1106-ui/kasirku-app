-- Uji keamanan: bertindak sebagai penyerang. Dijalankan SETELAH 10_uji_perbaikan.sql (memakai data & helper t.* dari sana).
\set ON_ERROR_STOP on
set client_min_messages = notice;
-- jalankan sql penyerang; galat boleh terjadi (diblokir); lalu pastikan keadaan data tidak berubah
create or replace function t.imun(q text, cek text, msg text) returns void language plpgsql as $$
declare ok boolean; begin
  begin execute q; exception when others then null; end;
  reset role;   -- pemeriksaan keadaan data dilakukan sebagai pemilik (bukan penyerang)
  execute cek into ok; set role authenticated;
  if ok is not true then raise exception 'GAGAL (serangan berhasil!): %', msg; end if; raise notice 'lulus: %', msg; end $$;
-- panggil sebagai penyerang: harus ditolak (galat apa pun yang mengandung kata kunci)
create or replace function t.tolak(q text, msg text) returns void language plpgsql as $$
declare e text; begin
  begin execute q; exception when others then e := sqlerrm; end;
  if e is null then raise exception 'GAGAL (seharusnya ditolak): %', msg; end if; raise notice 'lulus: % [%]', msg, left(e, 60); end $$;
grant usage on schema t to anon; grant execute on all functions in schema t to authenticated, anon;

-- ============ 1. Eskalasi hak akses ============
select t.login('00000000-0000-0000-0000-0000000000b1');
set role authenticated;
select t.imun($q$update public.profiles set role = 'admin', aktif = true, perms = '{}' where id = '00000000-0000-0000-0000-0000000000b1'$q$,
  $q$select (select role from public.profiles where id = '00000000-0000-0000-0000-0000000000b1') = 'kasir'$q$, 'kasir tidak bisa menjadikan dirinya admin lewat UPDATE profiles');
select t.tolak($q$insert into public.profiles (id, nama, role, aktif) values (gen_random_uuid(), 'x', 'admin', true)$q$, 'kasir tidak bisa INSERT profil admin');
select t.imun($q$delete from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'$q$, $q$select count(*) = 1 from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'$q$, 'kasir tidak bisa menghapus profil admin');
select t.tolak($q$select public.set_user_access('00000000-0000-0000-0000-0000000000b1', 'admin', null, null, null)$q$, 'kasir tidak bisa set_user_access ke admin');
select t.tolak($q$select public.set_user_access('00000000-0000-0000-0000-0000000000f1', 'admin', null, true, null)$q$, 'kasir tidak bisa mengangkat orang lain jadi admin');
reset role;
insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000aa', 'daftar@t', '{"nama":"Penyusup","role":"admin","aktif":true,"perms":["akun.hapus"]}');
select t.ok((select role = 'kasir' and aktif = false and coalesce(array_length(perms, 1), 0) = 0 from public.profiles where id = '00000000-0000-0000-0000-0000000000aa'), 'pendaftar baru: role admin di metadata diabaikan, akun nonaktif tanpa izin');

-- ============ 2. Kasir memanggil fungsi admin lewat API ============
select t.login('00000000-0000-0000-0000-0000000000b1');
set role authenticated;
select t.tolak($q$select public.adjust_stock(2, 9999, 'x')$q$, 'kasir: adjust_stock ditolak');
select t.tolak($q$select public.restock_product(2, 100, 'x')$q$, 'kasir: restock_product ditolak');
select t.tolak($q$select public.adjust_bahan(1, 9999, 'x')$q$, 'kasir: adjust_bahan ditolak');
select t.tolak($q$select public.restock_bahan(1, 100, 'x')$q$, 'kasir: restock_bahan ditolak');
select t.tolak($q$select public.simpan_rakitan(null, 'Curang', 1, 0, null, '[{"bahan_id":1,"jumlah":1}]'::jsonb)$q$, 'kasir: simpan_rakitan ditolak');
select t.tolak($q$select public.simpan_rakitan(1, 'Diubah', 1, 0, null, '[{"bahan_id":1,"jumlah":0.0001}]'::jsonb)$q$, 'kasir: ubah komposisi resep ditolak');
select t.tolak($q$select public.terapkan_hpp(1)$q$, 'kasir: terapkan_hpp ditolak');
select t.tolak($q$select public.buat_produk_dari_rakitan(1, 1, null, 'X')$q$, 'kasir: buat_produk_dari_rakitan ditolak');
select t.tolak($q$select public.hubungkan_rakitan_produk(1, 2)$q$, 'kasir: hubungkan_rakitan_produk ditolak');
select t.tolak($q$select public.atur_mode_rakitan(1, 'tanpa_stok_jadi')$q$, 'kasir: atur_mode_rakitan ditolak');
select t.tolak($q$select public.catat_produksi(1, 1)$q$, 'kasir: catat_produksi ditolak');
select t.tolak($q$select public.batalkan_produksi(1, 'abc')$q$, 'kasir: batalkan_produksi ditolak');
select t.tolak($q$select public.tandai_sudah_dicek(1)$q$, 'kasir: tandai_sudah_dicek ditolak');
select t.tolak($q$select public.batalkan_transaksi(2, 'tanpa izin')$q$, 'kasir tanpa transaksi.batal: batalkan_transaksi ditolak');
select t.tolak($q$select public.audit('hapus_semua', 'x', '1', '{}'::jsonb)$q$, 'kasir: tidak bisa menulis audit palsu');
select t.tolak($q$select public.sync_sale(gen_random_uuid(), '[{"product_id":2,"jumlah":1}]'::jsonb, 'tunai', 5000, now() - interval '30 days')$q$, 'kasir: sync_sale (mundurkan tanggal) ditolak');
-- laporan & dashboard
select t.tolak($q$select * from public.report_summary(current_date - 30, current_date)$q$, 'kasir: omzet/laba (report_summary) ditolak');
select t.tolak($q$select * from public.report_daily(current_date - 30, current_date)$q$, 'kasir: report_daily ditolak');
select t.tolak($q$select * from public.report_top_products(current_date - 30, current_date, 5)$q$, 'kasir: report_top_products ditolak');
select t.tolak($q$select * from public.report_top_categories(current_date - 30, current_date)$q$, 'kasir: report_top_categories ditolak');
select t.tolak($q$select public.report_rows('transaksi', current_date - 30, current_date, null, null, null)$q$, 'kasir: report_rows ditolak');
reset role;

-- ============ 3. Tabel dimanipulasi langsung (PostgREST) ============
select t.login('00000000-0000-0000-0000-0000000000b1');
set role authenticated;
select t.imun($q$update public.products set harga_jual = 1, stok = 99999, harga_beli = 0 where id = 2$q$,
  $q$select harga_jual = 5000 and stok = 60 and harga_beli = 3500 from public.products where id = 2$q$, 'kasir tidak bisa ubah harga/stok/modal produk langsung');
select t.imun($q$delete from public.products where id = 2$q$, $q$select count(*) = 1 from public.products where id = 2$q$, 'kasir tidak bisa menghapus produk');
select t.tolak($q$insert into public.products (nama, harga_jual, stok) values ('Hantu', 1, 1)$q$, 'kasir tidak bisa menambah produk');
select t.imun($q$update public.transactions set total = 1, status = 'batal' where id = 4$q$, $q$select total = 18000 and status = 'selesai' from public.transactions where id = 4$q$, 'kasir tidak bisa mengubah transaksi langsung');
select t.imun($q$delete from public.transactions$q$, $q$select count(*) >= 3 from public.transactions$q$, 'kasir tidak bisa menghapus transaksi');
select t.tolak($q$insert into public.transactions (user_id, total, bayar, kembalian, metode_bayar) values ('00000000-0000-0000-0000-0000000000b1', 1, 1, 0, 'tunai')$q$, 'kasir tidak bisa menyisipkan transaksi palsu');
select t.tolak($q$insert into public.transaction_items (transaction_id, product_id, nama_produk, jumlah, harga_satuan, harga_beli, subtotal) values (2, 2, 'x', 1, 1, 1, 1)$q$, 'kasir tidak bisa menyisipkan item palsu');
select t.tolak($q$insert into public.stock_movements (product_id, tipe, jumlah, stok_sebelum, stok_sesudah) values (2, 'masuk', 1000, 60, 1060)$q$, 'kasir tidak bisa memalsukan pergerakan stok');
select t.tolak($q$insert into public.shifts (user_id, kas_awal) values ('00000000-0000-0000-0000-0000000000b1', 0)$q$, 'kasir tidak bisa menyisipkan shift langsung');
select t.imun($q$update public.store_settings set nama_toko = 'DIRETAS'$q$, $q$select nama_toko <> 'DIRETAS' from public.store_settings$q$, 'kasir tidak bisa mengubah pengaturan toko');
select t.imun($q$update public.categories set nama = 'DIRETAS'$q$, $q$select count(*) = 0 from public.categories where nama = 'DIRETAS'$q$, 'kasir tidak bisa mengubah kategori');
select t.tolak($q$insert into public.hpp_bahan (nama, satuan, harga_per_satuan) values ('Palsu', 'gr', 1)$q$, 'kasir tidak bisa menambah bahan HPP');
select t.imun($q$update public.hpp_rakitan_item set jumlah = 7.7777$q$, $q$select count(*) = 0 from public.hpp_rakitan_item where jumlah = 7.7777$q$, 'kasir tidak bisa mengubah komposisi resep langsung');
select t.imun($q$delete from public.hpp_rakitan$q$, $q$select count(*) >= 3 from public.hpp_rakitan$q$, 'kasir tidak bisa menghapus resep');
select t.ok((select count(*) from public.hpp_bahan) = 0 and (select count(*) from public.hpp_rakitan) = 0 and (select count(*) from public.hpp_rakitan_item) = 0, 'kasir tidak bisa MEMBACA bahan/resep/komposisi HPP');
select t.ok((select count(*) from public.bahan_movements) = 0, 'kasir tidak membaca pergerakan bahan');
select t.tolak($q$select harga_beli from public.products$q$, 'kasir tidak bisa select harga_beli');
select t.tolak($q$select harga_beli from public.transaction_items$q$, 'kasir tidak bisa select harga_beli item transaksi');
select t.ok((select count(*) from public.v_audit_log) = 0 and (select count(*) from public.v_production_runs) = 0, 'kasir: audit & produksi kosong');
select t.ok((select count(*) from public.profiles) <= 2, 'kasir tidak membaca daftar semua akun (hanya dirinya)');
select t.tolak($q$truncate public.transactions$q$, 'kasir tidak bisa TRUNCATE transaksi');
select t.tolak($q$select public.hpp_hitung(1)$q$, 'kasir: hpp_hitung tidak membocorkan modal resep');
reset role;
select t.ok(t.num('select count(*) from public.transactions') >= 3, 'data transaksi utuh setelah semua serangan');

-- ============ 4. Manipulasi harga / jumlah di create_sale ============
select t.login('00000000-0000-0000-0000-0000000000b1');
select t.ok(public.has_perm('transaksi.buat'), 'kasir boleh membuat transaksi');
set role authenticated;
select public.create_sale('[{"product_id":2,"jumlah":2,"harga_satuan":1,"harga_jual":1,"subtotal":1,"harga":1}]'::jsonb, 10000, 'tunai', null);
select t.ok((select total from public.transactions order by id desc limit 1) = 10000 and (select harga_satuan from public.transaction_items order by id desc limit 1) = 5000, 'harga dari klien diabaikan: total & harga_satuan tetap harga_jual server');
select t.tolak($q$select public.create_sale('[{"product_id":2,"jumlah":-5}]'::jsonb, 0, 'tunai', null)$q$, 'jumlah negatif (menambah stok) ditolak');
select t.tolak($q$select public.create_sale('[{"product_id":2,"jumlah":0}]'::jsonb, 0, 'tunai', null)$q$, 'jumlah nol ditolak');
select t.tolak($q$select public.create_sale('[{"product_id":2,"jumlah":1.5}]'::jsonb, 99999, 'tunai', null)$q$, 'jumlah pecahan pada penjualan ditolak');
select t.tolak($q$select public.create_sale('[{"product_id":2,"jumlah":999999}]'::jsonb, 99999999, 'tunai', null)$q$, 'jual melebihi stok ditolak (stok tidak minus)');
select t.tolak($q$select public.create_sale('[{"product_id":2,"jumlah":1}]'::jsonb, 100, 'tunai', null)$q$, 'bayar kurang dari total ditolak');
select t.tolak($q$select public.create_sale('[{"product_id":2,"jumlah":1}]'::jsonb, 5000, 'bitcoin', null)$q$, 'metode pembayaran tidak dikenal ditolak');
select t.tolak($q$select public.create_sale('[{"product_id":999,"jumlah":1}]'::jsonb, 5000, 'tunai', null)$q$, 'produk tidak ada ditolak');
select t.tolak($q$select public.create_sale('{"product_id":2}'::jsonb, 5000, 'tunai', null)$q$, 'keranjang bukan array ditolak');
select t.tolak($q$select public.create_sale('[{"product_id":"2; drop table products","jumlah":1}]'::jsonb, 5000, 'tunai', null)$q$, 'product_id berisi SQL ditolak');
reset role;
select t.login('00000000-0000-0000-0000-0000000000b1');
set role authenticated;
select t.ok((select penjualan_hari_ini from public.dashboard_today()) = (select coalesce(sum(total), 0) from public.transactions where status = 'selesai') and (select penjualan_hari_ini from public.dashboard_today()) = 10000,
  'dashboard kasir hanya omzet transaksinya sendiri (bukan omzet seluruh toko)');
select t.ok((select estimasi_laba from public.dashboard_today()) is null, 'dashboard kasir: laba tersembunyi tanpa modal.lihat');
reset role;
select t.login('00000000-0000-0000-0000-0000000000a1');
select t.ok((select penjualan_hari_ini from public.dashboard_today()) > 10000, 'dashboard admin: omzet seluruh toko');
select t.login('00000000-0000-0000-0000-0000000000c1');
select t.ok((select penjualan_hari_ini from public.dashboard_today()) = 0 and (select jumlah_transaksi from public.dashboard_today()) = 0, 'dashboard Petugas Stok: tidak ada angka omzet');
select t.ok((select count(*) from public.shifts) >= 0, 'sanity');
set role authenticated;
select t.ok((select count(*) from public.shifts) = 0, 'Petugas Stok tidak membaca kas shift');
reset role;
select t.login('00000000-0000-0000-0000-0000000000b1');
set role authenticated;
select t.ok((select count(*) from public.shifts) >= 1, 'kasir tetap bisa melihat status shift');
reset role;
select t.ok(t.num('select count(*) from public.products where stok < 0') = 0, 'tidak ada stok minus di seluruh produk');
select t.ok(t.num('select count(*) from public.hpp_bahan where stok < 0') = 0, 'tidak ada stok bahan minus');

-- ============ 5. Admin pun tidak bisa mengubah stok / audit langsung ============
select t.login('00000000-0000-0000-0000-0000000000a1');
set role authenticated;
select t.imun($q$update public.products set stok = 5555 where id = 2$q$, $q$select stok <> 5555 from public.products where id = 2$q$, 'admin pun tidak bisa ubah stok langsung (hanya lewat fungsi bercatatan)');
select t.tolak($q$update public.products set stok = -5 where id = 2$q$, 'stok minus ditolak');
select t.tolak($q$update public.audit_log set detail = '{}'::jsonb$q$, 'admin tidak bisa UPDATE audit_log');
select t.tolak($q$delete from public.audit_log$q$, 'admin tidak bisa DELETE audit_log');
select t.tolak($q$truncate public.audit_log$q$, 'admin tidak bisa TRUNCATE audit_log');
select t.tolak($q$insert into public.audit_log (aksi, entitas) values ('palsu', 'x')$q$, 'admin tidak bisa menulis audit_log langsung');
select t.tolak($q$select public.adjust_stock(2, -1, 'minus')$q$, 'adjust_stock minus ditolak');
reset role;
select t.tolak($q$delete from public.audit_log$q$, 'audit_log kebal DELETE bahkan untuk pemilik/service_role (trigger)');
select t.tolak($q$update public.audit_log set detail = '{}'::jsonb$q$, 'audit_log kebal UPDATE bahkan untuk pemilik/service_role (trigger)');
select t.tolak($q$truncate public.audit_log$q$, 'audit_log kebal TRUNCATE (trigger)');

-- ============ 6. Akun dinonaktifkan: akses lama langsung mati ============
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a2', 'admin2@t');
update public.profiles set aktif = true, role = 'admin' where id = '00000000-0000-0000-0000-0000000000a2';
update public.profiles set aktif = false where id = '00000000-0000-0000-0000-0000000000b1';
select t.login('00000000-0000-0000-0000-0000000000b1');
set role authenticated;
select t.tolak($q$select public.create_sale('[{"product_id":2,"jumlah":1}]'::jsonb, 5000, 'tunai', null)$q$, 'akun nonaktif: create_sale ditolak');
select t.tolak($q$select public.open_shift(0, null)$q$, 'akun nonaktif: open_shift ditolak');
select t.ok((select count(*) from public.products) = 0 and (select count(*) from public.v_products) = 0, 'akun nonaktif: tidak melihat produk');
select t.ok((select count(*) from public.transactions) = 0 and (select count(*) from public.transaction_items) = 0, 'akun nonaktif: tidak melihat transaksi');
select t.ok((select count(*) from public.store_settings) = 0 and (select count(*) from public.categories) = 0 and (select count(*) from public.shifts) = 0, 'akun nonaktif: tidak melihat pengaturan toko, kategori, shift');
select t.ok(not public.has_perm('transaksi.buat') and not public.has_perm('barang.lihat'), 'akun nonaktif: tidak punya izin apa pun');
reset role;
-- admin dinonaktifkan: kehilangan semua kuasa admin
update public.profiles set aktif = false where id = '00000000-0000-0000-0000-0000000000a1';
select t.login('00000000-0000-0000-0000-0000000000a1');
select t.ok(not public.is_admin() and not public.has_perm('akun.edit'), 'admin nonaktif: bukan admin lagi');
select t.tolak($q$select public.set_user_access('00000000-0000-0000-0000-0000000000f1', 'kasir', null, true, null)$q$, 'admin nonaktif: set_user_access ditolak');
update public.profiles set aktif = true where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set aktif = true where id = '00000000-0000-0000-0000-0000000000b1';

-- ============ 7. Pengguna tanpa izin tidak melihat omzet/laba ============
select t.login('00000000-0000-0000-0000-0000000000c1');   -- Petugas Stok
set role authenticated;
select t.tolak($q$select * from public.report_summary(current_date - 30, current_date)$q$, 'Petugas Stok: omzet/laba ditolak');
select t.ok((select count(*) from public.transactions) = 0, 'Petugas Stok tidak melihat transaksi');
select t.tolak($q$select harga_beli from public.products$q$, 'Petugas Stok tidak bisa select harga_beli');
reset role;

-- ============ 8. Pengguna anonim (tanpa login, hanya punya anon key) ============
select t.login(null);
set role anon;
select t.tolak($q$select * from public.products$q$, 'anon: tabel produk ditolak');
select t.tolak($q$select * from public.v_products$q$, 'anon: v_products ditolak');
select t.tolak($q$select * from public.transactions$q$, 'anon: transaksi ditolak');
select t.tolak($q$select * from public.store_settings$q$, 'anon: pengaturan toko ditolak');
select t.tolak($q$select public.create_sale('[{"product_id":2,"jumlah":1}]'::jsonb, 5000, 'tunai', null)$q$, 'anon: create_sale ditolak');
select t.tolak($q$select public.report_summary(current_date, current_date)$q$, 'anon: laporan ditolak');
select t.tolak($q$insert into public.profiles (id, nama, role, aktif) values (gen_random_uuid(), 'x', 'admin', true)$q$, 'anon: tidak bisa membuat profil');
reset role;

-- ============ 9. Foto produk: hanya gambar aman, ukuran dibatasi ============
select t.ok((select allowed_mime_types from storage.buckets where id = 'product-images') = array['image/jpeg', 'image/png', 'image/webp'] and (select file_size_limit from storage.buckets where id = 'product-images') <= 2097152, 'bucket foto produk: hanya jpeg/png/webp (tanpa SVG), maks 2 MB');
select 'selesai-keamanan' as info;
