\set ON_ERROR_STOP on
set client_min_messages = notice;
create schema if not exists t; grant usage on schema t to authenticated;
create or replace function t.login(u uuid) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', coalesce(u::text, ''), false); end $$;
create or replace function t.ok(c boolean, msg text) returns void language plpgsql as $$ begin
  if c is not true then raise exception 'GAGAL: %', msg; end if; raise notice 'lulus: %', msg; end $$;
create or replace function t.fails(q text, pat text, msg text) returns void language plpgsql as $$
declare e text; begin
  begin execute q; exception when others then e := sqlerrm; end;
  if e is null then raise exception 'GAGAL (seharusnya ditolak): %', msg; end if;
  if e not ilike '%' || pat || '%' then raise exception 'GAGAL (pesan salah) %: dapat "%", harap mengandung "%"', msg, e, pat; end if;
  raise notice 'lulus: % [%]', msg, left(e, 70); end $$;
create or replace function t.num(q text) returns numeric language plpgsql as $$ declare r numeric; begin execute q into r; return r; end $$;

-- ===== data awal =====
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-0000000000a1','admin@t'), ('00000000-0000-0000-0000-0000000000b1','kasir@t'),
 ('00000000-0000-0000-0000-0000000000c1','gudang@t'), ('00000000-0000-0000-0000-0000000000d1','audit@t'),
 ('00000000-0000-0000-0000-0000000000e1','akun@t'), ('00000000-0000-0000-0000-0000000000f1','kasir2@t');
update public.profiles set aktif = true, role = 'admin' where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set aktif = true, role = 'kasir',  perms = public.role_perms('kasir')  where id = '00000000-0000-0000-0000-0000000000b1';
update public.profiles set aktif = true, role = 'kasir',  perms = public.role_perms('kasir')  where id = '00000000-0000-0000-0000-0000000000f1';
update public.profiles set aktif = true, role = 'gudang', perms = public.role_perms('gudang') where id = '00000000-0000-0000-0000-0000000000c1';
update public.profiles set aktif = true, role = 'custom', perms = array['audit.lihat']        where id = '00000000-0000-0000-0000-0000000000d1';
update public.profiles set aktif = true, role = 'custom', perms = array['akun.lihat','akun.edit','stok.lihat'] where id = '00000000-0000-0000-0000-0000000000e1';

insert into public.categories (nama) values ('Minuman');
insert into public.products (nama, sku, barcode, satuan, harga_beli, harga_jual, stok, stok_minimum, category_id)
  values ('Kopi Sachet','KOP','111','Bungkus',1200,2000,150,10,1), ('Teh Botol','TEH','222','Botol',3500,5000,60,10,1);
insert into public.hpp_bahan (nama, satuan, harga_per_satuan, stok, stok_minimum) values ('Susu','ml',20,5000,100), ('Gula','gr',15,3000,100);

-- ===== B. hak akses dan kerahasiaan modal =====
select t.login('00000000-0000-0000-0000-0000000000b1');
set role authenticated;
select t.fails('select harga_beli from public.products', 'permission denied', 'kasir tidak bisa select harga_beli langsung');
select t.fails('select harga_beli from public.transaction_items', 'permission denied', 'kasir tidak bisa select harga_beli item transaksi');
select t.ok((select harga_beli from public.v_products where nama = 'Kopi Sachet') is null, 'v_products: harga_beli NULL untuk kasir');
select t.ok((select count(*) from public.hpp_bahan) = 0, 'kasir tidak melihat hpp_bahan (RLS)');
select t.fails('select * from public.audit_log', 'permission denied', 'audit_log tidak bisa dibaca langsung');
select t.fails('select * from public.production_runs', 'permission denied', 'production_runs tidak bisa dibaca langsung');
select t.ok((select count(*) from public.v_audit_log) = 0, 'kasir: v_audit_log kosong');
select t.ok((select count(*) from public.v_production_runs) = 0, 'kasir: v_production_runs kosong');
select t.fails('select public.catat_produksi(1, 1)', 'izin', 'kasir tidak bisa catat produksi');
reset role;

-- admin menyiapkan resep
select t.login('00000000-0000-0000-0000-0000000000a1');
select t.ok(public.has_perm('produksi.batal'), 'admin punya izin produksi');

-- ===== C. stok pecahan =====
select public.restock_product(1, 0.5, 'tes pecahan');
select t.ok(t.num('select stok from public.products where id=1') = 150.5, 'restock pecahan: 150 -> 150,5');
select public.adjust_stock(1, 150, 'kembali');
select public.simpan_rakitan(null, 'Kopi Susu', 1, 0, null,
  jsonb_build_array(jsonb_build_object('product_id', 1, 'jumlah', 0.75), jsonb_build_object('bahan_id', 1, 'jumlah', 100)));
select t.ok(true, 'resep dengan komponen barang toko 0,75 tersimpan');
select public.buat_produk_dari_rakitan(1, 9000, 1, 'KS');
select t.ok((select mode_stok from public.hpp_rakitan where id = 1) = 'tanpa_stok_jadi', 'mode bawaan: tanpa stok produk jadi');
select public.open_shift(0, null);

-- ===== D. rakitan tanpa stok produk jadi =====
select t.login('00000000-0000-0000-0000-0000000000a1');
select public.create_sale('[{"product_id":3,"jumlah":1}]'::jsonb, 9000, 'tunai', '10000000-0000-0000-0000-000000000001');
select t.ok(t.num('select stok from public.products where id=1') = 149.25, 'jual 1 porsi: stok komponen 150 -> 149,25');
select t.ok(t.num('select stok from public.hpp_bahan where id=1') = 4900, 'bahan susu 5000 -> 4900');
select t.ok(t.num('select stok from public.products where id=3') = 0, 'stok produk jadi tidak berubah (tanpa stok jadi)');
-- idempotensi
select public.create_sale('[{"product_id":3,"jumlah":1}]'::jsonb, 9000, 'tunai', '10000000-0000-0000-0000-000000000001');
select t.ok((select count(*) from public.transactions) = 1, 'client_id sama: hanya 1 transaksi');
select t.ok((select count(*) from public.stock_movements where transaction_id = 1) = 1, 'client_id sama: 1 rangkaian pergerakan stok');
-- batal -> kembali persis
select public.batalkan_transaksi(1, 'uji batal');
select t.ok(t.num('select stok from public.products where id=1') = 150, 'batal: komponen kembali persis 150');
select t.ok(t.num('select stok from public.hpp_bahan where id=1') = 5000, 'batal: bahan kembali 5000');
-- komponen tidak cukup: atomik
select public.adjust_bahan(2, 1, 'tes'); 
select public.simpan_rakitan(null, 'Es Kopi', 1, 0, null,
  jsonb_build_array(jsonb_build_object('bahan_id', 1, 'jumlah', 50), jsonb_build_object('bahan_id', 2, 'jumlah', 5)));
select public.buat_produk_dari_rakitan(2, 8000, 1, 'EK');
select t.fails($q$select public.create_sale('[{"product_id":4,"jumlah":1}]'::jsonb, 8000, 'tunai', null)$q$, 'tidak cukup', 'komponen kurang: transaksi ditolak');
select t.ok(t.num('select stok from public.hpp_bahan where id=1') = 5000, 'ditolak penuh: susu tidak berkurang');
select public.adjust_bahan(2, 3000, 'pulih');
-- presisi 4 desimal
select public.simpan_rakitan(null, 'Mikro', 10, 0, null, jsonb_build_array(jsonb_build_object('product_id', 1, 'jumlah', 0.0001)));
select public.buat_produk_dari_rakitan(3, 1000, 1, 'MK');
select t.fails($q$select public.create_sale('[{"product_id":5,"jumlah":1}]'::jsonb, 1000, 'tunai', null)$q$, 'presisi', 'kebutuhan di bawah presisi 4 desimal ditolak');

-- ===== E. rakitan dengan stok produk jadi =====
select t.fails($q$select public.catat_produksi(1, 10)$q$, 'tanpa stok produk jadi', 'produksi ditolak pada mode tanpa stok jadi');
select public.atur_mode_rakitan(1, 'dengan_stok_jadi');
select public.catat_produksi(1, 10, 'batch 1');
select t.ok(t.num('select stok from public.products where id=3') = 10, 'produksi 10: stok produk jadi 10');
select t.ok(t.num('select stok from public.products where id=1') = 142.5, 'produksi: komponen barang toko 150 -> 142,5');
select t.ok(t.num('select stok from public.hpp_bahan where id=1') = 4000, 'produksi: susu 5000 -> 4000');
select t.ok(t.num('select harga_beli from public.products where id=3') = 2900, 'harga_beli batch 1 = HPP resep (0,75x1200 + 100x20 = 2900)');
select public.create_sale('[{"product_id":3,"jumlah":2}]'::jsonb, 18000, 'tunai', null);
select t.ok(t.num('select stok from public.products where id=3') = 8, 'jual 2 porsi: stok produk jadi 10 -> 8');
select t.ok(t.num('select stok from public.hpp_bahan where id=1') = 4000 and t.num('select stok from public.products where id=1') = 142.5, 'jual dari stok jadi: bahan/komponen tidak berkurang lagi');
update public.hpp_bahan set harga_per_satuan = 30 where id = 1;
select t.ok(t.num('select harga_beli from public.products where id=3') = 2900, 'ubah harga bahan: modal stok lama tidak ditimpa');
select public.catat_produksi(1, 10, 'batch 2');
select t.ok(t.num('select harga_beli from public.products where id=3') = 3455.56, 'batch 2 (HPP 3900): harga_beli rata-rata tertimbang 3455,56');
select t.ok((select string_agg(hpp_satuan::text, ',' order by id) from public.production_runs) = '2900.00,3900.00', 'HPP per batch tersimpan di riwayat');

-- gudang: produksi tanpa melihat modal
select t.login('00000000-0000-0000-0000-0000000000c1');
set role authenticated;
select t.ok((select count(*) from public.v_produksi_resep) = 1, 'Petugas Stok melihat daftar resep produksi');
select t.ok((select komponen::text from public.v_produksi_resep) not ilike '%harga%', 'v_produksi_resep tanpa harga');
select t.ok((select count(*) from public.v_production_runs) = 2, 'Petugas Stok melihat riwayat produksi');
select t.ok((select count(*) from public.v_production_runs where hpp_satuan is not null or total_modal is not null) = 0, 'v_production_runs: HPP & total modal NULL untuk Petugas Stok');
select t.ok((select count(*) from public.hpp_bahan) = 0, 'Petugas Stok tidak melihat tabel HPP bahan');
select t.fails('select harga_beli from public.products', 'permission denied', 'Petugas Stok tidak bisa select harga_beli');
select public.catat_produksi(1, 1, 'oleh petugas stok');
select t.ok(t.num('select stok from public.products where id=3') = 19, 'Petugas Stok bisa catat produksi (stok 18 -> 19)');
select t.fails('select public.batalkan_produksi(3, ''coba batal'')', 'izin', 'Petugas Stok tanpa izin batal produksi tidak bisa membatalkan');
reset role;

select t.login('00000000-0000-0000-0000-0000000000a1');
select t.ok((select count(*) from public.production_runs where hpp_satuan is not null) = 3, 'admin: riwayat produksi lengkap');
select t.fails('select public.batalkan_produksi(1, ''batal batch 1'')', 'pergerakan stok', 'batal batch lama ditolak (sudah ada penjualan/produksi lanjutan)');
select t.fails('select public.atur_mode_rakitan(1, ''tanpa_stok_jadi'')', 'stok produk jadi masih', 'ubah mode ke tanpa stok jadi ditolak selama stok > 0');
-- batalkan batch terakhir (belum ada pergerakan lanjutan)
select public.batalkan_produksi(3, 'salah input');
select t.ok(t.num('select stok from public.products where id=3') = 18, 'batal batch terakhir: stok produk jadi 19 -> 18');
select t.ok(t.num('select harga_beli from public.products where id=3') = 3455.56, 'batal batch terakhir: modal rata-rata dipulihkan');
select t.ok(t.num('select stok from public.hpp_bahan where id=1') = 3000, 'batal: bahan dikembalikan (susu 3000)');
select t.ok(t.num('select stok from public.products where id=1') = 135, 'batal: barang komponen dikembalikan (135)');
select t.fails('select public.batalkan_produksi(3, ''lagi'')', 'sudah dibatalkan', 'batal dua kali ditolak');

-- ===== audit & izin =====
select t.login('00000000-0000-0000-0000-0000000000d1');
set role authenticated;
select t.ok((select count(*) from public.v_audit_log where aksi = 'ubah_modal') > 0, 'audit.lihat tanpa modal.lihat: baris ubah_modal tampil');
select t.ok((select count(*) from public.v_audit_log where aksi in ('ubah_modal','ubah_hpp_bahan') and (detail ? 'dari' or detail ? 'ke')) = 0, 'v_audit_log: angka modal disaring');
select t.fails('select * from public.audit_log', 'permission denied', 'audit.lihat tetap tidak boleh baca audit_log langsung');
reset role;
select t.login('00000000-0000-0000-0000-0000000000a1');
select t.ok((select count(*) from public.v_audit_log where aksi = 'ubah_modal' and detail ? 'dari') > 0, 'admin (modal.lihat) melihat angka modal di audit');

select t.login('00000000-0000-0000-0000-0000000000e1');
select t.fails($q$select public.set_user_access('00000000-0000-0000-0000-0000000000f1','custom',array['stok.lihat','stok.tambah'],null,null)$q$, 'tidak kamu miliki', 'tidak bisa memberi izin yang tidak dimiliki');
select t.fails($q$select public.set_user_access('00000000-0000-0000-0000-0000000000e1','custom',array['stok.lihat'],null,null)$q$, 'sendiri', 'tidak bisa mengubah izin sendiri');
select public.set_user_access('00000000-0000-0000-0000-0000000000f1','custom',array['stok.lihat'],null,null);
select t.ok(true, 'memberi izin yang dimiliki: berhasil');
select t.login('00000000-0000-0000-0000-0000000000a1');
select t.fails($q$select public.set_user_access('00000000-0000-0000-0000-0000000000f1','custom',array['stok.tambah'],null,null)$q$, 'tidak lengkap', 'dependensi: stok.tambah tanpa stok.lihat ditolak');
select t.fails($q$select public.set_user_access('00000000-0000-0000-0000-0000000000f1','custom',array['produksi.catat'],null,null)$q$, 'tidak lengkap', 'dependensi: produksi.catat tanpa produksi.lihat ditolak');
select public.set_user_access('00000000-0000-0000-0000-0000000000f1','custom',array['laporan.lihat','laporan.unduh','transaksi.buat','transaksi.lihat'],null,null);
select t.ok(true, 'kombinasi izin lengkap diterima');

-- ===== F. transaksi campuran, pembatalan, laporan =====
create table t.snap as select 'p'||id as k, stok from public.products union all select 'b'||id, stok from public.hpp_bahan;
select public.create_sale('[{"product_id":2,"jumlah":2},{"product_id":3,"jumlah":2},{"product_id":4,"jumlah":1}]'::jsonb, 100000, 'tunai', null);
select t.ok(t.num('select stok from public.products where id=3') = 16 and t.num('select stok from public.products where id=2') = 58, 'transaksi campuran: stok jadi & barang biasa berkurang');
select t.ok(t.num('select stok from public.hpp_bahan where id=1') = 2950, 'transaksi campuran: rakitan tanpa stok jadi memotong bahan (susu -50)');
select public.batalkan_transaksi((select max(id) from public.transactions), 'batal campuran');
select t.ok(not exists (select 1 from t.snap s where s.stok <> coalesce((select stok from public.products where 'p'||id = s.k), (select stok from public.hpp_bahan where 'b'||id = s.k))), 'batal campuran: SEMUA stok kembali persis');
select t.ok((select status from public.transactions where id = (select max(id) from public.transactions)) = 'batal', 'transaksi batal tetap ada di riwayat');
select t.ok((select jumlah_transaksi from public.report_summary(current_date, current_date)) = 1, 'report_summary hanya transaksi selesai (1 dari 3)');
select t.ok(jsonb_array_length(public.report_rows('transaksi', current_date, current_date)) = 1, 'report_rows transaksi: hanya yang selesai');
select t.ok(not exists (select 1 from jsonb_array_elements(public.report_rows('produk', current_date, current_date)) r where r->>'produk' = 'Es Kopi'), 'laporan produk: transaksi batal tidak dihitung');
select t.ok(exists (select 1 from jsonb_array_elements(public.report_rows('stok', null, null)) r where r->>'produk' = 'Kopi Susu'), 'laporan stok: rakitan dengan stok jadi MASUK');
select t.ok(not exists (select 1 from jsonb_array_elements(public.report_rows('stok', null, null)) r where r->>'produk' in ('Es Kopi','Mikro')), 'laporan stok: rakitan tanpa stok jadi TIDAK masuk');
-- filter pegawai
select t.login('00000000-0000-0000-0000-0000000000f1');
select t.ok(jsonb_array_length(public.report_rows('transaksi', current_date, current_date, null, null, '00000000-0000-0000-0000-0000000000a1')) = 0, 'tanpa transaksi.semua: tidak bisa melihat transaksi pegawai lain');
select t.login('00000000-0000-0000-0000-0000000000a1');
select t.ok(jsonb_array_length(public.report_rows('transaksi', current_date, current_date, null, null, '00000000-0000-0000-0000-0000000000a1')) = 1, 'admin bisa filter pegawai');
select t.ok((select count(*) from public.report_rows('bahan', null, null) ) = 1, 'laporan bahan jalan');

-- transaksi V2 lama: dibuat tanpa tautan stok
insert into public.transactions (user_id, total, bayar, kembalian, metode_bayar, shift_id, status)
  values ('00000000-0000-0000-0000-0000000000a1', 10000, 10000, 0, 'tunai', (select id from public.shifts where waktu_tutup is null), 'selesai');
insert into public.transaction_items (transaction_id, product_id, nama_produk, jumlah, harga_satuan, harga_beli, subtotal)
  values ((select max(id) from public.transactions), 2, 'Teh Botol', 2, 5000, 3500, 10000);
select 'selesai-bagian-1' as info;
