-- =====================================================================
-- KasirKu V3 - MIGRASI TAHAP 2  (aman dijalankan ulang)
-- Jalankan SETELAH migrasi_v2.sql dan migrasi_v3.sql.
--
-- WAJIB: backup database dulu. Disarankan mencoba di project Supabase
-- salinan sebelum project toko yang asli. Seluruh file = satu transaksi:
-- kalau ada error, TIDAK ADA perubahan yang tersimpan.
--
-- Isi:
--   1. Hak akses per akun (profiles.perms) + has_perm() + set_user_access()
--   2. RLS semua tabel memakai izin, bukan hanya is_admin()
--   3. Kolom modal (harga_beli) ditutup dari akses API langsung
--   4. Audit aktivitas (audit_log) + pemicu otomatis
--   5. Pembatalan transaksi (stok & bahan dikembalikan, laporan ikut)
--   6. Deskripsi toko
--   7. Laporan custom: report_rows(); semua laporan mengabaikan transaksi batal
--   8. Fungsi stok/HPP/shift/penjualan memeriksa izin di database
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. IZIN
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists perms text[] not null default '{}';

do $$
declare c record;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.profiles'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%role%' loop
    execute format('alter table public.profiles drop constraint %I', c.conname);
  end loop;
  alter table public.profiles add constraint profiles_role_chk check (role in ('admin', 'kasir', 'gudang', 'custom'));
end $$;

create or replace function public.perm_catalog()
returns text[] language sql immutable as $$
  select array[
    'barang.lihat','barang.tambah','barang.edit','barang.hapus',
    'stok.lihat','stok.tambah','stok.koreksi',
    'hpp.lihat','hpp.tambah','hpp.edit','hpp.hapus',
    'transaksi.lihat','transaksi.buat','transaksi.semua','transaksi.batal',
    'laporan.lihat','laporan.unduh',
    'toko.lihat','toko.edit',
    'akun.lihat','akun.tambah','akun.edit','akun.hapus',
    'harga.ubah_jual','modal.lihat','struk.cetak_ulang','audit.lihat'
  ]::text[];
$$;

create or replace function public.role_perms(p_role text)
returns text[] language sql immutable as $$
  select case p_role
    when 'kasir'  then array['barang.lihat','stok.lihat','transaksi.lihat','transaksi.buat','struk.cetak_ulang']
    when 'gudang' then array['barang.lihat','stok.lihat','stok.tambah','stok.koreksi']
    when 'admin'  then public.perm_catalog()
    else array[]::text[]
  end;
$$;

-- akun kasir lama tetap bisa bekerja seperti V2
update public.profiles set perms = public.role_perms('kasir') where role = 'kasir' and coalesce(array_length(perms, 1), 0) = 0;

create or replace function public.has_perm(p_key text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and aktif and (role = 'admin' or p_key = any (perms)));
$$;

create or replace function public.can_see_catalog()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p
                 where p.id = auth.uid() and p.aktif
                   and (p.role = 'admin' or exists (select 1 from unnest(p.perms) k
                        where k like 'barang.%' or k like 'stok.%' or k like 'hpp.%' or k in ('transaksi.buat', 'harga.ubah_jual'))));
$$;

-- Atur peran + izin + status. Satu-satunya jalan non-admin mengubah akses orang lain.
create or replace function public.set_user_access(
  p_user uuid, p_role text, p_perms text[], p_aktif boolean default null, p_nama text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_t public.profiles%rowtype; v_perms text[];
begin
  if auth.uid() is null then raise exception 'Belum login'; end if;
  select * into v_t from public.profiles where id = p_user for update;
  if not found then raise exception 'Akun tidak ditemukan'; end if;
  if not (public.has_perm('akun.edit') or (public.has_perm('akun.tambah') and not v_t.aktif)) then
    raise exception 'Tidak punya izin mengelola akun';
  end if;
  if p_user = auth.uid() then raise exception 'Tidak boleh mengubah hak akses akunmu sendiri'; end if;
  if p_role is null or p_role not in ('admin', 'kasir', 'gudang', 'custom') then raise exception 'Peran tidak valid'; end if;

  select coalesce(array_agg(distinct k order by k), '{}') into v_perms from unnest(coalesce(p_perms, '{}')) k;
  if exists (select 1 from unnest(v_perms) k where k <> all (public.perm_catalog())) then raise exception 'Ada izin yang tidak dikenal'; end if;
  if p_role = 'admin' then v_perms := '{}'; end if;   -- admin otomatis semua izin

  if not public.is_admin() then
    if p_role = 'admin' or v_t.role = 'admin' then raise exception 'Hanya admin yang boleh mengatur akun admin'; end if;
    if exists (select 1 from unnest(v_perms) k where not public.has_perm(k)) then
      raise exception 'Tidak boleh memberi izin yang tidak kamu miliki';
    end if;
  end if;
  if p_aktif is not null and p_aktif is distinct from v_t.aktif and not p_aktif and not public.has_perm('akun.hapus') then
    raise exception 'Tidak punya izin menonaktifkan akun';
  end if;

  update public.profiles
     set role = p_role, perms = v_perms, aktif = coalesce(p_aktif, aktif), nama = coalesce(nullif(trim(p_nama), ''), nama)
   where id = p_user;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. AUDIT AKTIVITAS
-- ---------------------------------------------------------------------
create table if not exists public.audit_log (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id    uuid,
  user_nama  text,
  aksi       text not null,
  entitas    text,
  entitas_id text,
  detail     jsonb not null default '{}'::jsonb
);
create index if not exists idx_audit_created on public.audit_log (created_at desc);
alter table public.audit_log enable row level security;
drop policy if exists "audit_select" on public.audit_log;
create policy "audit_select" on public.audit_log for select to authenticated using (public.has_perm('audit.lihat'));
-- tanpa policy tulis: hanya fungsi di bawah yang menulis

create or replace function public.audit(p_aksi text, p_entitas text, p_id text, p_detail jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_log (user_id, user_nama, aksi, entitas, entitas_id, detail)
  values (auth.uid(), (select nama from public.profiles where id = auth.uid()), p_aksi, p_entitas, p_id, coalesce(p_detail, '{}'::jsonb));
end;
$$;
revoke all on function public.audit(text, text, text, jsonb) from public, anon, authenticated;

create or replace function public.audit_products()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.audit('tambah_produk', 'produk', new.id::text, jsonb_build_object('nama', new.nama, 'harga_jual', new.harga_jual));
    return null;
  end if;
  if new.harga_jual is distinct from old.harga_jual then
    perform public.audit('ubah_harga_jual', 'produk', new.id::text, jsonb_build_object('nama', new.nama, 'dari', old.harga_jual, 'ke', new.harga_jual)); end if;
  if new.harga_beli is distinct from old.harga_beli then
    perform public.audit('ubah_modal', 'produk', new.id::text, jsonb_build_object('nama', new.nama, 'dari', old.harga_beli, 'ke', new.harga_beli)); end if;
  if new.aktif is distinct from old.aktif then
    perform public.audit(case when new.aktif then 'aktifkan_produk' else 'nonaktifkan_produk' end, 'produk', new.id::text, jsonb_build_object('nama', new.nama)); end if;
  return null;
end;
$$;
drop trigger if exists trg_audit_products on public.products;
create trigger trg_audit_products after insert or update on public.products for each row execute function public.audit_products();

create or replace function public.audit_bahan()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.harga_per_satuan is distinct from old.harga_per_satuan then
    perform public.audit('ubah_hpp_bahan', 'bahan', new.id::text, jsonb_build_object('nama', new.nama, 'dari', old.harga_per_satuan, 'ke', new.harga_per_satuan));
  end if;
  return null;
end;
$$;
drop trigger if exists trg_audit_bahan on public.hpp_bahan;
create trigger trg_audit_bahan after update on public.hpp_bahan for each row execute function public.audit_bahan();

create or replace function public.audit_store()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_cols text[];
begin
  select array_agg(n.key order by n.key) into v_cols
    from jsonb_each(to_jsonb(new)) n join jsonb_each(to_jsonb(old)) o using (key)
   where n.value is distinct from o.value and n.key <> 'updated_at';
  if v_cols is not null then
    perform public.audit('ubah_pengaturan_toko', 'toko', '1', jsonb_build_object('kolom', to_jsonb(v_cols)));  -- hanya nama kolom, bukan isinya
  end if;
  return null;
end;
$$;
drop trigger if exists trg_audit_store on public.store_settings;
create trigger trg_audit_store after update on public.store_settings for each row execute function public.audit_store();

create or replace function public.audit_profiles()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_add text[]; v_del text[];
begin
  if new.role is distinct from old.role or new.aktif is distinct from old.aktif or new.perms is distinct from old.perms then
    select coalesce(array_agg(x), '{}') into v_add from (select unnest(new.perms) except select unnest(old.perms)) q(x);
    select coalesce(array_agg(x), '{}') into v_del from (select unnest(old.perms) except select unnest(new.perms)) q(x);
    perform public.audit('ubah_akses', 'akun', new.id::text, jsonb_build_object(
      'nama', new.nama, 'role_dari', old.role, 'role_ke', new.role, 'aktif_dari', old.aktif, 'aktif_ke', new.aktif,
      'izin_ditambah', to_jsonb(v_add), 'izin_dicabut', to_jsonb(v_del)));
  end if;
  return null;
end;
$$;
drop trigger if exists trg_audit_profiles on public.profiles;
create trigger trg_audit_profiles after update on public.profiles for each row execute function public.audit_profiles();

-- ---------------------------------------------------------------------
-- 3. KOLOM BARU: deskripsi toko, status transaksi, tautan stok -> transaksi
-- ---------------------------------------------------------------------
alter table public.store_settings add column if not exists deskripsi text;

alter table public.transactions
  add column if not exists status text not null default 'selesai',
  add column if not exists batal_at timestamptz,
  add column if not exists batal_oleh uuid references public.profiles(id),
  add column if not exists batal_alasan text;
do $$ begin
  alter table public.transactions add constraint transactions_status_chk check (status in ('selesai', 'batal'));
exception when duplicate_object then null; end $$;

alter table public.stock_movements add column if not exists transaction_id bigint references public.transactions(id) on delete set null;
create index if not exists idx_stock_mov_trx on public.stock_movements (transaction_id);

-- tautkan pergerakan stok lama (catatan "Penjualan TRK-00012" / "Dipakai resep ... TRK-00012")
update public.stock_movements m set transaction_id = x.tid
  from (select id, (substring(catatan from 'TRK-([0-9]+)'))::bigint as tid
          from public.stock_movements
         where tipe = 'keluar' and catatan ~ 'TRK-[0-9]+' and (catatan like 'Penjualan%' or catatan like 'Dipakai resep%')) x
 where m.id = x.id and m.transaction_id is null and exists (select 1 from public.transactions t where t.id = x.tid);

create or replace view public.v_transactions with (security_invoker = true) as
select t.id, 'TRK-' || lpad(t.id::text, 5, '0') as kode, t.created_at, t.metode_bayar, t.total, t.bayar, t.kembalian, t.user_id, t.shift_id,
       (select coalesce(sum(i.jumlah), 0) from public.transaction_items i where i.transaction_id = t.id) as jumlah_barang,
       t.status, t.batal_alasan
from public.transactions t;

-- ---------------------------------------------------------------------
-- 4. PENJAGA UBAH PRODUK (kolom per kolom, untuk non-admin)
-- ---------------------------------------------------------------------
create or replace function public.guard_products()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if current_setting('kasirku.bypass_guard', true) = '1' or auth.uid() is null or public.is_admin() then return new; end if;
  if tg_op = 'INSERT' then
    if new.harga_beli <> 0 and not public.has_perm('modal.lihat') then raise exception 'Tidak punya izin mengisi harga modal'; end if;
    new.is_rakitan := false;
    return new;
  end if;
  if new.stok is distinct from old.stok then raise exception 'Stok hanya bisa diubah lewat Tambah Stok / Sesuaikan Stok'; end if;
  if new.is_rakitan is distinct from old.is_rakitan then raise exception 'Status rakitan diatur dari menu HPP'; end if;
  if new.harga_jual is distinct from old.harga_jual and not (public.has_perm('harga.ubah_jual') or public.has_perm('barang.edit')) then
    raise exception 'Tidak punya izin mengubah harga jual'; end if;
  if new.harga_beli is distinct from old.harga_beli and not (public.has_perm('modal.lihat') and (public.has_perm('barang.edit') or public.has_perm('hpp.edit'))) then
    raise exception 'Tidak punya izin mengubah harga modal'; end if;
  if new.aktif is distinct from old.aktif then
    if new.aktif and not public.has_perm('barang.edit') then raise exception 'Tidak punya izin mengaktifkan barang'; end if;
    if not new.aktif and not public.has_perm('barang.hapus') then raise exception 'Tidak punya izin menonaktifkan barang'; end if;
  end if;
  if (new.nama, new.barcode, new.sku, new.gambar_url, new.satuan, new.category_id, new.stok_minimum)
     is distinct from (old.nama, old.barcode, old.sku, old.gambar_url, old.satuan, old.category_id, old.stok_minimum)
     and not public.has_perm('barang.edit') then
    raise exception 'Tidak punya izin mengubah data barang';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_guard_products on public.products;
create trigger trg_guard_products before insert or update on public.products for each row execute function public.guard_products();

-- sync_is_rakitan (dari tahap 1) harus lolos penjaga
create or replace function public.sync_is_rakitan()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform set_config('kasirku.bypass_guard', '1', true);
  if tg_op in ('UPDATE', 'DELETE') and old.product_id is not null
     and (tg_op = 'DELETE' or old.product_id is distinct from new.product_id) then
    update public.products set is_rakitan = false where id = old.product_id;
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.product_id is not null then
    update public.products set is_rakitan = true where id = new.product_id;
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. RLS BERBASIS IZIN
-- ---------------------------------------------------------------------
-- profiles
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles for select to authenticated using (id = auth.uid() or public.has_perm('akun.lihat'));
drop policy if exists "profiles_admin_update" on public.profiles;
create policy "profiles_admin_update" on public.profiles for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- store_settings
drop policy if exists "store_settings_admin_update" on public.store_settings;
create policy "store_settings_admin_update" on public.store_settings for update to authenticated using (public.has_perm('toko.edit')) with check (public.has_perm('toko.edit'));

-- categories
drop policy if exists "categories_admin_write" on public.categories;
drop policy if exists "categories_ins" on public.categories; drop policy if exists "categories_upd" on public.categories; drop policy if exists "categories_del" on public.categories;
create policy "categories_ins" on public.categories for insert to authenticated with check (public.has_perm('barang.tambah') or public.has_perm('barang.edit'));
create policy "categories_upd" on public.categories for update to authenticated using (public.has_perm('barang.edit')) with check (public.has_perm('barang.edit'));
create policy "categories_del" on public.categories for delete to authenticated using (public.has_perm('barang.hapus'));

-- products
drop policy if exists "products_select" on public.products;
drop policy if exists "products_admin_write" on public.products;
drop policy if exists "products_ins" on public.products; drop policy if exists "products_upd" on public.products; drop policy if exists "products_del" on public.products;
create policy "products_select" on public.products for select to authenticated using (public.can_see_catalog());
create policy "products_ins" on public.products for insert to authenticated with check (public.has_perm('barang.tambah'));
create policy "products_upd" on public.products for update to authenticated
  using (public.has_perm('barang.edit') or public.has_perm('harga.ubah_jual') or public.has_perm('barang.hapus') or public.has_perm('hpp.edit'))
  with check (true);
create policy "products_del" on public.products for delete to authenticated using (public.is_admin());

-- stock_movements, transactions, items
drop policy if exists "stock_movements_admin_select" on public.stock_movements;
create policy "stock_movements_admin_select" on public.stock_movements for select to authenticated using (public.has_perm('stok.lihat'));

drop policy if exists "transactions_select" on public.transactions;
create policy "transactions_select" on public.transactions for select to authenticated
  using (public.has_perm('transaksi.semua') or (user_id = auth.uid() and (public.has_perm('transaksi.lihat') or public.has_perm('transaksi.buat'))));
drop policy if exists "transaction_items_select" on public.transaction_items;
create policy "transaction_items_select" on public.transaction_items for select to authenticated
  using (exists (select 1 from public.transactions t where t.id = transaction_id));   -- ikut aturan transactions di atas

-- HPP
drop policy if exists "hpp_bahan_admin" on public.hpp_bahan;
drop policy if exists "hpp_bahan_sel" on public.hpp_bahan; drop policy if exists "hpp_bahan_ins" on public.hpp_bahan; drop policy if exists "hpp_bahan_upd" on public.hpp_bahan; drop policy if exists "hpp_bahan_del" on public.hpp_bahan;
create policy "hpp_bahan_sel" on public.hpp_bahan for select to authenticated using (public.has_perm('hpp.lihat'));
create policy "hpp_bahan_ins" on public.hpp_bahan for insert to authenticated with check (public.has_perm('hpp.tambah'));
create policy "hpp_bahan_upd" on public.hpp_bahan for update to authenticated using (public.has_perm('hpp.edit')) with check (public.has_perm('hpp.edit'));
create policy "hpp_bahan_del" on public.hpp_bahan for delete to authenticated using (public.has_perm('hpp.hapus'));

drop policy if exists "hpp_rakitan_admin" on public.hpp_rakitan;
drop policy if exists "hpp_rakitan_sel" on public.hpp_rakitan; drop policy if exists "hpp_rakitan_del" on public.hpp_rakitan;
create policy "hpp_rakitan_sel" on public.hpp_rakitan for select to authenticated using (public.has_perm('hpp.lihat'));
create policy "hpp_rakitan_del" on public.hpp_rakitan for delete to authenticated using (public.has_perm('hpp.hapus'));
-- tulis resep hanya lewat simpan_rakitan / buat_produk_dari_rakitan / hubungkan_rakitan_produk

drop policy if exists "hpp_rakitan_item_admin" on public.hpp_rakitan_item;
drop policy if exists "hpp_item_sel" on public.hpp_rakitan_item;
create policy "hpp_item_sel" on public.hpp_rakitan_item for select to authenticated using (public.has_perm('hpp.lihat'));

drop policy if exists "bahan_mov_admin_select" on public.bahan_movements;
create policy "bahan_mov_select" on public.bahan_movements for select to authenticated using (public.has_perm('hpp.lihat'));

-- gambar produk
drop policy if exists "product_images_admin_insert" on storage.objects;
drop policy if exists "product_images_admin_update" on storage.objects;
drop policy if exists "product_images_admin_delete" on storage.objects;
create policy "product_images_admin_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and (public.has_perm('barang.tambah') or public.has_perm('barang.edit')));
create policy "product_images_admin_update" on storage.objects for update to authenticated
  using (bucket_id = 'product-images' and public.has_perm('barang.edit'));
create policy "product_images_admin_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'product-images' and public.has_perm('barang.edit'));

-- ---------------------------------------------------------------------
-- 6. SHIFT, STOK, HPP: IZIN DI DATABASE
-- ---------------------------------------------------------------------
create or replace function public.open_shift(p_kas_awal numeric default 0, p_nama_shift text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_user uuid := auth.uid(); v_nama text; v_jam integer; v_shift text; v_id bigint;
begin
  if v_user is null then raise exception 'Belum login'; end if;
  if not public.has_perm('transaksi.buat') then raise exception 'Tidak punya izin membuka toko'; end if;
  select pr.nama into v_nama from public.profiles pr where pr.id = v_user;
  if v_nama is null then raise exception 'Profil user tidak ditemukan'; end if;
  if coalesce(p_kas_awal, 0) < 0 then raise exception 'Kas awal tidak valid'; end if;
  if exists (select 1 from public.shifts s where s.waktu_tutup is null) then raise exception 'Toko sudah dibuka. Tutup shift yang berjalan terlebih dahulu'; end if;
  v_jam := extract(hour from (now() at time zone 'Asia/Jakarta'))::integer;
  v_shift := coalesce(nullif(trim(p_nama_shift), ''), case when v_jam < 11 then 'Pagi' when v_jam < 17 then 'Siang' else 'Malam' end);
  insert into public.shifts (nama_shift, user_id, nama_kasir, kas_awal) values (v_shift, v_user, v_nama, coalesce(p_kas_awal, 0)) returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.close_shift(p_kas_akhir numeric, p_catatan text default null)
returns table (id_shift bigint, modal_awal numeric, total_tunai numeric, kas_seharusnya numeric, kas_hitung numeric, selisih numeric)
language plpgsql security definer set search_path = public as $$
declare v_shift public.shifts%rowtype; v_tunai numeric(12,2);
begin
  if not public.has_perm('transaksi.buat') then raise exception 'Tidak punya izin menutup toko'; end if;
  select * into v_shift from public.shifts s where s.waktu_tutup is null for update;
  if not found then raise exception 'Tidak ada shift yang sedang buka'; end if;
  if v_shift.user_id <> auth.uid() and not public.is_admin() then raise exception 'Hanya kasir yang membuka shift atau admin yang boleh menutup'; end if;
  if p_kas_akhir is null or p_kas_akhir < 0 then raise exception 'Kas akhir tidak valid'; end if;
  select coalesce(sum(t.total), 0) into v_tunai from public.transactions t where t.shift_id = v_shift.id and t.metode_bayar = 'tunai' and t.status = 'selesai';
  update public.shifts set kas_akhir = p_kas_akhir, catatan = p_catatan, waktu_tutup = now() where id = v_shift.id;
  return query select v_shift.id, v_shift.kas_awal, v_tunai, v_shift.kas_awal + v_tunai, p_kas_akhir, p_kas_akhir - (v_shift.kas_awal + v_tunai);
end;
$$;

create or replace function public.restock_product(p_product_id bigint, p_jumlah integer, p_catatan text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_prod public.products%rowtype;
begin
  if not public.has_perm('stok.tambah') then raise exception 'Tidak punya izin menambah stok'; end if;
  if p_jumlah is null or p_jumlah <= 0 then raise exception 'Jumlah harus lebih dari 0'; end if;
  select * into v_prod from public.products where id = p_product_id for update;
  if not found then raise exception 'Produk tidak ditemukan'; end if;
  if v_prod.is_rakitan then raise exception 'Produk rakitan tidak punya stok sendiri. Tambah stok bahan/komponennya'; end if;
  perform set_config('kasirku.bypass_guard', '1', true);
  update public.products set stok = stok + p_jumlah where id = p_product_id;
  insert into public.stock_movements (product_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id)
  values (p_product_id, 'masuk', p_jumlah, v_prod.stok, v_prod.stok + p_jumlah, coalesce(p_catatan, 'Barang masuk'), auth.uid());
  perform public.audit('tambah_stok', 'produk', p_product_id::text, jsonb_build_object('nama', v_prod.nama, 'jumlah', p_jumlah));
end;
$$;

create or replace function public.adjust_stock(p_product_id bigint, p_stok_baru integer, p_catatan text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_prod public.products%rowtype;
begin
  if not public.has_perm('stok.koreksi') then raise exception 'Tidak punya izin koreksi stok'; end if;
  if p_stok_baru is null or p_stok_baru < 0 then raise exception 'Stok baru tidak valid'; end if;
  select * into v_prod from public.products where id = p_product_id for update;
  if not found then raise exception 'Produk tidak ditemukan'; end if;
  if v_prod.is_rakitan then raise exception 'Produk rakitan tidak punya stok sendiri. Koreksi stok bahan/komponennya'; end if;
  perform set_config('kasirku.bypass_guard', '1', true);
  update public.products set stok = p_stok_baru where id = p_product_id;
  insert into public.stock_movements (product_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id)
  values (p_product_id, 'penyesuaian', p_stok_baru - v_prod.stok, v_prod.stok, p_stok_baru, coalesce(p_catatan, 'Penyesuaian stok'), auth.uid());
  perform public.audit('koreksi_stok', 'produk', p_product_id::text, jsonb_build_object('nama', v_prod.nama, 'dari', v_prod.stok, 'ke', p_stok_baru));
end;
$$;

create or replace function public.tandai_sudah_dicek(p_movement_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm('stok.koreksi') then raise exception 'Tidak punya izin menandai pengecekan'; end if;
  update public.stock_movements set perlu_dicek = false where id = p_movement_id;
end;
$$;

create or replace function public.restock_bahan(p_bahan_id bigint, p_jumlah numeric, p_catatan text default null)
returns numeric language plpgsql security definer set search_path = public as $$
declare v_user uuid := auth.uid(); v_b public.hpp_bahan%rowtype;
begin
  if v_user is null then raise exception 'Belum login'; end if;
  if not public.has_perm('stok.tambah') then raise exception 'Tidak punya izin menambah stok bahan'; end if;
  if p_jumlah is null or p_jumlah <= 0 then raise exception 'Jumlah harus lebih dari 0'; end if;
  select * into v_b from public.hpp_bahan where id = p_bahan_id for update;
  if not found then raise exception 'Bahan tidak ditemukan'; end if;
  update public.hpp_bahan set stok = stok + p_jumlah where id = p_bahan_id;
  insert into public.bahan_movements (bahan_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id)
  values (p_bahan_id, 'masuk', p_jumlah, v_b.stok, v_b.stok + p_jumlah, p_catatan, v_user);
  perform public.audit('tambah_stok_bahan', 'bahan', p_bahan_id::text, jsonb_build_object('nama', v_b.nama, 'jumlah', p_jumlah));
  return v_b.stok + p_jumlah;
end;
$$;

create or replace function public.adjust_bahan(p_bahan_id bigint, p_stok_baru numeric, p_catatan text default null)
returns numeric language plpgsql security definer set search_path = public as $$
declare v_user uuid := auth.uid(); v_b public.hpp_bahan%rowtype;
begin
  if v_user is null then raise exception 'Belum login'; end if;
  if not public.has_perm('stok.koreksi') then raise exception 'Tidak punya izin koreksi stok bahan'; end if;
  if p_stok_baru is null or p_stok_baru < 0 then raise exception 'Stok tidak boleh minus'; end if;
  select * into v_b from public.hpp_bahan where id = p_bahan_id for update;
  if not found then raise exception 'Bahan tidak ditemukan'; end if;
  update public.hpp_bahan set stok = p_stok_baru where id = p_bahan_id;
  insert into public.bahan_movements (bahan_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id)
  values (p_bahan_id, 'penyesuaian', p_stok_baru - v_b.stok, v_b.stok, p_stok_baru, p_catatan, v_user);
  perform public.audit('koreksi_stok_bahan', 'bahan', p_bahan_id::text, jsonb_build_object('nama', v_b.nama, 'dari', v_b.stok, 'ke', p_stok_baru));
  return p_stok_baru;
end;
$$;

create or replace function public.terapkan_hpp(p_rakitan_id bigint)
returns numeric language plpgsql security definer set search_path = public as $$
declare v_pid bigint; v_hpp numeric;
begin
  if not public.has_perm('hpp.edit') then raise exception 'Tidak punya izin menerapkan HPP'; end if;
  select product_id into v_pid from public.hpp_rakitan where id = p_rakitan_id;
  if v_pid is null then raise exception 'Rakitan ini belum dihubungkan ke produk'; end if;
  v_hpp := coalesce(public.hpp_hitung(p_rakitan_id), 0);
  perform set_config('kasirku.bypass_guard', '1', true);
  update public.products set harga_beli = v_hpp where id = v_pid;
  return v_hpp;
end;
$$;

create or replace function public.simpan_rakitan(
  p_id bigint, p_nama text, p_hasil_porsi numeric, p_biaya_lain numeric, p_catatan text, p_items jsonb)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_it jsonb;
begin
  if not public.has_perm(case when p_id is null then 'hpp.tambah' else 'hpp.edit' end) then raise exception 'Tidak punya izin mengubah resep'; end if;
  if p_nama is null or trim(p_nama) = '' then raise exception 'Nama rakitan wajib diisi'; end if;
  if p_hasil_porsi is null or p_hasil_porsi <= 0 then raise exception 'Hasil jadi harus lebih dari 0'; end if;
  if p_biaya_lain is null or p_biaya_lain < 0 then raise exception 'Biaya lain tidak boleh minus'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Resep belum punya komponen'; end if;
  if p_id is null then
    insert into public.hpp_rakitan (nama, hasil_porsi, biaya_lain, catatan) values (trim(p_nama), p_hasil_porsi, p_biaya_lain, p_catatan) returning id into v_id;
  else
    update public.hpp_rakitan set nama = trim(p_nama), hasil_porsi = p_hasil_porsi, biaya_lain = p_biaya_lain, catatan = p_catatan where id = p_id returning id into v_id;
    if v_id is null then raise exception 'Rakitan tidak ditemukan'; end if;
    delete from public.hpp_rakitan_item where rakitan_id = v_id;
  end if;
  for v_it in select * from jsonb_array_elements(p_items) loop
    insert into public.hpp_rakitan_item (rakitan_id, bahan_id, product_id, jumlah)
    values (v_id, nullif(v_it ->> 'bahan_id', '')::bigint, nullif(v_it ->> 'product_id', '')::bigint, (v_it ->> 'jumlah')::numeric);
  end loop;
  perform public.audit(case when p_id is null then 'tambah_resep' else 'ubah_resep' end, 'rakitan', v_id::text, jsonb_build_object('nama', trim(p_nama)));
  return v_id;
end;
$$;

create or replace function public.buat_produk_dari_rakitan(p_rakitan_id bigint, p_harga_jual numeric, p_category_id bigint default null, p_sku text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_r public.hpp_rakitan%rowtype; v_pid bigint;
begin
  if not (public.has_perm('hpp.edit') and public.has_perm('barang.tambah')) then raise exception 'Tidak punya izin membuat produk dari rakitan'; end if;
  if p_harga_jual is null or p_harga_jual < 0 then raise exception 'Harga jual tidak valid'; end if;
  select * into v_r from public.hpp_rakitan where id = p_rakitan_id for update;
  if not found then raise exception 'Rakitan tidak ditemukan'; end if;
  if v_r.product_id is not null then raise exception 'Rakitan ini sudah terhubung ke produk'; end if;
  perform set_config('kasirku.bypass_guard', '1', true);
  insert into public.products (nama, sku, satuan, category_id, harga_beli, harga_jual, stok, stok_minimum, is_rakitan)
  values (v_r.nama, nullif(trim(coalesce(p_sku, '')), ''), 'Porsi', p_category_id, coalesce(public.hpp_hitung(p_rakitan_id), 0), p_harga_jual, 0, 0, true)
  returning id into v_pid;
  update public.hpp_rakitan set product_id = v_pid where id = p_rakitan_id;
  return v_pid;
end;
$$;

create or replace function public.hubungkan_rakitan_produk(p_rakitan_id bigint, p_product_id bigint)
returns numeric language plpgsql security definer set search_path = public as $$
declare v_hpp numeric;
begin
  if not public.has_perm('hpp.edit') then raise exception 'Tidak punya izin menghubungkan rakitan'; end if;
  if not exists (select 1 from public.hpp_rakitan where id = p_rakitan_id) then raise exception 'Rakitan tidak ditemukan'; end if;
  if not exists (select 1 from public.products where id = p_product_id) then raise exception 'Produk tidak ditemukan'; end if;
  if exists (select 1 from public.hpp_rakitan_item where product_id = p_product_id) then raise exception 'Produk ini sudah dipakai sebagai komponen resep lain'; end if;
  perform set_config('kasirku.bypass_guard', '1', true);
  update public.hpp_rakitan set product_id = p_product_id where id = p_rakitan_id;
  v_hpp := coalesce(public.hpp_hitung(p_rakitan_id), 0);
  update public.products set harga_beli = v_hpp where id = p_product_id;
  return v_hpp;
end;
$$;

-- ---------------------------------------------------------------------
-- 7. create_sale: izin + tautan stok ke transaksi
-- ---------------------------------------------------------------------
create or replace function public.create_sale(
  p_items jsonb, p_bayar numeric default null, p_metode text default 'tunai', p_client_id uuid default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid(); v_shift_id bigint; v_trx_id bigint; v_kode text; v_total numeric(12,2) := 0;
  v_item jsonb; v_prod public.products%rowtype; v_rak public.hpp_rakitan%rowtype; v_comp record;
  v_qty integer; v_subtotal numeric(12,2); v_modal numeric(12,2); v_need numeric;
  v_stok_b numeric; v_nama_b text; v_stok_p integer; v_nama_p text;
begin
  if v_user is null then raise exception 'Belum login'; end if;
  if not public.has_perm('transaksi.buat') then raise exception 'Tidak punya izin membuat transaksi'; end if;
  if p_metode not in ('tunai', 'qris', 'transfer') then raise exception 'Metode pembayaran tidak valid'; end if;
  if p_client_id is not null then
    select t.id into v_trx_id from public.transactions t where t.client_id = p_client_id and t.user_id = v_user;
    if found then return v_trx_id; end if;
  end if;
  select s.id into v_shift_id from public.shifts s where s.waktu_tutup is null;
  if v_shift_id is null then raise exception 'Toko belum dibuka. Buka shift terlebih dahulu'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Keranjang kosong'; end if;

  perform set_config('kasirku.bypass_guard', '1', true);
  insert into public.transactions (user_id, total, bayar, kembalian, metode_bayar, shift_id, client_id)
  values (v_user, 0, 0, 0, p_metode, v_shift_id, p_client_id) returning id into v_trx_id;
  v_kode := 'TRK-' || lpad(v_trx_id::text, 5, '0');

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'jumlah')::integer;
    if v_qty is null or v_qty <= 0 then raise exception 'Jumlah barang harus lebih dari 0'; end if;
    select * into v_prod from public.products where id = (v_item ->> 'product_id')::bigint and aktif = true for update;
    if not found then raise exception 'Produk % tidak ditemukan atau nonaktif', v_item ->> 'product_id'; end if;
    v_subtotal := v_prod.harga_jual * v_qty;
    v_total := v_total + v_subtotal;

    if v_prod.is_rakitan then
      select * into v_rak from public.hpp_rakitan where product_id = v_prod.id;
      if not found or not exists (select 1 from public.hpp_rakitan_item where rakitan_id = v_rak.id) then raise exception 'Resep "%" belum lengkap', v_prod.nama; end if;
      v_modal := coalesce(public.hpp_hitung(v_rak.id), 0);
      for v_comp in select i.bahan_id, i.product_id, i.jumlah from public.hpp_rakitan_item i where i.rakitan_id = v_rak.id order by i.id loop
        v_need := round(v_comp.jumlah * v_qty / v_rak.hasil_porsi, 4);
        if v_comp.bahan_id is not null then
          select b.stok, b.nama into v_stok_b, v_nama_b from public.hpp_bahan b where b.id = v_comp.bahan_id for update;
          if v_stok_b < v_need then raise exception 'Stok bahan "%" tidak cukup (sisa %, perlu %)', v_nama_b, v_stok_b, v_need; end if;
          update public.hpp_bahan set stok = stok - v_need where id = v_comp.bahan_id;
          insert into public.bahan_movements (bahan_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id, transaction_id)
          values (v_comp.bahan_id, 'keluar', v_need, v_stok_b, v_stok_b - v_need, 'Resep ' || v_prod.nama || ' · ' || v_kode, v_user, v_trx_id);
        else
          if v_need <> trunc(v_need) then raise exception 'Resep "%": jumlah barang toko per penjualan harus bulat (atur hasil porsi = 1)', v_prod.nama; end if;
          select p.stok, p.nama into v_stok_p, v_nama_p from public.products p where p.id = v_comp.product_id for update;
          if v_stok_p < v_need then raise exception 'Stok "%" tidak cukup untuk resep "%" (sisa %, perlu %)', v_nama_p, v_prod.nama, v_stok_p, v_need::integer; end if;
          update public.products set stok = stok - v_need::integer where id = v_comp.product_id;
          insert into public.stock_movements (product_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id, transaction_id)
          values (v_comp.product_id, 'keluar', v_need::integer, v_stok_p, v_stok_p - v_need::integer, 'Dipakai resep ' || v_prod.nama || ' · ' || v_kode, v_user, v_trx_id);
        end if;
      end loop;
      insert into public.transaction_items (transaction_id, product_id, nama_produk, jumlah, harga_satuan, harga_beli, subtotal)
      values (v_trx_id, v_prod.id, v_prod.nama, v_qty, v_prod.harga_jual, v_modal, v_subtotal);
    else
      if v_prod.stok < v_qty then raise exception 'Stok "%" tidak cukup (sisa %, diminta %)', v_prod.nama, v_prod.stok, v_qty; end if;
      insert into public.transaction_items (transaction_id, product_id, nama_produk, jumlah, harga_satuan, harga_beli, subtotal)
      values (v_trx_id, v_prod.id, v_prod.nama, v_qty, v_prod.harga_jual, v_prod.harga_beli, v_subtotal);
      update public.products set stok = stok - v_qty where id = v_prod.id;
      insert into public.stock_movements (product_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id, transaction_id)
      values (v_prod.id, 'keluar', v_qty, v_prod.stok, v_prod.stok - v_qty, 'Penjualan ' || v_kode, v_user, v_trx_id);
    end if;
  end loop;

  if p_metode = 'tunai' then
    if p_bayar is null or p_bayar < v_total then raise exception 'Uang bayar kurang (total %, bayar %)', v_total, coalesce(p_bayar, 0); end if;
    update public.transactions set total = v_total, bayar = p_bayar, kembalian = p_bayar - v_total where id = v_trx_id;
  else
    update public.transactions set total = v_total, bayar = v_total, kembalian = 0 where id = v_trx_id;
  end if;
  return v_trx_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 8. PEMBATALAN TRANSAKSI
-- ---------------------------------------------------------------------
create or replace function public.batalkan_transaksi(p_id bigint, p_alasan text)
returns void language plpgsql security definer set search_path = public as $$
declare v_t public.transactions%rowtype; v_m record; v_sf integer; v_sb numeric; v_kode text; v_n integer := 0;
begin
  if auth.uid() is null then raise exception 'Belum login'; end if;
  if not public.has_perm('transaksi.batal') then raise exception 'Tidak punya izin membatalkan transaksi'; end if;
  if p_alasan is null or length(trim(p_alasan)) < 3 then raise exception 'Alasan pembatalan wajib diisi'; end if;
  select * into v_t from public.transactions where id = p_id for update;
  if not found then raise exception 'Transaksi tidak ditemukan'; end if;
  if v_t.status = 'batal' then raise exception 'Transaksi sudah dibatalkan'; end if;
  if not public.is_admin() then
    if v_t.user_id <> auth.uid() then raise exception 'Kamu hanya bisa membatalkan transaksimu sendiri'; end if;
    if not exists (select 1 from public.shifts s where s.id = v_t.shift_id and s.waktu_tutup is null) then
      raise exception 'Shift transaksi ini sudah ditutup. Minta admin untuk membatalkannya';
    end if;
  end if;
  v_kode := 'TRK-' || lpad(p_id::text, 5, '0');
  perform set_config('kasirku.bypass_guard', '1', true);

  for v_m in select product_id, jumlah from public.stock_movements where transaction_id = p_id and tipe = 'keluar' order by id loop
    select stok into v_sf from public.products where id = v_m.product_id for update;
    update public.products set stok = stok + v_m.jumlah where id = v_m.product_id;
    insert into public.stock_movements (product_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id, transaction_id)
    values (v_m.product_id, 'masuk', v_m.jumlah, v_sf, v_sf + v_m.jumlah, 'Pembatalan ' || v_kode, auth.uid(), p_id);
    v_n := v_n + 1;
  end loop;
  for v_m in select bahan_id, jumlah from public.bahan_movements where transaction_id = p_id and tipe = 'keluar' order by id loop
    select stok into v_sb from public.hpp_bahan where id = v_m.bahan_id for update;
    update public.hpp_bahan set stok = stok + v_m.jumlah where id = v_m.bahan_id;
    insert into public.bahan_movements (bahan_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id, transaction_id)
    values (v_m.bahan_id, 'masuk', v_m.jumlah, v_sb, v_sb + v_m.jumlah, 'Pembatalan ' || v_kode, auth.uid(), p_id);
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'Catatan stok transaksi ini tidak ditemukan; tidak bisa dibatalkan otomatis'; end if;

  update public.transactions set status = 'batal', batal_at = now(), batal_oleh = auth.uid(), batal_alasan = trim(p_alasan) where id = p_id;
  perform public.audit('batalkan_transaksi', 'transaksi', p_id::text, jsonb_build_object('kode', v_kode, 'total', v_t.total, 'alasan', trim(p_alasan)));
end;
$$;

-- ---------------------------------------------------------------------
-- 9. DASHBOARD & LAPORAN (abaikan transaksi batal; modal hanya untuk yang berhak)
-- ---------------------------------------------------------------------
create or replace function public.dashboard_today()
returns table (penjualan_hari_ini numeric, penjualan_kemarin numeric, persen_vs_kemarin numeric,
               jumlah_transaksi bigint, produk_keluar bigint, jenis_item bigint,
               estimasi_laba numeric, margin_persen numeric, modal_terjual numeric)
language plpgsql stable security definer set search_path = public as $$
declare v_today date := (now() at time zone 'Asia/Jakarta')::date; v_m boolean := public.has_perm('modal.lihat');
begin
  if auth.uid() is null then raise exception 'Belum login'; end if;
  return query
  with tx as (
    select (t.created_at at time zone 'Asia/Jakarta')::date as tgl, t.id as trx_id, t.total as trx_total
    from public.transactions t
    where t.status = 'selesai' and (t.created_at at time zone 'Asia/Jakarta')::date >= v_today - 1
  ),
  agg as (
    select coalesce(sum(tx.trx_total) filter (where tx.tgl = v_today), 0) as hari_ini,
           coalesce(sum(tx.trx_total) filter (where tx.tgl = v_today - 1), 0) as kemarin,
           count(*) filter (where tx.tgl = v_today) as trx from tx
  ),
  it as (
    select coalesce(sum(i.jumlah), 0) as qty, count(distinct i.product_id) as jenis,
           coalesce(sum(i.harga_beli * i.jumlah), 0) as modal, coalesce(sum(i.subtotal - i.harga_beli * i.jumlah), 0) as laba
    from public.transaction_items i join tx on tx.trx_id = i.transaction_id where tx.tgl = v_today
  )
  select agg.hari_ini, agg.kemarin,
         case when agg.kemarin = 0 then null else round((agg.hari_ini - agg.kemarin) / agg.kemarin * 100, 1) end,
         agg.trx, it.qty::bigint, it.jenis,
         case when v_m then it.laba end,
         case when v_m then (case when agg.hari_ini = 0 then 0 else round(it.laba / agg.hari_ini * 100, 1) end) end,
         case when v_m then it.modal end
  from agg, it;
end;
$$;

create or replace function public.report_daily(p_dari date, p_sampai date)
returns table (tanggal date, jumlah_transaksi bigint, total_penjualan numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_perm('laporan.lihat') then raise exception 'Tidak punya izin melihat laporan'; end if;
  return query
  select d::date, coalesce(x.trx, 0), coalesce(x.omzet, 0)
  from generate_series(p_dari, p_sampai, interval '1 day') as d
  left join (select (t.created_at at time zone 'Asia/Jakarta')::date as tgl, count(*) as trx, sum(t.total) as omzet
             from public.transactions t where t.status = 'selesai' group by 1) x on x.tgl = d::date order by 1;
end;
$$;

create or replace function public.report_summary(p_dari date, p_sampai date)
returns table (jumlah_transaksi bigint, total_omzet numeric, laba_bersih numeric, produk_terjual bigint, rata_rata_transaksi numeric, margin_persen numeric)
language plpgsql stable security definer set search_path = public as $$
declare v_m boolean := public.has_perm('modal.lihat');
begin
  if not public.has_perm('laporan.lihat') then raise exception 'Tidak punya izin melihat laporan'; end if;
  return query
  with a as (
    select count(distinct t.id) as trx, coalesce(sum(i.subtotal), 0) as omzet, coalesce(sum(i.subtotal - i.harga_beli * i.jumlah), 0) as laba, coalesce(sum(i.jumlah), 0) as qty
    from public.transactions t join public.transaction_items i on i.transaction_id = t.id
    where t.status = 'selesai' and (t.created_at at time zone 'Asia/Jakarta')::date between p_dari and p_sampai
  )
  select a.trx, a.omzet, case when v_m then a.laba end, a.qty::bigint, case when a.trx = 0 then 0 else round(a.omzet / a.trx, 0) end,
         case when v_m then (case when a.omzet = 0 then 0 else round(a.laba / a.omzet * 100, 1) end) end
  from a;
end;
$$;

create or replace function public.report_top_products(p_dari date, p_sampai date, p_limit integer default 5)
returns table (product_id bigint, nama_produk text, nama_kategori text, total_terjual bigint, total_penjualan numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_perm('laporan.lihat') then raise exception 'Tidak punya izin melihat laporan'; end if;
  return query
  select i.product_id, max(i.nama_produk), coalesce(c.nama, 'Lain-lain'), sum(i.jumlah)::bigint, sum(i.subtotal)
  from public.transaction_items i
  join public.transactions t on t.id = i.transaction_id join public.products p on p.id = i.product_id left join public.categories c on c.id = p.category_id
  where t.status = 'selesai' and (t.created_at at time zone 'Asia/Jakarta')::date between p_dari and p_sampai
  group by i.product_id, coalesce(c.nama, 'Lain-lain') order by sum(i.jumlah) desc limit p_limit;
end;
$$;

create or replace function public.report_top_categories(p_dari date, p_sampai date)
returns table (kategori text, total_omzet numeric, persen numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_perm('laporan.lihat') then raise exception 'Tidak punya izin melihat laporan'; end if;
  return query
  select coalesce(c.nama, 'Lain-lain'), sum(i.subtotal), round(sum(i.subtotal) * 100 / nullif(sum(sum(i.subtotal)) over (), 0), 1)
  from public.transaction_items i
  join public.transactions t on t.id = i.transaction_id join public.products p on p.id = i.product_id left join public.categories c on c.id = p.category_id
  where t.status = 'selesai' and (t.created_at at time zone 'Asia/Jakarta')::date between p_dari and p_sampai
  group by coalesce(c.nama, 'Lain-lain') order by sum(i.subtotal) desc;
end;
$$;

-- Laporan custom: mengembalikan baris-baris sebagai JSON; kolom dipilih & ditata di aplikasi.
-- jenis: transaksi | produk | stok | bahan
create or replace function public.report_rows(
  p_jenis text, p_dari date, p_sampai date,
  p_category_id bigint default null, p_product_id bigint default null, p_user_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_m boolean := public.has_perm('modal.lihat'); v_res jsonb;
begin
  if not public.has_perm('laporan.lihat') then raise exception 'Tidak punya izin melihat laporan'; end if;
  if p_jenis not in ('transaksi', 'produk', 'stok', 'bahan') then raise exception 'Jenis laporan tidak dikenal'; end if;
  if p_jenis in ('transaksi', 'produk') then
    if p_dari is null or p_sampai is null or p_dari > p_sampai then raise exception 'Periode tidak valid'; end if;
    if p_sampai - p_dari > 366 then raise exception 'Periode maksimal 1 tahun'; end if;
  end if;

  if p_jenis = 'transaksi' then
    select coalesce(jsonb_agg(to_jsonb(r) order by r.waktu), '[]'::jsonb) into v_res from (
      select 'TRK-' || lpad(t.id::text, 5, '0') as kode,
             to_char(t.created_at at time zone 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') as waktu,
             coalesce(pr.nama, '-') as kasir, t.metode_bayar as metode,
             (select coalesce(sum(i.jumlah), 0) from public.transaction_items i where i.transaction_id = t.id) as item,
             t.total, t.status,
             case when v_m then (select coalesce(sum(i.subtotal - i.harga_beli * i.jumlah), 0) from public.transaction_items i where i.transaction_id = t.id) end as laba
        from public.transactions t left join public.profiles pr on pr.id = t.user_id
       where (t.created_at at time zone 'Asia/Jakarta')::date between p_dari and p_sampai
         and (p_user_id is null or t.user_id = p_user_id)
         and (p_product_id is null or exists (select 1 from public.transaction_items i where i.transaction_id = t.id and i.product_id = p_product_id))
         and (p_category_id is null or exists (select 1 from public.transaction_items i join public.products p on p.id = i.product_id where i.transaction_id = t.id and p.category_id = p_category_id))
    ) r;
  elsif p_jenis = 'produk' then
    select coalesce(jsonb_agg(to_jsonb(r) order by r.qty desc), '[]'::jsonb) into v_res from (
      select max(i.nama_produk) as produk, coalesce(c.nama, 'Lain-lain') as kategori,
             sum(i.jumlah)::bigint as qty, sum(i.subtotal) as omzet,
             case when v_m then sum(i.harga_beli * i.jumlah) end as modal,
             case when v_m then sum(i.subtotal - i.harga_beli * i.jumlah) end as laba,
             case when v_m then (case when sum(i.subtotal) = 0 then 0 else round(sum(i.subtotal - i.harga_beli * i.jumlah) * 100 / sum(i.subtotal), 1) end) end as margin
        from public.transaction_items i
        join public.transactions t on t.id = i.transaction_id
        join public.products p on p.id = i.product_id left join public.categories c on c.id = p.category_id
       where t.status = 'selesai' and (t.created_at at time zone 'Asia/Jakarta')::date between p_dari and p_sampai
         and (p_product_id is null or i.product_id = p_product_id) and (p_category_id is null or p.category_id = p_category_id)
         and (p_user_id is null or t.user_id = p_user_id)
       group by i.product_id, coalesce(c.nama, 'Lain-lain')
    ) r;
  elsif p_jenis = 'stok' then
    select coalesce(jsonb_agg(to_jsonb(r) order by r.produk), '[]'::jsonb) into v_res from (
      select p.nama as produk, p.sku, p.barcode, coalesce(c.nama, 'Lain-lain') as kategori, p.satuan, p.stok, p.stok_minimum as minimum,
             case when p.stok = 0 then 'Habis' when p.stok <= p.stok_minimum then 'Menipis' else 'Aman' end as status,
             p.harga_jual,
             case when v_m then p.harga_beli end as modal,
             case when v_m then p.harga_beli * p.stok end as nilai_stok
        from public.products p left join public.categories c on c.id = p.category_id
       where p.aktif and not p.is_rakitan and (p_product_id is null or p.id = p_product_id) and (p_category_id is null or p.category_id = p_category_id)
    ) r;
  else
    if not public.has_perm('hpp.lihat') then raise exception 'Tidak punya izin melihat bahan'; end if;
    select coalesce(jsonb_agg(to_jsonb(r) order by r.bahan), '[]'::jsonb) into v_res from (
      select b.nama as bahan, b.satuan, b.stok, b.stok_minimum as minimum,
             case when b.stok <= 0 then 'Habis' when b.stok_minimum > 0 and b.stok <= b.stok_minimum then 'Menipis' else 'Aman' end as status,
             b.harga_per_satuan as harga_satuan, b.harga_per_satuan * b.stok as nilai_stok
        from public.hpp_bahan b
    ) r;
  end if;
  return v_res;
end;
$$;

-- ---------------------------------------------------------------------
-- 10. TUTUP AKSES MODAL LEWAT API LANGSUNG
--     (kasir tidak bisa lagi "select harga_beli" dari products / transaction_items)
-- ---------------------------------------------------------------------
drop view if exists public.v_products;
create view public.v_products as     -- dijalankan sebagai pemilik: kolom modal disaring oleh has_perm
select p.id, p.nama, p.sku, p.barcode, p.category_id, c.nama as kategori, p.satuan, p.gambar_url,
       case when public.has_perm('modal.lihat') then p.harga_beli end as harga_beli,
       p.harga_jual,
       case when public.has_perm('modal.lihat') then p.harga_jual - p.harga_beli end as margin,
       case when public.has_perm('modal.lihat') then (case when p.harga_jual = 0 then 0 else round((p.harga_jual - p.harga_beli) / p.harga_jual * 100, 1) end) end as margin_persen,
       p.stok, p.stok_minimum,
       case when p.is_rakitan then 'rakitan' when p.stok = 0 then 'habis' when p.stok <= p.stok_minimum then 'menipis' else 'aman' end as status_stok,
       p.aktif, p.is_rakitan
from public.products p left join public.categories c on c.id = p.category_id
where public.can_see_catalog();
revoke all on public.v_products from anon;
grant select on public.v_products to authenticated;

do $$
declare cols text;
begin
  select string_agg(quote_ident(column_name), ', ') into cols
    from information_schema.columns where table_schema = 'public' and table_name = 'products' and column_name <> 'harga_beli';
  execute 'revoke select on public.products from anon, authenticated';
  execute 'grant select (' || cols || ') on public.products to authenticated';

  select string_agg(quote_ident(column_name), ', ') into cols
    from information_schema.columns where table_schema = 'public' and table_name = 'transaction_items' and column_name <> 'harga_beli';
  execute 'revoke select on public.transaction_items from anon, authenticated';
  execute 'grant select (' || cols || ') on public.transaction_items to authenticated';
end $$;
-- Catatan: kolom BARU di products / transaction_items perlu di-GRANT SELECT manual
-- (grant select (nama_kolom) on public.products to authenticated).

-- Realtime memancarkan seluruh baris (termasuk modal); aplikasi tidak memakainya.
do $$ begin alter publication supabase_realtime drop table public.products; exception when others then null; end $$;

-- ---------------------------------------------------------------------
-- 11. IZIN EKSEKUSI
-- ---------------------------------------------------------------------
grant execute on function public.has_perm(text)            to authenticated;
grant execute on function public.can_see_catalog()         to authenticated;
grant execute on function public.perm_catalog()            to authenticated;
grant execute on function public.role_perms(text)          to authenticated;
grant execute on function public.set_user_access(uuid, text, text[], boolean, text) to authenticated;
grant execute on function public.batalkan_transaksi(bigint, text) to authenticated;
grant execute on function public.report_rows(text, date, date, bigint, bigint, uuid) to authenticated;

revoke execute on function public.has_perm(text)            from public, anon;
revoke execute on function public.can_see_catalog()         from public, anon;
revoke execute on function public.perm_catalog()            from public, anon;
revoke execute on function public.role_perms(text)          from public, anon;
revoke execute on function public.set_user_access(uuid, text, text[], boolean, text) from public, anon;
revoke execute on function public.batalkan_transaksi(bigint, text) from public, anon;
revoke execute on function public.report_rows(text, date, date, bigint, bigint, uuid) from public, anon;

commit;
