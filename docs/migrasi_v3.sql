-- =====================================================================
-- KasirKu V3 - MIGRASI TAHAP 1  (aman dijalankan ulang)
-- Jalankan SETELAH migrasi_v2.sql, di Supabase > SQL Editor.
--
-- WAJIB sebelum menjalankan: backup database (Supabase > Database >
-- Backups, atau ekspor tabel transactions, transaction_items, products,
-- stock_movements, hpp_*).  Seluruh isi file ini satu transaksi:
-- kalau ada satu error, TIDAK ADA perubahan yang tersimpan.
--
-- Isi tahap 1:
--   1. Kolom baru: products.is_rakitan, stok + kemasan di hpp_bahan
--   2. Resep dua jenis komponen: bahan takaran ATAU barang toko
--   3. Riwayat stok bahan (bahan_movements) + restock/koreksi bahan
--   4. hpp_hitung (modal asli) dan hpp_patokan (pakai harga jual barang)
--   5. Buat produk baru dari rakitan / hubungkan ke produk lama
--   6. create_sale baru: stok rakitan, kunci anti-ganda (client_id)
--   7. dashboard_today: + modal_terjual, laba hanya untuk admin
--   8. v_products menyembunyikan modal dari non-admin; stok rakitan
--      tidak ikut daftar stok menipis
--   9. sync_sale (antrean offline) dikunci
-- Belum termasuk (tahap berikutnya): hak akses custom, audit aktivitas,
-- pembatalan transaksi, kolom deskripsi toko.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. KOLOM BARU
-- ---------------------------------------------------------------------
alter table public.products
  add column if not exists is_rakitan boolean not null default false;

alter table public.hpp_bahan
  add column if not exists stok          numeric(14,4) not null default 0 check (stok >= 0),
  add column if not exists stok_minimum  numeric(14,4) not null default 0 check (stok_minimum >= 0),
  add column if not exists isi_kemasan   numeric(14,4) check (isi_kemasan is null or isi_kemasan > 0),
  add column if not exists harga_kemasan numeric(14,2) check (harga_kemasan is null or harga_kemasan >= 0);
-- harga_per_satuan (sudah ada) = harga 1 takaran (mis. 1 gram).
-- isi_kemasan + harga_kemasan hanya bantuan hitung di layar:
-- harga_per_satuan = harga_kemasan / isi_kemasan.

-- ---------------------------------------------------------------------
-- 2. RESEP: SATU BARIS = BAHAN TAKARAN *ATAU* BARANG TOKO
-- ---------------------------------------------------------------------
alter table public.hpp_rakitan_item alter column bahan_id drop not null;
alter table public.hpp_rakitan_item
  add column if not exists product_id bigint references public.products(id) on delete restrict;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'hpp_item_satu_sumber') then
    alter table public.hpp_rakitan_item
      add constraint hpp_item_satu_sumber check ((bahan_id is null) <> (product_id is null));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'hpp_item_produk_bulat') then
    alter table public.hpp_rakitan_item
      add constraint hpp_item_produk_bulat check (product_id is null or jumlah = trunc(jumlah));
  end if;
end $$;

create unique index if not exists uq_hpp_item_produk
  on public.hpp_rakitan_item (rakitan_id, product_id) where product_id is not null;

-- Barang toko yang dipakai sebagai komponen tidak boleh produk rakitan lain.
create or replace function public.check_hpp_item()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.product_id is not null and exists (select 1 from public.products where id = new.product_id and is_rakitan) then
    raise exception 'Produk rakitan tidak bisa dijadikan komponen resep lain';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_check_hpp_item on public.hpp_rakitan_item;
create trigger trg_check_hpp_item before insert or update on public.hpp_rakitan_item
  for each row execute function public.check_hpp_item();

-- products.is_rakitan selalu mengikuti hpp_rakitan.product_id
create or replace function public.sync_is_rakitan()
returns trigger language plpgsql security definer set search_path = public as $$
begin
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
drop trigger if exists trg_sync_is_rakitan on public.hpp_rakitan;
create trigger trg_sync_is_rakitan after insert or update of product_id or delete on public.hpp_rakitan
  for each row execute function public.sync_is_rakitan();

update public.products set is_rakitan = true
 where id in (select product_id from public.hpp_rakitan where product_id is not null);

-- ---------------------------------------------------------------------
-- 3. RIWAYAT STOK BAHAN
-- ---------------------------------------------------------------------
create table if not exists public.bahan_movements (
  id             bigint generated always as identity primary key,
  bahan_id       bigint not null references public.hpp_bahan(id) on delete cascade,
  tipe           text not null check (tipe in ('masuk', 'keluar', 'penyesuaian')),
  jumlah         numeric(14,4) not null,
  stok_sebelum   numeric(14,4) not null,
  stok_sesudah   numeric(14,4) not null,
  catatan        text,
  user_id        uuid references public.profiles(id),
  transaction_id bigint references public.transactions(id) on delete set null,
  created_at     timestamptz not null default now()
);
create index if not exists idx_bahan_mov_bahan on public.bahan_movements (bahan_id, created_at desc);
create index if not exists idx_bahan_mov_trx   on public.bahan_movements (transaction_id);

alter table public.bahan_movements enable row level security;
drop policy if exists "bahan_mov_admin_select" on public.bahan_movements;
create policy "bahan_mov_admin_select" on public.bahan_movements for select to authenticated
  using (public.is_admin());
-- Tidak ada policy insert/update/delete: hanya fungsi di bawah yang menulis.

create or replace function public.restock_bahan(p_bahan_id bigint, p_jumlah numeric, p_catatan text default null)
returns numeric language plpgsql security definer set search_path = public as $$
declare v_user uuid := auth.uid(); v_b public.hpp_bahan%rowtype;
begin
  if v_user is null then raise exception 'Belum login'; end if;
  if not public.is_admin() then raise exception 'Hanya admin yang boleh menambah stok bahan'; end if;
  if p_jumlah is null or p_jumlah <= 0 then raise exception 'Jumlah harus lebih dari 0'; end if;
  select * into v_b from public.hpp_bahan where id = p_bahan_id for update;
  if not found then raise exception 'Bahan tidak ditemukan'; end if;
  update public.hpp_bahan set stok = stok + p_jumlah where id = p_bahan_id;
  insert into public.bahan_movements (bahan_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id)
  values (p_bahan_id, 'masuk', p_jumlah, v_b.stok, v_b.stok + p_jumlah, p_catatan, v_user);
  return v_b.stok + p_jumlah;
end;
$$;

create or replace function public.adjust_bahan(p_bahan_id bigint, p_stok_baru numeric, p_catatan text default null)
returns numeric language plpgsql security definer set search_path = public as $$
declare v_user uuid := auth.uid(); v_b public.hpp_bahan%rowtype;
begin
  if v_user is null then raise exception 'Belum login'; end if;
  if not public.is_admin() then raise exception 'Hanya admin yang boleh koreksi stok bahan'; end if;
  if p_stok_baru is null or p_stok_baru < 0 then raise exception 'Stok tidak boleh minus'; end if;
  select * into v_b from public.hpp_bahan where id = p_bahan_id for update;
  if not found then raise exception 'Bahan tidak ditemukan'; end if;
  update public.hpp_bahan set stok = p_stok_baru where id = p_bahan_id;
  insert into public.bahan_movements (bahan_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id)
  values (p_bahan_id, 'penyesuaian', p_stok_baru - v_b.stok, v_b.stok, p_stok_baru, p_catatan, v_user);
  return p_stok_baru;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. HPP: MODAL ASLI vs PATOKAN HARGA
--    modal asli  = bahan x harga_per_satuan + barang toko x harga_beli
--    patokan     = bahan x harga_per_satuan + barang toko x harga_jual
--    (keduanya + biaya_lain, dibagi hasil_porsi)
-- ---------------------------------------------------------------------
create or replace function public.hpp_hitung(p_rakitan_id bigint)
returns numeric language sql stable set search_path = public as $$
  select round((
      coalesce((select sum(i.jumlah * b.harga_per_satuan) from public.hpp_rakitan_item i
                join public.hpp_bahan b on b.id = i.bahan_id where i.rakitan_id = r.id), 0)
    + coalesce((select sum(i.jumlah * p.harga_beli) from public.hpp_rakitan_item i
                join public.products p on p.id = i.product_id where i.rakitan_id = r.id), 0)
    + r.biaya_lain) / r.hasil_porsi, 2)
  from public.hpp_rakitan r where r.id = p_rakitan_id;
$$;

create or replace function public.hpp_patokan(p_rakitan_id bigint)
returns numeric language sql stable set search_path = public as $$
  select round((
      coalesce((select sum(i.jumlah * b.harga_per_satuan) from public.hpp_rakitan_item i
                join public.hpp_bahan b on b.id = i.bahan_id where i.rakitan_id = r.id), 0)
    + coalesce((select sum(i.jumlah * p.harga_jual) from public.hpp_rakitan_item i
                join public.products p on p.id = i.product_id where i.rakitan_id = r.id), 0)
    + r.biaya_lain) / r.hasil_porsi, 2)
  from public.hpp_rakitan r where r.id = p_rakitan_id;
$$;

-- ---------------------------------------------------------------------
-- 5. RAKITAN -> PRODUK JUALAN
-- ---------------------------------------------------------------------
create or replace function public.buat_produk_dari_rakitan(
  p_rakitan_id bigint, p_harga_jual numeric, p_category_id bigint default null, p_sku text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_r public.hpp_rakitan%rowtype; v_pid bigint;
begin
  if not public.is_admin() then raise exception 'Hanya admin yang boleh membuat produk dari rakitan'; end if;
  if p_harga_jual is null or p_harga_jual < 0 then raise exception 'Harga jual tidak valid'; end if;
  select * into v_r from public.hpp_rakitan where id = p_rakitan_id for update;
  if not found then raise exception 'Rakitan tidak ditemukan'; end if;
  if v_r.product_id is not null then raise exception 'Rakitan ini sudah terhubung ke produk'; end if;
  insert into public.products (nama, sku, satuan, category_id, harga_beli, harga_jual, stok, stok_minimum, is_rakitan)
  values (v_r.nama, nullif(trim(coalesce(p_sku, '')), ''), 'Porsi', p_category_id,
          coalesce(public.hpp_hitung(p_rakitan_id), 0), p_harga_jual, 0, 0, true)
  returning id into v_pid;
  update public.hpp_rakitan set product_id = v_pid where id = p_rakitan_id;
  return v_pid;
end;
$$;

create or replace function public.hubungkan_rakitan_produk(p_rakitan_id bigint, p_product_id bigint)
returns numeric language plpgsql security definer set search_path = public as $$
declare v_hpp numeric;
begin
  if not public.is_admin() then raise exception 'Hanya admin yang boleh menghubungkan rakitan'; end if;
  if not exists (select 1 from public.hpp_rakitan where id = p_rakitan_id) then raise exception 'Rakitan tidak ditemukan'; end if;
  if not exists (select 1 from public.products where id = p_product_id) then raise exception 'Produk tidak ditemukan'; end if;
  if exists (select 1 from public.hpp_rakitan_item where product_id = p_product_id and rakitan_id = p_rakitan_id) then
    raise exception 'Produk ini dipakai sebagai komponen resep yang sama';
  end if;
  if exists (select 1 from public.hpp_rakitan_item where product_id = p_product_id) then
    raise exception 'Produk ini sudah dipakai sebagai komponen resep lain';
  end if;
  update public.hpp_rakitan set product_id = p_product_id where id = p_rakitan_id;  -- unik per produk
  v_hpp := coalesce(public.hpp_hitung(p_rakitan_id), 0);
  update public.products set harga_beli = v_hpp where id = p_product_id;
  return v_hpp;
end;
$$;

-- Simpan resep secara atomik (rakitan + semua komponennya dalam satu transaksi)
create or replace function public.simpan_rakitan(
  p_id bigint, p_nama text, p_hasil_porsi numeric, p_biaya_lain numeric, p_catatan text, p_items jsonb)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_it jsonb;
begin
  if not public.is_admin() then raise exception 'Hanya admin yang boleh mengubah resep'; end if;
  if p_nama is null or trim(p_nama) = '' then raise exception 'Nama rakitan wajib diisi'; end if;
  if p_hasil_porsi is null or p_hasil_porsi <= 0 then raise exception 'Hasil jadi harus lebih dari 0'; end if;
  if p_biaya_lain is null or p_biaya_lain < 0 then raise exception 'Biaya lain tidak boleh minus'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Resep belum punya komponen'; end if;
  if p_id is null then
    insert into public.hpp_rakitan (nama, hasil_porsi, biaya_lain, catatan)
    values (trim(p_nama), p_hasil_porsi, p_biaya_lain, p_catatan) returning id into v_id;
  else
    update public.hpp_rakitan set nama = trim(p_nama), hasil_porsi = p_hasil_porsi, biaya_lain = p_biaya_lain, catatan = p_catatan
     where id = p_id returning id into v_id;
    if v_id is null then raise exception 'Rakitan tidak ditemukan'; end if;
    delete from public.hpp_rakitan_item where rakitan_id = v_id;
  end if;
  for v_it in select * from jsonb_array_elements(p_items) loop
    insert into public.hpp_rakitan_item (rakitan_id, bahan_id, product_id, jumlah)
    values (v_id, nullif(v_it ->> 'bahan_id', '')::bigint, nullif(v_it ->> 'product_id', '')::bigint, (v_it ->> 'jumlah')::numeric);
  end loop;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 6. create_sale BARU
--    - produk biasa: kurangi stok produk (seperti sebelumnya)
--    - produk rakitan: kurangi stok komponen resep, TIDAK menyentuh stok
--      produk rakitannya sendiri; modal tersimpan = hpp_hitung saat itu
--    - p_client_id: kirim ulang dengan id yang sama tidak membuat transaksi ganda
-- ---------------------------------------------------------------------
drop function if exists public.create_sale(jsonb, numeric, text);

create or replace function public.create_sale(
  p_items jsonb, p_bayar numeric default null, p_metode text default 'tunai', p_client_id uuid default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_user     uuid := auth.uid();
  v_shift_id bigint;
  v_trx_id   bigint;
  v_kode     text;
  v_total    numeric(12,2) := 0;
  v_item     jsonb;
  v_prod     public.products%rowtype;
  v_rak      public.hpp_rakitan%rowtype;
  v_comp     record;
  v_qty      integer;
  v_subtotal numeric(12,2);
  v_modal    numeric(12,2);
  v_need     numeric;
  v_stok_b   numeric;
  v_nama_b   text;
  v_stok_p   integer;
  v_nama_p   text;
begin
  if v_user is null then raise exception 'Belum login'; end if;
  if not exists (select 1 from public.profiles pr where pr.id = v_user) then raise exception 'Profil user tidak ditemukan'; end if;
  if p_metode not in ('tunai', 'qris', 'transfer') then raise exception 'Metode pembayaran tidak valid'; end if;

  if p_client_id is not null then
    select t.id into v_trx_id from public.transactions t where t.client_id = p_client_id and t.user_id = v_user;
    if found then return v_trx_id; end if;
  end if;

  select s.id into v_shift_id from public.shifts s where s.waktu_tutup is null;
  if v_shift_id is null then raise exception 'Toko belum dibuka. Buka shift terlebih dahulu'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Keranjang kosong'; end if;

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
      if not found or not exists (select 1 from public.hpp_rakitan_item where rakitan_id = v_rak.id) then
        raise exception 'Resep "%" belum lengkap', v_prod.nama;
      end if;
      v_modal := coalesce(public.hpp_hitung(v_rak.id), 0);

      for v_comp in select i.bahan_id, i.product_id, i.jumlah from public.hpp_rakitan_item i where i.rakitan_id = v_rak.id order by i.id loop
        v_need := round(v_comp.jumlah * v_qty / v_rak.hasil_porsi, 4);
        if v_comp.bahan_id is not null then
          select b.stok, b.nama into v_stok_b, v_nama_b from public.hpp_bahan b where b.id = v_comp.bahan_id for update;
          if v_stok_b < v_need then
            raise exception 'Stok bahan "%" tidak cukup (sisa %, perlu %)', v_nama_b, v_stok_b, v_need;
          end if;
          update public.hpp_bahan set stok = stok - v_need where id = v_comp.bahan_id;
          insert into public.bahan_movements (bahan_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id, transaction_id)
          values (v_comp.bahan_id, 'keluar', v_need, v_stok_b, v_stok_b - v_need, 'Resep ' || v_prod.nama || ' · ' || v_kode, v_user, v_trx_id);
        else
          if v_need <> trunc(v_need) then
            raise exception 'Resep "%": jumlah barang toko per penjualan harus bulat (atur hasil porsi = 1)', v_prod.nama;
          end if;
          select p.stok, p.nama into v_stok_p, v_nama_p from public.products p where p.id = v_comp.product_id for update;
          if v_stok_p < v_need then
            raise exception 'Stok "%" tidak cukup untuk resep "%" (sisa %, perlu %)', v_nama_p, v_prod.nama, v_stok_p, v_need::integer;
          end if;
          update public.products set stok = stok - v_need::integer where id = v_comp.product_id;
          insert into public.stock_movements (product_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id)
          values (v_comp.product_id, 'keluar', v_need::integer, v_stok_p, v_stok_p - v_need::integer, 'Dipakai resep ' || v_prod.nama || ' · ' || v_kode, v_user);
        end if;
      end loop;

      insert into public.transaction_items (transaction_id, product_id, nama_produk, jumlah, harga_satuan, harga_beli, subtotal)
      values (v_trx_id, v_prod.id, v_prod.nama, v_qty, v_prod.harga_jual, v_modal, v_subtotal);
    else
      if v_prod.stok < v_qty then raise exception 'Stok "%" tidak cukup (sisa %, diminta %)', v_prod.nama, v_prod.stok, v_qty; end if;
      insert into public.transaction_items (transaction_id, product_id, nama_produk, jumlah, harga_satuan, harga_beli, subtotal)
      values (v_trx_id, v_prod.id, v_prod.nama, v_qty, v_prod.harga_jual, v_prod.harga_beli, v_subtotal);
      update public.products set stok = stok - v_qty where id = v_prod.id;
      insert into public.stock_movements (product_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id)
      values (v_prod.id, 'keluar', v_qty, v_prod.stok, v_prod.stok - v_qty, 'Penjualan ' || v_kode, v_user);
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
-- 7. DASHBOARD: + modal_terjual; laba hanya dikirim ke admin
-- ---------------------------------------------------------------------
drop function if exists public.dashboard_today();
create or replace function public.dashboard_today()
returns table (penjualan_hari_ini numeric, penjualan_kemarin numeric, persen_vs_kemarin numeric,
               jumlah_transaksi bigint, produk_keluar bigint, jenis_item bigint,
               estimasi_laba numeric, margin_persen numeric, modal_terjual numeric)
language plpgsql stable security definer set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_adm   boolean := public.is_admin();
begin
  if auth.uid() is null then raise exception 'Belum login'; end if;
  return query
  with tx as (
    select (t.created_at at time zone 'Asia/Jakarta')::date as tgl, t.id as trx_id, t.total as trx_total
    from public.transactions t where (t.created_at at time zone 'Asia/Jakarta')::date >= v_today - 1
  ),
  agg as (
    select coalesce(sum(tx.trx_total) filter (where tx.tgl = v_today), 0) as hari_ini,
           coalesce(sum(tx.trx_total) filter (where tx.tgl = v_today - 1), 0) as kemarin,
           count(*) filter (where tx.tgl = v_today) as trx from tx
  ),
  it as (
    select coalesce(sum(i.jumlah), 0) as qty, count(distinct i.product_id) as jenis,
           coalesce(sum(i.harga_beli * i.jumlah), 0) as modal,
           coalesce(sum(i.subtotal - i.harga_beli * i.jumlah), 0) as laba
    from public.transaction_items i join tx on tx.trx_id = i.transaction_id where tx.tgl = v_today
  )
  select agg.hari_ini, agg.kemarin,
         case when agg.kemarin = 0 then null else round((agg.hari_ini - agg.kemarin) / agg.kemarin * 100, 1) end,
         agg.trx, it.qty::bigint, it.jenis,
         case when v_adm then it.laba end,
         case when v_adm then (case when agg.hari_ini = 0 then 0 else round(it.laba / agg.hari_ini * 100, 1) end) end,
         case when v_adm then it.modal end
  from agg, it;
end;
$$;

-- ---------------------------------------------------------------------
-- 8. VIEW: modal disembunyikan dari non-admin; rakitan bukan "stok menipis"
-- ---------------------------------------------------------------------
drop view if exists public.v_products;
create view public.v_products with (security_invoker = true) as
select p.id, p.nama, p.sku, p.barcode, p.category_id, c.nama as kategori, p.satuan, p.gambar_url,
       case when public.is_admin() then p.harga_beli end as harga_beli,
       p.harga_jual,
       case when public.is_admin() then p.harga_jual - p.harga_beli end as margin,
       case when public.is_admin() then (case when p.harga_jual = 0 then 0 else round((p.harga_jual - p.harga_beli) / p.harga_jual * 100, 1) end) end as margin_persen,
       p.stok, p.stok_minimum,
       case when p.is_rakitan then 'rakitan' when p.stok = 0 then 'habis' when p.stok <= p.stok_minimum then 'menipis' else 'aman' end as status_stok,
       p.aktif, p.is_rakitan
from public.products p left join public.categories c on c.id = p.category_id;
grant select on public.v_products to authenticated;

create or replace view public.v_stock_summary with (security_invoker = true) as
select count(*) as total_item,
       count(*) filter (where stok > stok_minimum) as stok_aman,
       count(*) filter (where stok > 0 and stok <= stok_minimum) as hampir_habis,
       count(*) filter (where stok = 0) as stok_habis
from public.products where aktif = true and not is_rakitan;

create or replace view public.low_stock_products with (security_invoker = true) as
select id, nama, barcode, stok, stok_minimum, sku, satuan
from public.products where aktif = true and not is_rakitan and stok <= stok_minimum order by stok asc;

create or replace view public.v_stock_alerts with (security_invoker = true) as
select m.id, m.product_id, p.nama as nama_produk, p.sku, m.jumlah, m.stok_sebelum, m.stok_sesudah, m.catatan, m.created_at, m.user_id
from public.stock_movements m join public.products p on p.id = m.product_id
where m.perlu_dicek order by m.created_at desc;

-- ---------------------------------------------------------------------
-- 9. KUNCI sync_sale (antrean offline sudah dihapus: mode full online).
--    sync_sale mempercayai harga dari aplikasi dan bisa membuat stok minus.
-- ---------------------------------------------------------------------
revoke execute on function public.sync_sale(uuid, jsonb, text, numeric, timestamptz) from authenticated, public, anon;

-- ---------------------------------------------------------------------
-- 10. IZIN EKSEKUSI FUNGSI BARU
-- ---------------------------------------------------------------------
grant execute on function public.create_sale(jsonb, numeric, text, uuid)              to authenticated;
grant execute on function public.dashboard_today()                                    to authenticated;
grant execute on function public.hpp_hitung(bigint)                                   to authenticated;
grant execute on function public.hpp_patokan(bigint)                                  to authenticated;
grant execute on function public.restock_bahan(bigint, numeric, text)                 to authenticated;
grant execute on function public.adjust_bahan(bigint, numeric, text)                  to authenticated;
grant execute on function public.buat_produk_dari_rakitan(bigint, numeric, bigint, text) to authenticated;
grant execute on function public.hubungkan_rakitan_produk(bigint, bigint)             to authenticated;
grant execute on function public.simpan_rakitan(bigint, text, numeric, numeric, text, jsonb) to authenticated;

revoke execute on function public.create_sale(jsonb, numeric, text, uuid)             from public, anon;
revoke execute on function public.dashboard_today()                                   from public, anon;
revoke execute on function public.hpp_hitung(bigint)                                  from public, anon;
revoke execute on function public.hpp_patokan(bigint)                                 from public, anon;
revoke execute on function public.restock_bahan(bigint, numeric, text)                from public, anon;
revoke execute on function public.adjust_bahan(bigint, numeric, text)                 from public, anon;
revoke execute on function public.buat_produk_dari_rakitan(bigint, numeric, bigint, text) from public, anon;
revoke execute on function public.hubungkan_rakitan_produk(bigint, bigint)            from public, anon;
revoke execute on function public.simpan_rakitan(bigint, text, numeric, numeric, text, jsonb) from public, anon;

commit;

-- =====================================================================
-- CATATAN KEAMANAN YANG MASIH TERBUKA (ditutup di tahap hak akses):
-- * Tabel products dan transaction_items masih bisa dibaca langsung lewat
--   API oleh kasir (kolom harga_beli). View v_products sudah disembunyikan;
--   penutupan penuh perlu RLS/izin kolom setelah sistem permission jadi.
-- =====================================================================
