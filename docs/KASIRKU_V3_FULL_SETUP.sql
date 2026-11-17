-- KASIRKU V3 - SETUP LENGKAP untuk project Supabase BARU/KOSONG.
-- Dihasilkan otomatis oleh scripts/buat-setup-sql.sh. Jangan diedit; ubah file sumber lalu jalankan skrip itu.
-- Jangan dijalankan pada database yang sudah berisi data (bukan skrip upgrade).

-- =====================================================================
-- SUMBER: docs/schema_kasir_terpadu.sql
-- =====================================================================
-- =====================================================================
-- KasirKu - Unified Schema (Skema Terpadu)
-- Menggabungkan Base Schema, Patch 01, dan Patch 02 menjadi satu skema utuh.
-- Jalankan di: Supabase Dashboard > SQL Editor > New query
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. TABEL DASAR
-- ---------------------------------------------------------------------

create table public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  nama       text not null,
  role       text not null default 'kasir' check (role in ('admin', 'kasir')),
  created_at timestamptz not null default now()
);

create table public.store_settings (
  id         smallint primary key default 1 check (id = 1),
  nama_toko  text not null default 'Toko Berkah',
  alamat     text,
  telepon    text,
  updated_at timestamptz not null default now()
);
insert into public.store_settings (id) values (1) on conflict (id) do nothing;

create table public.categories (
  id         bigint generated always as identity primary key,
  nama       text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.products (
  id           bigint generated always as identity primary key,
  nama         text not null,
  barcode      text unique,
  sku          text unique,
  gambar_url   text,
  satuan       text not null default 'Pcs',
  category_id  bigint references public.categories(id) on delete set null,
  harga_beli   numeric(12,2) not null default 0 check (harga_beli >= 0),
  harga_jual   numeric(12,2) not null default 0 check (harga_jual >= 0),
  stok         integer not null default 0 check (stok >= 0),
  stok_minimum integer not null default 5 check (stok_minimum >= 0),
  aktif        boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index idx_products_nama on public.products (lower(nama));
create index idx_products_category on public.products (category_id);

create table public.shifts (
  id          bigint generated always as identity primary key,
  nama_shift  text not null,
  user_id     uuid not null references public.profiles(id),
  nama_kasir  text not null,
  kas_awal    numeric(12,2) not null default 0 check (kas_awal >= 0),
  kas_akhir   numeric(12,2) check (kas_akhir >= 0),
  catatan     text,
  waktu_buka  timestamptz not null default now(),
  waktu_tutup timestamptz
);

create unique index one_open_shift on public.shifts ((true)) where waktu_tutup is null;
create index idx_shifts_waktu_buka on public.shifts (waktu_buka desc);

create table public.stock_movements (
  id           bigint generated always as identity primary key,
  product_id   bigint not null references public.products(id),
  tipe         text not null check (tipe in ('masuk', 'keluar', 'penyesuaian')),
  jumlah       integer not null,
  stok_sebelum integer not null,
  stok_sesudah integer not null,
  catatan      text,
  user_id      uuid references public.profiles(id),
  perlu_dicek  boolean not null default false,
  created_at   timestamptz not null default now()
);

create index idx_stock_movements_product on public.stock_movements (product_id, created_at desc);
create index idx_stock_movements_dicek on public.stock_movements (created_at desc) where perlu_dicek;

create table public.transactions (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references public.profiles(id),
  shift_id     bigint references public.shifts(id),
  client_id    uuid unique,
  total        numeric(12,2) not null default 0 check (total >= 0),
  bayar        numeric(12,2) not null check (bayar >= 0),
  kembalian    numeric(12,2) not null default 0 check (kembalian >= 0),
  metode_bayar text not null default 'tunai' check (metode_bayar in ('tunai', 'qris', 'transfer')),
  synced_at    timestamptz,
  created_at   timestamptz not null default now()
);

create index idx_transactions_created on public.transactions (created_at desc);
create index idx_transactions_user on public.transactions (user_id);
create index idx_transactions_shift on public.transactions (shift_id);

create table public.transaction_items (
  id             bigint generated always as identity primary key,
  transaction_id bigint not null references public.transactions(id) on delete cascade,
  product_id     bigint not null references public.products(id),
  nama_produk    text not null,
  jumlah         integer not null check (jumlah > 0),
  harga_satuan   numeric(12,2) not null,
  harga_beli     numeric(12,2) not null default 0,
  subtotal       numeric(12,2) not null
);

create index idx_items_transaction on public.transaction_items (transaction_id);
create index idx_items_product on public.transaction_items (product_id);


-- ---------------------------------------------------------------------
-- 2. FUNGSI BANTU & TRIGGER
-- ---------------------------------------------------------------------

create or replace function public.is_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, nama, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'nama', split_part(new.email, '@', 1)),
    'kasir'
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger trg_products_updated
  before update on public.products
  for each row execute function public.set_updated_at();

create trigger trg_categories_updated
  before update on public.categories
  for each row execute function public.set_updated_at();


-- ---------------------------------------------------------------------
-- 3. ROW LEVEL SECURITY (RLS)
-- ---------------------------------------------------------------------

alter table public.profiles          enable row level security;
alter table public.store_settings    enable row level security;
alter table public.categories        enable row level security;
alter table public.products          enable row level security;
alter table public.shifts            enable row level security;
alter table public.stock_movements   enable row level security;
alter table public.transactions      enable row level security;
alter table public.transaction_items enable row level security;

create policy "profiles_select" on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin());
create policy "profiles_admin_update" on public.profiles for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "store_settings_select" on public.store_settings for select to authenticated using (true);
create policy "store_settings_admin_update" on public.store_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "categories_select" on public.categories for select to authenticated using (true);
create policy "categories_admin_write" on public.categories for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "products_select" on public.products for select to authenticated using (true);
create policy "products_admin_write" on public.products for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "shifts_select" on public.shifts for select to authenticated using (true);

create policy "stock_movements_admin_select" on public.stock_movements for select to authenticated using (public.is_admin());

create policy "transactions_select" on public.transactions for select to authenticated using (public.is_admin() or user_id = auth.uid());
create policy "transaction_items_select" on public.transaction_items for select to authenticated
using (exists (select 1 from public.transactions t where t.id = transaction_id and (public.is_admin() or t.user_id = auth.uid())));


-- ---------------------------------------------------------------------
-- 4. FUNGSI TRANSAKSI & SHIFT
-- ---------------------------------------------------------------------

create or replace function public.open_shift(p_kas_awal numeric default 0, p_nama_shift text default null)
returns bigint language plpgsql security definer
set search_path = public
as $$
declare
  v_user  uuid := auth.uid();
  v_nama  text;
  v_jam   integer;
  v_shift text;
  v_id    bigint;
begin
  if v_user is null then raise exception 'Belum login'; end if;
  select pr.nama into v_nama from public.profiles pr where pr.id = v_user;
  if v_nama is null then raise exception 'Profil user tidak ditemukan'; end if;
  if coalesce(p_kas_awal, 0) < 0 then raise exception 'Kas awal tidak valid'; end if;
  if exists (select 1 from public.shifts s where s.waktu_tutup is null) then
    raise exception 'Toko sudah dibuka. Tutup shift yang berjalan terlebih dahulu';
  end if;

  v_jam := extract(hour from (now() at time zone 'Asia/Jakarta'))::integer;
  v_shift := coalesce(nullif(trim(p_nama_shift), ''), case when v_jam < 11 then 'Pagi' when v_jam < 17 then 'Siang' else 'Malam' end);

  insert into public.shifts (nama_shift, user_id, nama_kasir, kas_awal)
  values (v_shift, v_user, v_nama, coalesce(p_kas_awal, 0)) returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.close_shift(p_kas_akhir numeric, p_catatan text default null)
returns table (id_shift bigint, modal_awal numeric, total_tunai numeric, kas_seharusnya numeric, kas_hitung numeric, selisih numeric)
language plpgsql security definer
set search_path = public
as $$
declare
  v_shift public.shifts%rowtype;
  v_tunai numeric(12,2);
begin
  select * into v_shift from public.shifts s where s.waktu_tutup is null for update;
  if not found then raise exception 'Tidak ada shift yang sedang buka'; end if;
  if v_shift.user_id <> auth.uid() and not public.is_admin() then raise exception 'Hanya kasir yang membuka shift atau admin yang boleh menutup'; end if;
  if p_kas_akhir is null or p_kas_akhir < 0 then raise exception 'Kas akhir tidak valid'; end if;

  select coalesce(sum(t.total), 0) into v_tunai from public.transactions t where t.shift_id = v_shift.id and t.metode_bayar = 'tunai';

  update public.shifts set kas_akhir = p_kas_akhir, catatan = p_catatan, waktu_tutup = now() where id = v_shift.id;

  return query select v_shift.id, v_shift.kas_awal, v_tunai, v_shift.kas_awal + v_tunai, p_kas_akhir, p_kas_akhir - (v_shift.kas_awal + v_tunai);
end;
$$;

create or replace function public.create_sale(p_items jsonb, p_bayar numeric default null, p_metode text default 'tunai')
returns bigint language plpgsql security definer
set search_path = public
as $$
declare
  v_user     uuid := auth.uid();
  v_shift_id bigint;
  v_trx_id   bigint;
  v_total    numeric(12,2) := 0;
  v_item     jsonb;
  v_prod     public.products%rowtype;
  v_qty      integer;
  v_subtotal numeric(12,2);
begin
  if v_user is null then raise exception 'Belum login'; end if;
  if not exists (select 1 from public.profiles pr where pr.id = v_user) then raise exception 'Profil user tidak ditemukan'; end if;
  if p_metode not in ('tunai', 'qris', 'transfer') then raise exception 'Metode pembayaran tidak valid'; end if;
  select s.id into v_shift_id from public.shifts s where s.waktu_tutup is null;
  if v_shift_id is null then raise exception 'Toko belum dibuka. Buka shift terlebih dahulu'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Keranjang kosong'; end if;

  insert into public.transactions (user_id, total, bayar, kembalian, metode_bayar, shift_id)
  values (v_user, 0, 0, 0, p_metode, v_shift_id) returning id into v_trx_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'jumlah')::integer;
    if v_qty is null or v_qty <= 0 then raise exception 'Jumlah barang harus lebih dari 0'; end if;
    select * into v_prod from public.products where id = (v_item ->> 'product_id')::bigint and aktif = true for update;
    if not found then raise exception 'Produk % tidak ditemukan atau nonaktif', v_item ->> 'product_id'; end if;
    if v_prod.stok < v_qty then raise exception 'Stok "%" tidak cukup (sisa %, diminta %)', v_prod.nama, v_prod.stok, v_qty; end if;

    v_subtotal := v_prod.harga_jual * v_qty;
    v_total := v_total + v_subtotal;

    insert into public.transaction_items (transaction_id, product_id, nama_produk, jumlah, harga_satuan, harga_beli, subtotal)
    values (v_trx_id, v_prod.id, v_prod.nama, v_qty, v_prod.harga_jual, v_prod.harga_beli, v_subtotal);
    update public.products set stok = stok - v_qty where id = v_prod.id;
    insert into public.stock_movements (product_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id)
    values (v_prod.id, 'keluar', v_qty, v_prod.stok, v_prod.stok - v_qty, 'Penjualan TRK-' || lpad(v_trx_id::text, 5, '0'), v_user);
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

create or replace function public.sync_sale(p_client_id uuid, p_items jsonb, p_metode text default 'tunai', p_bayar numeric default null, p_waktu timestamptz default null)
returns bigint language plpgsql security definer
set search_path = public
as $$
declare
  v_user      uuid := auth.uid();
  v_waktu     timestamptz;
  v_shift_id  bigint;
  v_trx_id    bigint;
  v_total     numeric(12,2) := 0;
  v_item      jsonb;
  v_prod      public.products%rowtype;
  v_qty       integer;
  v_harga     numeric(12,2);
  v_subtotal  numeric(12,2);
  v_stok_baru integer;
  v_kurang    integer;
  v_cek       boolean;
  v_catatan   text;
begin
  if v_user is null then raise exception 'Belum login'; end if;
  if p_client_id is null then raise exception 'client_id wajib diisi'; end if;
  if p_metode not in ('tunai', 'qris', 'transfer') then raise exception 'Metode pembayaran tidak valid'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Keranjang kosong'; end if;

  v_waktu := least(coalesce(p_waktu, now()), now());

  select s.id into v_shift_id from public.shifts s where s.waktu_buka <= v_waktu and (s.waktu_tutup is null or s.waktu_tutup >= v_waktu) order by s.waktu_buka desc limit 1;
  if v_shift_id is null then select s.id into v_shift_id from public.shifts s where s.waktu_tutup is null; end if;

  insert into public.transactions (user_id, total, bayar, kembalian, metode_bayar, shift_id, client_id, created_at, synced_at)
  values (v_user, 0, 0, 0, p_metode, v_shift_id, p_client_id, v_waktu, now()) on conflict (client_id) do nothing returning id into v_trx_id;
  
  if v_trx_id is null then
    select t.id into v_trx_id from public.transactions t where t.client_id = p_client_id;
    return v_trx_id;
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'jumlah')::integer;
    if v_qty is null or v_qty <= 0 then raise exception 'Jumlah barang harus lebih dari 0'; end if;
    select * into v_prod from public.products where id = (v_item ->> 'product_id')::bigint for update;
    if not found then raise exception 'Produk % tidak ditemukan', v_item ->> 'product_id'; end if;

    v_harga := coalesce((v_item ->> 'harga_satuan')::numeric, v_prod.harga_jual);
    if v_harga < 0 then raise exception 'Harga satuan tidak valid'; end if;

    v_subtotal := v_harga * v_qty;
    v_total := v_total + v_subtotal;

    insert into public.transaction_items (transaction_id, product_id, nama_produk, jumlah, harga_satuan, harga_beli, subtotal)
    values (v_trx_id, v_prod.id, v_prod.nama, v_qty, v_harga, v_prod.harga_beli, v_subtotal);

    if v_prod.stok >= v_qty then
      v_stok_baru := v_prod.stok - v_qty;
      v_cek := false;
      v_catatan := 'Penjualan TRK-' || lpad(v_trx_id::text, 5, '0');
    else
      v_kurang := v_qty - v_prod.stok;
      v_stok_baru := 0;
      v_cek := true;
      v_catatan := 'Penjualan offline TRK-' || lpad(v_trx_id::text, 5, '0') || ': stok sistem kurang ' || v_kurang || ' unit, mohon dicek';
    end if;

    update public.products set stok = v_stok_baru where id = v_prod.id;
    insert into public.stock_movements (product_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id, perlu_dicek)
    values (v_prod.id, 'keluar', v_qty, v_prod.stok, v_stok_baru, v_catatan, v_user, v_cek);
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

create or replace function public.restock_product(p_product_id bigint, p_jumlah integer, p_catatan text default null)
returns void language plpgsql security definer set search_path = public
as $$
declare v_prod public.products%rowtype;
begin
  if not public.is_admin() then raise exception 'Hanya admin yang boleh menambah stok'; end if;
  if p_jumlah is null or p_jumlah <= 0 then raise exception 'Jumlah harus lebih dari 0'; end if;
  select * into v_prod from public.products where id = p_product_id for update;
  if not found then raise exception 'Produk tidak ditemukan'; end if;
  update public.products set stok = stok + p_jumlah where id = p_product_id;
  insert into public.stock_movements (product_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id)
  values (p_product_id, 'masuk', p_jumlah, v_prod.stok, v_prod.stok + p_jumlah, coalesce(p_catatan, 'Barang masuk'), auth.uid());
end;
$$;

create or replace function public.adjust_stock(p_product_id bigint, p_stok_baru integer, p_catatan text default null)
returns void language plpgsql security definer set search_path = public
as $$
declare v_prod public.products%rowtype;
begin
  if not public.is_admin() then raise exception 'Hanya admin yang boleh menyesuaikan stok'; end if;
  if p_stok_baru is null or p_stok_baru < 0 then raise exception 'Stok baru tidak valid'; end if;
  select * into v_prod from public.products where id = p_product_id for update;
  if not found then raise exception 'Produk tidak ditemukan'; end if;
  update public.products set stok = p_stok_baru where id = p_product_id;
  insert into public.stock_movements (product_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id)
  values (p_product_id, 'penyesuaian', p_stok_baru - v_prod.stok, v_prod.stok, p_stok_baru, coalesce(p_catatan, 'Penyesuaian stok'), auth.uid());
end;
$$;

create or replace function public.tandai_sudah_dicek(p_movement_id bigint)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Hanya admin yang boleh menandai pengecekan'; end if;
  update public.stock_movements set perlu_dicek = false where id = p_movement_id;
end;
$$;


-- ---------------------------------------------------------------------
-- 5. FUNGSI LAPORAN & DASHBOARD
-- ---------------------------------------------------------------------

create or replace function public.dashboard_today()
returns table (penjualan_hari_ini numeric, penjualan_kemarin numeric, persen_vs_kemarin numeric, jumlah_transaksi bigint, produk_keluar bigint, jenis_item bigint, estimasi_laba numeric, margin_persen numeric)
language plpgsql stable security definer set search_path = public
as $$
declare v_today date := (now() at time zone 'Asia/Jakarta')::date;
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
    select coalesce(sum(i.jumlah), 0) as qty, count(distinct i.product_id) as jenis, coalesce(sum(i.subtotal - i.harga_beli * i.jumlah), 0) as laba
    from public.transaction_items i join tx on tx.trx_id = i.transaction_id where tx.tgl = v_today
  )
  select agg.hari_ini, agg.kemarin, case when agg.kemarin = 0 then null else round((agg.hari_ini - agg.kemarin) / agg.kemarin * 100, 1) end,
         agg.trx, it.qty::bigint, it.jenis, it.laba, case when agg.hari_ini = 0 then 0 else round(it.laba / agg.hari_ini * 100, 1) end
  from agg, it;
end;
$$;

create or replace function public.report_daily(p_dari date, p_sampai date)
returns table (tanggal date, jumlah_transaksi bigint, total_penjualan numeric)
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Hanya admin yang boleh melihat laporan'; end if;
  return query
  select d::date, coalesce(x.trx, 0), coalesce(x.omzet, 0)
  from generate_series(p_dari, p_sampai, interval '1 day') as d
  left join (
    select (t.created_at at time zone 'Asia/Jakarta')::date as tgl, count(*) as trx, sum(t.total) as omzet
    from public.transactions t group by 1
  ) x on x.tgl = d::date order by 1;
end;
$$;

create or replace function public.report_summary(p_dari date, p_sampai date)
returns table (jumlah_transaksi bigint, total_omzet numeric, laba_bersih numeric, produk_terjual bigint, rata_rata_transaksi numeric, margin_persen numeric)
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Hanya admin yang boleh melihat laporan'; end if;
  return query
  with a as (
    select count(distinct t.id) as trx, coalesce(sum(i.subtotal), 0) as omzet, coalesce(sum(i.subtotal - i.harga_beli * i.jumlah), 0) as laba, coalesce(sum(i.jumlah), 0) as qty
    from public.transactions t join public.transaction_items i on i.transaction_id = t.id
    where (t.created_at at time zone 'Asia/Jakarta')::date between p_dari and p_sampai
  )
  select a.trx, a.omzet, a.laba, a.qty::bigint, case when a.trx = 0 then 0 else round(a.omzet / a.trx, 0) end, case when a.omzet = 0 then 0 else round(a.laba / a.omzet * 100, 1) end
  from a;
end;
$$;

create or replace function public.report_top_products(p_dari date, p_sampai date, p_limit integer default 5)
returns table (product_id bigint, nama_produk text, nama_kategori text, total_terjual bigint, total_penjualan numeric)
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Hanya admin yang boleh melihat laporan'; end if;
  return query
  select i.product_id, max(i.nama_produk), coalesce(c.nama, 'Lain-lain'), sum(i.jumlah)::bigint, sum(i.subtotal)
  from public.transaction_items i
  join public.transactions t on t.id = i.transaction_id join public.products p on p.id = i.product_id left join public.categories c on c.id = p.category_id
  where (t.created_at at time zone 'Asia/Jakarta')::date between p_dari and p_sampai
  group by i.product_id, coalesce(c.nama, 'Lain-lain') order by sum(i.jumlah) desc limit p_limit;
end;
$$;

create or replace function public.report_top_categories(p_dari date, p_sampai date)
returns table (kategori text, total_omzet numeric, persen numeric)
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Hanya admin yang boleh melihat laporan'; end if;
  return query
  select coalesce(c.nama, 'Lain-lain'), sum(i.subtotal), round(sum(i.subtotal) * 100 / nullif(sum(sum(i.subtotal)) over (), 0), 1)
  from public.transaction_items i
  join public.transactions t on t.id = i.transaction_id join public.products p on p.id = i.product_id left join public.categories c on c.id = p.category_id
  where (t.created_at at time zone 'Asia/Jakarta')::date between p_dari and p_sampai
  group by coalesce(c.nama, 'Lain-lain') order by sum(i.subtotal) desc;
end;
$$;


-- ---------------------------------------------------------------------
-- 6. VIEWS
-- ---------------------------------------------------------------------

create or replace view public.v_products with (security_invoker = true) as
select p.id, p.nama, p.sku, p.barcode, p.category_id, c.nama as kategori, p.satuan, p.gambar_url, p.harga_beli, p.harga_jual, p.harga_jual - p.harga_beli as margin,
       case when p.harga_jual = 0 then 0 else round((p.harga_jual - p.harga_beli) / p.harga_jual * 100, 1) end as margin_persen, p.stok, p.stok_minimum,
       case when p.stok = 0 then 'habis' when p.stok <= p.stok_minimum then 'menipis' else 'aman' end as status_stok, p.aktif
from public.products p left join public.categories c on c.id = p.category_id;

create or replace view public.v_stock_summary with (security_invoker = true) as
select count(*) as total_item, count(*) filter (where stok > stok_minimum) as stok_aman, count(*) filter (where stok > 0 and stok <= stok_minimum) as hampir_habis, count(*) filter (where stok = 0) as stok_habis
from public.products where aktif = true;

create or replace view public.v_transactions with (security_invoker = true) as
select t.id, 'TRK-' || lpad(t.id::text, 5, '0') as kode, t.created_at, t.metode_bayar, t.total, t.bayar, t.kembalian, t.user_id, t.shift_id,
       (select coalesce(sum(i.jumlah), 0) from public.transaction_items i where i.transaction_id = t.id) as jumlah_barang
from public.transactions t;

create or replace view public.low_stock_products with (security_invoker = true) as
select id, nama, barcode, stok, stok_minimum, sku, satuan from public.products where aktif = true and stok <= stok_minimum order by stok asc;

create or replace view public.v_stock_alerts with (security_invoker = true) as
select m.id, m.product_id, p.nama as nama_produk, p.sku, m.jumlah, m.stok_sebelum, m.stok_sesudah, m.catatan, m.created_at, m.user_id
from public.stock_movements m join public.products p on p.id = m.product_id where m.perlu_dicek order by m.created_at desc;


-- ---------------------------------------------------------------------
-- 7. STORAGE BUCKET
-- ---------------------------------------------------------------------

insert into storage.buckets (id, name, public) values ('product-images', 'product-images', true) on conflict (id) do nothing;

create policy "product_images_public_read" on storage.objects for select using (bucket_id = 'product-images');
create policy "product_images_admin_insert" on storage.objects for insert to authenticated with check (bucket_id = 'product-images' and public.is_admin());
create policy "product_images_admin_update" on storage.objects for update to authenticated using (bucket_id = 'product-images' and public.is_admin());
create policy "product_images_admin_delete" on storage.objects for delete to authenticated using (bucket_id = 'product-images' and public.is_admin());


-- ---------------------------------------------------------------------
-- 8. REALTIME CONFIGURATION
-- ---------------------------------------------------------------------

do $$ begin alter publication supabase_realtime add table public.products; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.transactions; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.shifts; exception when duplicate_object then null; end $$;


-- ---------------------------------------------------------------------
-- 9. HAK AKSES FUNGSI UMUM & ADMIN
-- ---------------------------------------------------------------------

grant execute on function public.open_shift(numeric, text) to authenticated;
grant execute on function public.close_shift(numeric, text) to authenticated;
grant execute on function public.create_sale(jsonb, numeric, text) to authenticated;
grant execute on function public.sync_sale(uuid, jsonb, text, numeric, timestamptz) to authenticated;
grant execute on function public.tandai_sudah_dicek(bigint) to authenticated;
grant execute on function public.restock_product(bigint, integer, text) to authenticated;
grant execute on function public.adjust_stock(bigint, integer, text) to authenticated;
grant execute on function public.dashboard_today() to authenticated;
grant execute on function public.report_daily(date, date) to authenticated;
grant execute on function public.report_summary(date, date) to authenticated;
grant execute on function public.report_top_products(date, date, integer) to authenticated;
grant execute on function public.report_top_categories(date, date) to authenticated;


-- ---------------------------------------------------------------------
-- 10. CABUT AKSES PUBLIK (lapisan keamanan terakhir)
-- ---------------------------------------------------------------------
revoke execute on function public.open_shift(numeric, text) from public, anon;
revoke execute on function public.close_shift(numeric, text) from public, anon;
revoke execute on function public.create_sale(jsonb, numeric, text) from public, anon;
revoke execute on function public.sync_sale(uuid, jsonb, text, numeric, timestamptz) from public, anon;
revoke execute on function public.tandai_sudah_dicek(bigint) from public, anon;
revoke execute on function public.restock_product(bigint, integer, text) from public, anon;
revoke execute on function public.adjust_stock(bigint, integer, text) from public, anon;
revoke execute on function public.dashboard_today() from public, anon;
revoke execute on function public.report_daily(date, date) from public, anon;
revoke execute on function public.report_summary(date, date) from public, anon;
revoke execute on function public.report_top_products(date, date, integer) from public, anon;
revoke execute on function public.report_top_categories(date, date) from public, anon;

-- =====================================================================
-- SUMBER: docs/migrasi_v2.sql
-- =====================================================================
-- =====================================================================
-- KasirKu - Migrasi v2
-- QRIS & rekening transfer, ukuran kertas struk, kelola akun (aktif/role),
-- dan HPP (bahan + rakitan).
--
-- Jalankan SEKALI di: Supabase Dashboard > SQL Editor > New query > Run.
-- Aman dijalankan ulang (memakai IF NOT EXISTS / CREATE OR REPLACE).
-- Prasyarat: skema terpadu (schema_kasir_terpadu.sql) sudah pernah dijalankan.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. PENGATURAN TOKO: QRIS, rekening, ukuran kertas, footer struk
-- ---------------------------------------------------------------------
alter table public.store_settings add column if not exists qris_url     text;
alter table public.store_settings add column if not exists rekening     jsonb    not null default '[]'::jsonb;
alter table public.store_settings add column if not exists lebar_kertas smallint not null default 58;
alter table public.store_settings add column if not exists footer_struk text;

do $$ begin
  alter table public.store_settings add constraint store_settings_lebar_kertas_chk check (lebar_kertas in (58, 80));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.store_settings add constraint store_settings_rekening_chk check (jsonb_typeof(rekening) = 'array');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- 2. AKUN: status aktif + email di profil
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists aktif boolean not null default true;   -- akun lama otomatis aktif
alter table public.profiles add column if not exists email text;
update public.profiles p set email = u.email from auth.users u where u.id = p.id and p.email is null;

-- Akun BARU (daftar sendiri / dibuat lewat Dashboard) default TIDAK aktif sampai admin mengaktifkan.
alter table public.profiles alter column aktif set default false;

create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, nama, role, aktif, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'nama', split_part(new.email, '@', 1)),
    'kasir',
    false,
    new.email
  );
  return new;
end;
$$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and aktif
  );
$$;

-- Admin tidak boleh menonaktifkan / menurunkan admin terakhir.
create or replace function public.guard_profiles()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if old.role = 'admin' and old.aktif and (new.role <> 'admin' or not new.aktif) then
    if not exists (select 1 from public.profiles where id <> old.id and role = 'admin' and aktif) then
      raise exception 'Harus tersisa minimal 1 admin aktif';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_guard_profiles on public.profiles;
create trigger trg_guard_profiles before update on public.profiles
  for each row execute function public.guard_profiles();

-- Akun nonaktif tidak boleh membuat transaksi / membuka shift.
create or replace function public.require_active_user()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not exists (select 1 from public.profiles where id = auth.uid() and aktif) then
    raise exception 'Akun tidak aktif. Hubungi admin.';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_active_transactions on public.transactions;
create trigger trg_active_transactions before insert on public.transactions
  for each row execute function public.require_active_user();
drop trigger if exists trg_active_shifts on public.shifts;
create trigger trg_active_shifts before insert on public.shifts
  for each row execute function public.require_active_user();

-- ---------------------------------------------------------------------
-- 3. HPP: bahan + rakitan (resep)
-- ---------------------------------------------------------------------
create table if not exists public.hpp_bahan (
  id               bigint generated always as identity primary key,
  nama             text not null,
  satuan           text not null default 'Pcs',
  harga_per_satuan numeric(14,2) not null default 0 check (harga_per_satuan >= 0),
  catatan          text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create unique index if not exists uq_hpp_bahan_nama on public.hpp_bahan (lower(nama));

create table if not exists public.hpp_rakitan (
  id          bigint generated always as identity primary key,
  nama        text not null,
  product_id  bigint references public.products(id) on delete set null,
  hasil_porsi numeric(10,2) not null default 1 check (hasil_porsi > 0),
  biaya_lain  numeric(14,2) not null default 0 check (biaya_lain >= 0),
  catatan     text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index if not exists uq_hpp_rakitan_product on public.hpp_rakitan (product_id) where product_id is not null;

create table if not exists public.hpp_rakitan_item (
  id         bigint generated always as identity primary key,
  rakitan_id bigint not null references public.hpp_rakitan(id) on delete cascade,
  bahan_id   bigint not null references public.hpp_bahan(id) on delete restrict,
  jumlah     numeric(14,4) not null check (jumlah > 0),
  unique (rakitan_id, bahan_id)
);
create index if not exists idx_hpp_item_rakitan on public.hpp_rakitan_item (rakitan_id);

drop trigger if exists trg_hpp_bahan_updated on public.hpp_bahan;
create trigger trg_hpp_bahan_updated before update on public.hpp_bahan
  for each row execute function public.set_updated_at();
drop trigger if exists trg_hpp_rakitan_updated on public.hpp_rakitan;
create trigger trg_hpp_rakitan_updated before update on public.hpp_rakitan
  for each row execute function public.set_updated_at();

alter table public.hpp_bahan        enable row level security;
alter table public.hpp_rakitan      enable row level security;
alter table public.hpp_rakitan_item enable row level security;

drop policy if exists "hpp_bahan_admin" on public.hpp_bahan;
create policy "hpp_bahan_admin" on public.hpp_bahan for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "hpp_rakitan_admin" on public.hpp_rakitan;
create policy "hpp_rakitan_admin" on public.hpp_rakitan for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "hpp_rakitan_item_admin" on public.hpp_rakitan_item;
create policy "hpp_rakitan_item_admin" on public.hpp_rakitan_item for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- HPP per porsi = (total harga bahan + biaya lain) / hasil porsi
create or replace function public.hpp_hitung(p_rakitan_id bigint)
returns numeric
language sql stable
set search_path = public
as $$
  select round((coalesce(sum(i.jumlah * b.harga_per_satuan), 0) + r.biaya_lain) / r.hasil_porsi, 2)
  from public.hpp_rakitan r
  left join public.hpp_rakitan_item i on i.rakitan_id = r.id
  left join public.hpp_bahan b on b.id = i.bahan_id
  where r.id = p_rakitan_id
  group by r.id, r.biaya_lain, r.hasil_porsi;
$$;

-- Salin HPP hasil hitung ke harga modal produk yang terhubung.
create or replace function public.terapkan_hpp(p_rakitan_id bigint)
returns numeric
language plpgsql security definer
set search_path = public
as $$
declare
  v_pid bigint;
  v_hpp numeric;
begin
  if not public.is_admin() then raise exception 'Hanya admin yang boleh menerapkan HPP'; end if;
  select product_id into v_pid from public.hpp_rakitan where id = p_rakitan_id;
  if not found then raise exception 'Rakitan tidak ditemukan'; end if;
  if v_pid is null then raise exception 'Rakitan ini belum dihubungkan ke produk'; end if;
  v_hpp := public.hpp_hitung(p_rakitan_id);
  update public.products set harga_beli = v_hpp where id = v_pid;
  return v_hpp;
end;
$$;

grant execute on function public.hpp_hitung(bigint)   to authenticated;
grant execute on function public.terapkan_hpp(bigint) to authenticated;
revoke execute on function public.hpp_hitung(bigint)   from public, anon;
revoke execute on function public.terapkan_hpp(bigint) from public, anon;

-- =====================================================================
-- SUMBER: docs/migrasi_v3.sql
-- =====================================================================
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

-- =====================================================================
-- SUMBER: docs/migrasi_v3_tahap2.sql
-- =====================================================================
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

-- =====================================================================
-- SUMBER: docs/migrasi_v3_perbaikan.sql
-- =====================================================================
-- =====================================================================
-- KasirKu V3 - MIGRASI PERBAIKAN  (aman dijalankan ulang)
-- Jalankan SETELAH migrasi_v2.sql, migrasi_v3.sql, dan migrasi_v3_tahap2.sql.
--
-- WAJIB: backup database dulu, dan coba di project Supabase salinan.
-- Seluruh file = satu transaksi: kalau ada error, TIDAK ADA perubahan tersimpan.
--
-- Isi:
--   1. Stok pecahan (barang toko boleh 0,1 / 0,75 unit per porsi; stok 4 desimal)
--   2. Mode rakitan: tanpa stok produk jadi / dengan stok produk jadi
--   3. Izin Produksi (Petugas Stok tanpa izin HPP/modal) + aturan dependensi izin
--   4. Produksi: catat_produksi(), batalkan_produksi(), HPP rata-rata tertimbang
--   5. View aman: v_production_runs, v_produksi_resep, v_audit_log (modal disaring)
--   6. create_sale (rakitan dua mode, anti-ganda atomik) dan batalkan_transaksi
--      (menolak transaksi V2 lama yang stoknya tidak dapat ditautkan dengan pasti)
--   7. Laporan: hanya transaksi selesai, filter pegawai dibatasi, stok rakitan jadi
--   8. Hak eksekusi
-- =====================================================================

begin;

do $$ begin
  if to_regprocedure('public.batalkan_transaksi(bigint,text)') is null
     or to_regprocedure('public.has_perm(text)') is null then
    raise exception 'Jalankan migrasi_v2.sql, migrasi_v3.sql, lalu migrasi_v3_tahap2.sql terlebih dahulu';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 1. STOK PECAHAN
-- ---------------------------------------------------------------------
drop view if exists public.v_stock_summary;
drop view if exists public.low_stock_products;
drop view if exists public.v_stock_alerts;
drop view if exists public.v_products;
drop view if exists public.v_produksi_resep;   -- dibuat ulang di bawah (bergantung pada kolom stok)
drop view if exists public.v_production_runs;

alter table public.products alter column stok type numeric(14,4);
alter table public.stock_movements
  alter column jumlah type numeric(14,4),
  alter column stok_sebelum type numeric(14,4),
  alter column stok_sesudah type numeric(14,4);
alter table public.hpp_rakitan_item drop constraint if exists hpp_item_produk_bulat;   -- komponen barang toko boleh pecahan

-- fungsi stok lama bertipe integer diganti versi numeric
drop function if exists public.restock_product(bigint, integer, text);
drop function if exists public.adjust_stock(bigint, integer, text);

-- ---------------------------------------------------------------------
-- 2. MODE RAKITAN
-- ---------------------------------------------------------------------
alter table public.hpp_rakitan add column if not exists mode_stok text not null default 'tanpa_stok_jadi';
do $$ begin
  alter table public.hpp_rakitan add constraint hpp_rakitan_mode_chk check (mode_stok in ('tanpa_stok_jadi', 'dengan_stok_jadi'));
exception when duplicate_object then null; end $$;

-- true = stok produk ini dihitung (barang biasa, atau rakitan dengan stok produk jadi)
create or replace function public.tracks_stock(p_product_id bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select case when not p.is_rakitan then true
              else coalesce((select r.mode_stok = 'dengan_stok_jadi' from public.hpp_rakitan r where r.product_id = p.id), false) end
    from public.products p where p.id = p_product_id;
$$;

create or replace function public.guard_mode_rakitan()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_stok numeric;
begin
  if new.mode_stok is distinct from old.mode_stok and new.mode_stok = 'tanpa_stok_jadi' and old.product_id is not null then
    select stok into v_stok from public.products where id = old.product_id;
    if coalesce(v_stok, 0) <> 0 then
      raise exception 'Stok produk jadi masih % . Habiskan atau koreksi ke 0 dulu sebelum mengubah ke mode tanpa stok produk jadi', v_stok;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_guard_mode_rakitan on public.hpp_rakitan;
create trigger trg_guard_mode_rakitan before update on public.hpp_rakitan for each row execute function public.guard_mode_rakitan();

create or replace function public.atur_mode_rakitan(p_rakitan_id bigint, p_mode text)
returns void language plpgsql security definer set search_path = public as $$
declare v_r public.hpp_rakitan%rowtype;
begin
  if auth.uid() is null then raise exception 'Belum login'; end if;
  if not public.has_perm('hpp.edit') then raise exception 'Tidak punya izin mengubah mode rakitan'; end if;
  if p_mode is null or p_mode not in ('tanpa_stok_jadi', 'dengan_stok_jadi') then raise exception 'Mode tidak valid'; end if;
  select * into v_r from public.hpp_rakitan where id = p_rakitan_id for update;
  if not found then raise exception 'Rakitan tidak ditemukan'; end if;
  if v_r.product_id is null then raise exception 'Jadikan produk jualan dulu (hubungkan ke produk) sebelum memilih mode stok'; end if;
  perform 1 from public.products where id = v_r.product_id for update;
  update public.hpp_rakitan set mode_stok = p_mode where id = p_rakitan_id;
  perform public.audit('ubah_mode_rakitan', 'rakitan', p_rakitan_id::text, jsonb_build_object('nama', v_r.nama, 'mode', p_mode));
end;
$$;

-- ---------------------------------------------------------------------
-- 3. IZIN PRODUKSI + DEPENDENSI IZIN
-- ---------------------------------------------------------------------
create or replace function public.perm_catalog()
returns text[] language sql immutable as $$
  select array[
    'barang.lihat','barang.tambah','barang.edit','barang.hapus',
    'stok.lihat','stok.tambah','stok.koreksi',
    'hpp.lihat','hpp.tambah','hpp.edit','hpp.hapus',
    'produksi.lihat','produksi.catat','produksi.batal',
    'transaksi.lihat','transaksi.buat','transaksi.semua','transaksi.batal',
    'laporan.lihat','laporan.unduh',
    'toko.lihat','toko.edit',
    'akun.lihat','akun.tambah','akun.edit','akun.hapus',
    'harga.ubah_jual','modal.lihat','struk.cetak_ulang','audit.lihat'
  ]::text[];
$$;

-- izin X hanya masuk akal kalau izin Y juga ada
create or replace function public.perm_deps()
returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'barang.tambah', jsonb_build_array('barang.lihat'), 'barang.edit', jsonb_build_array('barang.lihat'), 'barang.hapus', jsonb_build_array('barang.lihat'),
    'stok.tambah', jsonb_build_array('stok.lihat'), 'stok.koreksi', jsonb_build_array('stok.lihat'),
    'hpp.tambah', jsonb_build_array('hpp.lihat'), 'hpp.edit', jsonb_build_array('hpp.lihat'), 'hpp.hapus', jsonb_build_array('hpp.lihat'),
    'produksi.catat', jsonb_build_array('produksi.lihat'), 'produksi.batal', jsonb_build_array('produksi.lihat'),
    'transaksi.semua', jsonb_build_array('transaksi.lihat'), 'transaksi.batal', jsonb_build_array('transaksi.lihat'),
    'struk.cetak_ulang', jsonb_build_array('transaksi.lihat'),
    'transaksi.buat', jsonb_build_array('transaksi.lihat'), 'hpp.lihat', jsonb_build_array('modal.lihat'), 'harga.ubah_jual', jsonb_build_array('barang.lihat'),
    'laporan.unduh', jsonb_build_array('laporan.lihat'),
    'toko.edit', jsonb_build_array('toko.lihat'),
    'akun.tambah', jsonb_build_array('akun.lihat'), 'akun.edit', jsonb_build_array('akun.lihat'), 'akun.hapus', jsonb_build_array('akun.lihat')
  );
$$;

create or replace function public.role_perms(p_role text)
returns text[] language sql immutable as $$
  select case p_role
    when 'kasir'  then array['barang.lihat','stok.lihat','transaksi.lihat','transaksi.buat','struk.cetak_ulang']
    when 'gudang' then array['barang.lihat','stok.lihat','stok.tambah','stok.koreksi','produksi.lihat','produksi.catat']
    when 'admin'  then public.perm_catalog()
    else array[]::text[]
  end;
$$;

-- Petugas Stok lama ikut mendapat izin Produksi (tanpa izin HPP/modal)
update public.profiles
   set perms = (select array_agg(distinct k order by k) from unnest(perms || array['produksi.lihat','produksi.catat']) k)
 where role = 'gudang' and not ('produksi.lihat' = any (perms));

create or replace function public.can_see_catalog()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p
                 where p.id = auth.uid() and p.aktif
                   and (p.role = 'admin' or exists (select 1 from unnest(p.perms) k
                        where k like 'barang.%' or k like 'stok.%' or k like 'hpp.%' or k like 'produksi.%' or k in ('transaksi.buat', 'harga.ubah_jual'))));
$$;

create or replace function public.set_user_access(
  p_user uuid, p_role text, p_perms text[], p_aktif boolean default null, p_nama text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_t public.profiles%rowtype; v_perms text[]; v_miss text;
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
  -- kombinasi izin harus lengkap: izin X yang butuh izin Y ditolak kalau Y tidak ikut
  select string_agg(format('"%s" butuh "%s"', k.key, d), '; ') into v_miss
    from unnest(v_perms) as k(key), lateral jsonb_array_elements_text(coalesce(public.perm_deps() -> k.key, '[]'::jsonb)) d
   where d <> all (v_perms);
  if v_miss is not null then raise exception 'Kombinasi izin tidak lengkap: %', v_miss; end if;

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
-- 4. TABEL PRODUKSI
-- ---------------------------------------------------------------------
create table if not exists public.production_runs (
  id                 bigint generated always as identity primary key,
  rakitan_id         bigint references public.hpp_rakitan(id) on delete set null,
  product_id         bigint not null references public.products(id),
  nama_produk        text not null,
  jumlah             numeric(14,4) not null check (jumlah > 0),
  hpp_satuan         numeric(14,2) not null default 0,       -- modal: hanya lewat v_production_runs
  total_modal        numeric(14,2) not null default 0,       -- modal
  stok_sebelum       numeric(14,4) not null,
  stok_sesudah       numeric(14,4) not null,
  harga_beli_sebelum numeric(12,2) not null,
  harga_beli_sesudah numeric(12,2) not null,
  masuk_movement_id  bigint,
  catatan            text,
  status             text not null default 'selesai' check (status in ('selesai', 'batal')),
  user_id            uuid references public.profiles(id),
  created_at         timestamptz not null default now(),
  batal_at           timestamptz,
  batal_oleh         uuid references public.profiles(id),
  batal_alasan       text
);
create index if not exists idx_prod_runs_created on public.production_runs (created_at desc);
alter table public.production_runs enable row level security;       -- tanpa policy: tidak bisa dibaca langsung
revoke all on public.production_runs from anon, authenticated;

alter table public.stock_movements  add column if not exists production_id bigint references public.production_runs(id);
alter table public.bahan_movements  add column if not exists production_id bigint references public.production_runs(id);
create index if not exists idx_stock_mov_prod on public.stock_movements (production_id);
create index if not exists idx_bahan_mov_prod on public.bahan_movements (production_id);

-- kolom tautan stok transaksi: transaksi V2 lama yang tidak bisa diverifikasi ditandai false
alter table public.transactions add column if not exists stok_tertaut boolean not null default true;
update public.transactions t set stok_tertaut = false
 where t.stok_tertaut and t.status = 'selesai' and (
   exists (select 1 from public.transaction_items i join public.products p on p.id = i.product_id
            where i.transaction_id = t.id and not p.is_rakitan
              and coalesce((select sum(m.jumlah) from public.stock_movements m where m.transaction_id = t.id and m.product_id = i.product_id and m.tipe = 'keluar'), 0)
                  <> (select sum(i2.jumlah) from public.transaction_items i2 where i2.transaction_id = t.id and i2.product_id = i.product_id))
   or exists (select 1 from public.transaction_items i join public.products p on p.id = i.product_id
               where i.transaction_id = t.id and p.is_rakitan
                 and not exists (select 1 from public.bahan_movements bm where bm.transaction_id = t.id and bm.tipe = 'keluar')
                 and not exists (select 1 from public.stock_movements sm where sm.transaction_id = t.id and sm.tipe = 'keluar'
                                 and (sm.catatan like 'Dipakai resep%' or sm.product_id = i.product_id)))   -- rakitan dengan stok jadi: stok tercatat di produknya sendiri
 );

-- ---------------------------------------------------------------------
-- 5. STOK BARANG: tambah & koreksi (pecahan)
-- ---------------------------------------------------------------------
create or replace function public.restock_product(p_product_id bigint, p_jumlah numeric, p_catatan text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_prod public.products%rowtype; v_j numeric(14,4) := round(p_jumlah, 4);
begin
  if not public.has_perm('stok.tambah') then raise exception 'Tidak punya izin menambah stok'; end if;
  if v_j is null or v_j <= 0 then raise exception 'Jumlah harus lebih dari 0 (minimal 0,0001)'; end if;
  select * into v_prod from public.products where id = p_product_id for update;
  if not found then raise exception 'Produk tidak ditemukan'; end if;
  if v_prod.is_rakitan then raise exception 'Produk rakitan tidak ditambah lewat sini. Catat produksi (mode dengan stok produk jadi) atau tambah stok bahan/komponennya'; end if;
  perform set_config('kasirku.bypass_guard', '1', true);
  update public.products set stok = stok + v_j where id = p_product_id;
  insert into public.stock_movements (product_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id)
  values (p_product_id, 'masuk', v_j, v_prod.stok, v_prod.stok + v_j, coalesce(p_catatan, 'Barang masuk'), auth.uid());
  perform public.audit('tambah_stok', 'produk', p_product_id::text, jsonb_build_object('nama', v_prod.nama, 'jumlah', v_j));
end;
$$;

create or replace function public.adjust_stock(p_product_id bigint, p_stok_baru numeric, p_catatan text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_prod public.products%rowtype; v_s numeric(14,4) := round(p_stok_baru, 4);
begin
  if not public.has_perm('stok.koreksi') then raise exception 'Tidak punya izin koreksi stok'; end if;
  if v_s is null or v_s < 0 then raise exception 'Stok baru tidak valid'; end if;
  select * into v_prod from public.products where id = p_product_id for update;
  if not found then raise exception 'Produk tidak ditemukan'; end if;
  if not public.tracks_stock(p_product_id) then raise exception 'Produk rakitan tanpa stok produk jadi tidak punya stok sendiri. Koreksi stok bahan/komponennya'; end if;
  perform set_config('kasirku.bypass_guard', '1', true);
  update public.products set stok = v_s where id = p_product_id;
  insert into public.stock_movements (product_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id)
  values (p_product_id, 'penyesuaian', v_s - v_prod.stok, v_prod.stok, v_s, coalesce(p_catatan, 'Penyesuaian stok'), auth.uid());
  perform public.audit('koreksi_stok', 'produk', p_product_id::text, jsonb_build_object('nama', v_prod.nama, 'dari', v_prod.stok, 'ke', v_s));
end;
$$;

-- ---------------------------------------------------------------------
-- 6. PRODUKSI
-- ---------------------------------------------------------------------
create or replace function public.catat_produksi(p_rakitan_id bigint, p_jumlah numeric, p_catatan text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid(); v_r public.hpp_rakitan%rowtype; v_p public.products%rowtype; v_c record;
  v_j numeric(14,4) := round(p_jumlah, 4); v_need numeric(14,4); v_sb numeric; v_nb text; v_sp numeric; v_np text;
  v_run bigint; v_hpp numeric(14,2); v_beli numeric(12,2); v_mov bigint;
begin
  if v_user is null then raise exception 'Belum login'; end if;
  if not public.has_perm('produksi.catat') then raise exception 'Tidak punya izin mencatat produksi'; end if;
  if v_j is null or v_j <= 0 then raise exception 'Jumlah produksi harus lebih dari 0'; end if;
  select * into v_r from public.hpp_rakitan where id = p_rakitan_id for update;
  if not found then raise exception 'Resep tidak ditemukan'; end if;
  if v_r.product_id is null then raise exception 'Resep "%" belum dijadikan produk jualan', v_r.nama; end if;
  if v_r.mode_stok <> 'dengan_stok_jadi' then raise exception 'Resep "%" memakai mode tanpa stok produk jadi; tidak perlu produksi', v_r.nama; end if;
  if not exists (select 1 from public.hpp_rakitan_item where rakitan_id = v_r.id) then raise exception 'Resep "%" belum punya komponen', v_r.nama; end if;
  select * into v_p from public.products where id = v_r.product_id for update;

  v_hpp := coalesce(public.hpp_hitung(v_r.id), 0);
  perform set_config('kasirku.bypass_guard', '1', true);
  insert into public.production_runs (rakitan_id, product_id, nama_produk, jumlah, hpp_satuan, total_modal, stok_sebelum, stok_sesudah,
                                      harga_beli_sebelum, harga_beli_sesudah, catatan, user_id)
  values (v_r.id, v_p.id, v_p.nama, v_j, v_hpp, round(v_hpp * v_j, 2), v_p.stok, v_p.stok + v_j, v_p.harga_beli, v_p.harga_beli, nullif(trim(coalesce(p_catatan, '')), ''), v_user)
  returning id into v_run;

  for v_c in select i.bahan_id, i.product_id, i.jumlah from public.hpp_rakitan_item i where i.rakitan_id = v_r.id order by i.id loop
    v_need := round(v_c.jumlah * v_j / v_r.hasil_porsi, 4);
    if v_need <= 0 then
      raise exception 'Kebutuhan komponen resep "%" terlalu kecil (di bawah presisi 4 desimal). Perbesar jumlah produksi', v_r.nama;
    end if;
    if v_c.bahan_id is not null then
      select b.stok, b.nama into v_sb, v_nb from public.hpp_bahan b where b.id = v_c.bahan_id for update;
      if v_sb < v_need then raise exception 'Stok bahan "%" tidak cukup (sisa %, perlu %)', v_nb, v_sb, v_need; end if;
      update public.hpp_bahan set stok = stok - v_need where id = v_c.bahan_id;
      insert into public.bahan_movements (bahan_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id, production_id)
      values (v_c.bahan_id, 'keluar', v_need, v_sb, v_sb - v_need, 'Produksi #' || v_run || ' ' || v_p.nama, v_user, v_run);
    else
      select p.stok, p.nama into v_sp, v_np from public.products p where p.id = v_c.product_id for update;
      if v_sp < v_need then raise exception 'Stok "%" tidak cukup untuk produksi (sisa %, perlu %)', v_np, v_sp, v_need; end if;
      update public.products set stok = stok - v_need where id = v_c.product_id;
      insert into public.stock_movements (product_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id, production_id)
      values (v_c.product_id, 'keluar', v_need, v_sp, v_sp - v_need, 'Dipakai produksi #' || v_run || ' ' || v_p.nama, v_user, v_run);
    end if;
  end loop;

  -- modal rata-rata tertimbang: stok lama dihargai modal lamanya, batch baru dihargai HPP resep saat ini
  v_beli := round((v_p.stok * v_p.harga_beli + v_j * v_hpp) / (v_p.stok + v_j), 2);
  update public.products set stok = stok + v_j, harga_beli = v_beli where id = v_p.id;
  insert into public.stock_movements (product_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id, production_id)
  values (v_p.id, 'masuk', v_j, v_p.stok, v_p.stok + v_j, 'Hasil produksi #' || v_run, v_user, v_run) returning id into v_mov;
  update public.production_runs set harga_beli_sesudah = v_beli, masuk_movement_id = v_mov where id = v_run;

  perform public.audit('catat_produksi', 'produksi', v_run::text, jsonb_build_object('nama', v_p.nama, 'jumlah', v_j));
  return v_run;
end;
$$;

create or replace function public.batalkan_produksi(p_id bigint, p_alasan text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid(); v_run public.production_runs%rowtype; v_p public.products%rowtype; v_m record; v_s numeric; v_beli numeric(12,2);
begin
  if v_user is null then raise exception 'Belum login'; end if;
  if not public.has_perm('produksi.batal') then raise exception 'Tidak punya izin membatalkan produksi'; end if;
  if p_alasan is null or length(trim(p_alasan)) < 3 then raise exception 'Alasan pembatalan wajib diisi'; end if;
  select * into v_run from public.production_runs where id = p_id for update;
  if not found then raise exception 'Batch produksi tidak ditemukan'; end if;
  if v_run.status = 'batal' then raise exception 'Batch ini sudah dibatalkan'; end if;
  select * into v_p from public.products where id = v_run.product_id for update;

  if exists (select 1 from public.stock_movements m where m.product_id = v_run.product_id and m.id > v_run.masuk_movement_id) then
    raise exception 'Produk ini sudah punya pergerakan stok setelah batch (penjualan, koreksi, atau produksi berikutnya). Pembatalan otomatis ditolak; lakukan koreksi manual';
  end if;
  if v_p.stok < v_run.jumlah then raise exception 'Stok produk jadi kurang dari jumlah batch; lakukan koreksi manual'; end if;
  perform set_config('kasirku.bypass_guard', '1', true);

  -- kembalikan bahan dan barang komponen persis seperti yang dipakai
  for v_m in select bahan_id, jumlah from public.bahan_movements where production_id = p_id and tipe = 'keluar' order by id loop
    select stok into v_s from public.hpp_bahan where id = v_m.bahan_id for update;
    update public.hpp_bahan set stok = stok + v_m.jumlah where id = v_m.bahan_id;
    insert into public.bahan_movements (bahan_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id, production_id)
    values (v_m.bahan_id, 'masuk', v_m.jumlah, v_s, v_s + v_m.jumlah, 'Pembatalan produksi #' || p_id, v_user, p_id);
  end loop;
  for v_m in select product_id, jumlah from public.stock_movements where production_id = p_id and tipe = 'keluar' and product_id <> v_run.product_id order by id loop
    select stok into v_s from public.products where id = v_m.product_id for update;
    update public.products set stok = stok + v_m.jumlah where id = v_m.product_id;
    insert into public.stock_movements (product_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id, production_id)
    values (v_m.product_id, 'masuk', v_m.jumlah, v_s, v_s + v_m.jumlah, 'Pembatalan produksi #' || p_id, v_user, p_id);
  end loop;

  -- keluarkan hasil batch dan pulihkan modal rata-rata
  if v_p.stok - v_run.jumlah = 0 then v_beli := v_run.harga_beli_sebelum;
  elsif v_p.harga_beli = v_run.harga_beli_sesudah then v_beli := v_run.harga_beli_sebelum;
  else v_beli := greatest(0, round((v_p.stok * v_p.harga_beli - v_run.jumlah * v_run.hpp_satuan) / (v_p.stok - v_run.jumlah), 2));
  end if;
  update public.products set stok = stok - v_run.jumlah, harga_beli = v_beli where id = v_p.id;
  insert into public.stock_movements (product_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id, production_id)
  values (v_p.id, 'keluar', v_run.jumlah, v_p.stok, v_p.stok - v_run.jumlah, 'Pembatalan produksi #' || p_id, v_user, p_id);

  update public.production_runs set status = 'batal', batal_at = now(), batal_oleh = v_user, batal_alasan = trim(p_alasan) where id = p_id;
  perform public.audit('batalkan_produksi', 'produksi', p_id::text, jsonb_build_object('nama', v_run.nama_produk, 'jumlah', v_run.jumlah, 'alasan', trim(p_alasan)));
end;
$$;

-- ---------------------------------------------------------------------
-- 7. VIEW AMAN
-- ---------------------------------------------------------------------
create view public.v_products as     -- dijalankan sebagai pemilik: kolom modal disaring oleh has_perm
select p.id, p.nama, p.sku, p.barcode, p.category_id, c.nama as kategori, p.satuan, p.gambar_url,
       case when public.has_perm('modal.lihat') then p.harga_beli end as harga_beli,
       p.harga_jual,
       case when public.has_perm('modal.lihat') then p.harga_jual - p.harga_beli end as margin,
       case when public.has_perm('modal.lihat') then (case when p.harga_jual = 0 then 0 else round((p.harga_jual - p.harga_beli) / p.harga_jual * 100, 1) end) end as margin_persen,
       p.stok, p.stok_minimum,
       case when not public.tracks_stock(p.id) then 'rakitan' when p.stok = 0 then 'habis' when p.stok <= p.stok_minimum then 'menipis' else 'aman' end as status_stok,
       p.aktif, p.is_rakitan,
       (select r.mode_stok from public.hpp_rakitan r where r.product_id = p.id) as mode_stok
from public.products p left join public.categories c on c.id = p.category_id
where public.can_see_catalog();
revoke all on public.v_products from anon;
grant select on public.v_products to authenticated;

create view public.v_stock_summary with (security_invoker = true) as
select count(*) as total_item,
       count(*) filter (where stok > stok_minimum) as stok_aman,
       count(*) filter (where stok > 0 and stok <= stok_minimum) as hampir_habis,
       count(*) filter (where stok = 0) as stok_habis
  from public.products where aktif = true and public.tracks_stock(id);

create view public.low_stock_products with (security_invoker = true) as
select id, nama, barcode, stok, stok_minimum, sku, satuan
  from public.products where aktif = true and public.tracks_stock(id) and stok <= stok_minimum order by stok;

create view public.v_stock_alerts with (security_invoker = true) as
select m.id, m.product_id, p.nama as nama_produk, p.sku, m.jumlah, m.stok_sebelum, m.stok_sesudah, m.catatan, m.created_at, m.user_id
  from public.stock_movements m join public.products p on p.id = m.product_id
 where m.perlu_dicek order by m.created_at desc;
grant select on public.v_stock_summary, public.low_stock_products, public.v_stock_alerts to authenticated;

-- riwayat produksi: nama/jumlah/status untuk pemegang izin produksi; modal hanya untuk modal.lihat
create or replace view public.v_production_runs as
select r.id, r.created_at, r.rakitan_id, r.product_id, r.nama_produk, r.jumlah, r.status,
       case when public.has_perm('modal.lihat') then r.hpp_satuan end as hpp_satuan,
       case when public.has_perm('modal.lihat') then r.total_modal end as total_modal,
       r.catatan, r.batal_at, r.batal_alasan, pr.nama as user_nama
  from public.production_runs r left join public.profiles pr on pr.id = r.user_id
 where public.has_perm('produksi.lihat');
revoke all on public.v_production_runs from anon;
grant select on public.v_production_runs to authenticated;

-- daftar resep yang bisa diproduksi: tanpa harga/modal sama sekali
create or replace view public.v_produksi_resep as
select r.id as rakitan_id, r.nama, r.product_id, r.hasil_porsi, p.stok as stok_jadi, p.satuan,
       (select jsonb_agg(jsonb_build_object('nama', coalesce(b.nama, q.nama), 'satuan', coalesce(b.satuan, q.satuan),
                                            'jumlah', i.jumlah, 'stok', coalesce(b.stok, q.stok)) order by i.id)
          from public.hpp_rakitan_item i
          left join public.hpp_bahan b on b.id = i.bahan_id
          left join public.products q on q.id = i.product_id
         where i.rakitan_id = r.id) as komponen
  from public.hpp_rakitan r join public.products p on p.id = r.product_id
 where r.mode_stok = 'dengan_stok_jadi' and p.aktif and public.has_perm('produksi.lihat');
revoke all on public.v_produksi_resep from anon;
grant select on public.v_produksi_resep to authenticated;

-- audit: tabel ditutup dari akses langsung; angka modal hanya untuk modal.lihat
revoke all on public.audit_log from anon, authenticated;
create or replace view public.v_audit_log as
select a.id, a.created_at, a.user_id, a.user_nama, a.aksi, a.entitas, a.entitas_id,
       case when public.has_perm('modal.lihat') or a.aksi not in ('ubah_modal', 'ubah_hpp_bahan', 'catat_produksi', 'batalkan_produksi')
            then a.detail
            else a.detail - array['dari', 'ke', 'hpp', 'hpp_satuan', 'total_modal', 'modal'] end as detail
  from public.audit_log a
 where public.has_perm('audit.lihat');
revoke all on public.v_audit_log from anon;
grant select on public.v_audit_log to authenticated;

-- ---------------------------------------------------------------------
-- 8. PENJUALAN, PEMBATALAN, LAPORAN
-- ---------------------------------------------------------------------
create or replace function public.create_sale(
  p_items jsonb, p_bayar numeric default null, p_metode text default 'tunai', p_client_id uuid default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid(); v_shift_id bigint; v_trx_id bigint; v_kode text; v_total numeric(12,2) := 0;
  v_item jsonb; v_prod public.products%rowtype; v_rak public.hpp_rakitan%rowtype; v_comp record;
  v_qty integer; v_subtotal numeric(12,2); v_modal numeric(12,2); v_need numeric;
  v_stok_b numeric; v_nama_b text; v_stok_p numeric; v_nama_p text; v_tanpa boolean;
begin
  if v_user is null then raise exception 'Belum login'; end if;
  if not public.has_perm('transaksi.buat') then raise exception 'Tidak punya izin membuat transaksi'; end if;
  if p_metode not in ('tunai', 'qris', 'transfer') then raise exception 'Metode pembayaran tidak valid'; end if;
  if p_client_id is not null then
    select t.id into v_trx_id from public.transactions t where t.client_id = p_client_id and t.user_id = v_user;
    if found then return v_trx_id; end if;
  end if;
  select s.id into v_shift_id from public.shifts s where s.waktu_tutup is null order by s.id desc limit 1 for update;   -- serialkan dengan tutup shift
  if v_shift_id is null then raise exception 'Toko belum dibuka. Buka shift terlebih dahulu'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Keranjang kosong'; end if;

  perform set_config('kasirku.bypass_guard', '1', true);
  begin   -- kunci anti-ganda atomik: dua permintaan bersamaan dengan client_id sama tidak membuat dua transaksi
    insert into public.transactions (user_id, total, bayar, kembalian, metode_bayar, shift_id, client_id)
    values (v_user, 0, 0, 0, p_metode, v_shift_id, p_client_id) returning id into v_trx_id;
  exception when unique_violation then
    if p_client_id is null then raise; end if;
    select t.id into v_trx_id from public.transactions t where t.client_id = p_client_id and t.user_id = v_user;
    if v_trx_id is null then raise exception 'client_id sudah digunakan oleh transaksi pengguna lain'; end if;   -- tidak membocorkan ID milik orang lain
    return v_trx_id;
  end;
  v_kode := 'TRK-' || lpad(v_trx_id::text, 5, '0');

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'jumlah')::integer;
    if v_qty is null or v_qty <= 0 then raise exception 'Jumlah barang harus lebih dari 0'; end if;
    select * into v_prod from public.products where id = (v_item ->> 'product_id')::bigint and aktif = true for update;
    if not found then raise exception 'Produk % tidak ditemukan atau nonaktif', v_item ->> 'product_id'; end if;
    v_subtotal := v_prod.harga_jual * v_qty;
    v_total := v_total + v_subtotal;

    v_tanpa := false;   -- true = rakitan tanpa stok produk jadi: bahan/komponen dikurangi saat dijual
    if v_prod.is_rakitan then
      select * into v_rak from public.hpp_rakitan where product_id = v_prod.id;
      if not found then raise exception 'Resep "%" belum lengkap', v_prod.nama; end if;
      v_tanpa := v_rak.mode_stok = 'tanpa_stok_jadi';
    end if;
    if v_tanpa then
      if not exists (select 1 from public.hpp_rakitan_item where rakitan_id = v_rak.id) then raise exception 'Resep "%" belum lengkap', v_prod.nama; end if;
      v_modal := coalesce(public.hpp_hitung(v_rak.id), 0);
      for v_comp in select i.bahan_id, i.product_id, i.jumlah from public.hpp_rakitan_item i where i.rakitan_id = v_rak.id order by i.id loop
        v_need := round(v_comp.jumlah * v_qty / v_rak.hasil_porsi, 4);
        if v_need <= 0 then raise exception 'Kebutuhan komponen resep "%" terlalu kecil (di bawah presisi 4 desimal). Ubah takaran resep', v_prod.nama; end if;
        if v_comp.bahan_id is not null then
          select b.stok, b.nama into v_stok_b, v_nama_b from public.hpp_bahan b where b.id = v_comp.bahan_id for update;
          if v_stok_b < v_need then raise exception 'Stok bahan "%" tidak cukup (sisa %, perlu %)', v_nama_b, v_stok_b, v_need; end if;
          update public.hpp_bahan set stok = stok - v_need where id = v_comp.bahan_id;
          insert into public.bahan_movements (bahan_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id, transaction_id)
          values (v_comp.bahan_id, 'keluar', v_need, v_stok_b, v_stok_b - v_need, 'Resep ' || v_prod.nama || ' · ' || v_kode, v_user, v_trx_id);
        else
          select p.stok, p.nama into v_stok_p, v_nama_p from public.products p where p.id = v_comp.product_id for update;
          if v_stok_p < v_need then raise exception 'Stok "%" tidak cukup untuk resep "%" (sisa %, perlu %)', v_nama_p, v_prod.nama, v_stok_p, v_need; end if;
          update public.products set stok = stok - v_need where id = v_comp.product_id;
          insert into public.stock_movements (product_id, tipe, jumlah, stok_sebelum, stok_sesudah, catatan, user_id, transaction_id)
          values (v_comp.product_id, 'keluar', v_need, v_stok_p, v_stok_p - v_need, 'Dipakai resep ' || v_prod.nama || ' · ' || v_kode, v_user, v_trx_id);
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

create or replace function public.batalkan_transaksi(p_id bigint, p_alasan text)
returns void language plpgsql security definer set search_path = public as $$
declare v_t public.transactions%rowtype; v_m record; v_sf numeric; v_sb numeric; v_kode text; v_n integer := 0;
begin
  if auth.uid() is null then raise exception 'Belum login'; end if;
  if not public.has_perm('transaksi.batal') then raise exception 'Tidak punya izin membatalkan transaksi'; end if;
  if p_alasan is null or length(trim(p_alasan)) < 3 then raise exception 'Alasan pembatalan wajib diisi'; end if;
  select * into v_t from public.transactions where id = p_id for update;
  if not found then raise exception 'Transaksi tidak ditemukan'; end if;
  if v_t.status = 'batal' then raise exception 'Transaksi sudah dibatalkan'; end if;
  if not v_t.stok_tertaut then
    raise exception 'Pergerakan stok transaksi ini (dari versi lama) tidak dapat ditautkan dengan pasti, jadi pembatalan otomatis ditolak. Sesuaikan stok secara manual';
  end if;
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

create or replace function public.report_rows(
  p_jenis text, p_dari date, p_sampai date,
  p_category_id bigint default null, p_product_id bigint default null, p_user_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_m boolean := public.has_perm('modal.lihat'); v_res jsonb;
begin
  if not public.has_perm('laporan.lihat') then raise exception 'Tidak punya izin melihat laporan'; end if;
  if p_jenis not in ('transaksi', 'produk', 'stok', 'bahan') then raise exception 'Jenis laporan tidak dikenal'; end if;
  if not public.has_perm('transaksi.semua') then p_user_id := auth.uid(); end if;   -- tanpa izin: hanya data milik sendiri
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
       where t.status = 'selesai' and (t.created_at at time zone 'Asia/Jakarta')::date between p_dari and p_sampai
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
       where p.aktif and public.tracks_stock(p.id) and (p_product_id is null or p.id = p_product_id) and (p_category_id is null or p.category_id = p_category_id)
    ) r;
  else
    if not public.has_perm('hpp.lihat') then raise exception 'Tidak punya izin melihat bahan'; end if;
    select coalesce(jsonb_agg(to_jsonb(r) order by r.bahan), '[]'::jsonb) into v_res from (
      select b.nama as bahan, b.satuan, b.stok, b.stok_minimum as minimum,
             case when b.stok <= 0 then 'Habis' when b.stok_minimum > 0 and b.stok <= b.stok_minimum then 'Menipis' else 'Aman' end as status,
             case when v_m then b.harga_per_satuan end as harga_satuan, case when v_m then b.harga_per_satuan * b.stok end as nilai_stok
        from public.hpp_bahan b
    ) r;
  end if;
  return v_res;
end;
$$;

-- laporan ringkas: dibatasi per pegawai kecuali punya transaksi.semua; periode divalidasi (maks 366 hari)
create or replace function public.report_summary(p_dari date, p_sampai date)
returns table (jumlah_transaksi bigint, total_omzet numeric, laba_bersih numeric,
               produk_terjual bigint, rata_rata_transaksi numeric, margin_persen numeric)
language plpgsql stable security definer
set search_path = pg_catalog, public, auth, pg_temp as $$
declare v_m boolean := public.has_perm('modal.lihat');
begin
  if auth.uid() is null then raise exception 'Belum login'; end if;
  if not public.has_perm('laporan.lihat') then raise exception 'Tidak punya izin melihat laporan'; end if;
  if p_dari is null or p_sampai is null or p_dari > p_sampai or p_sampai - p_dari > 366 then
    raise exception 'Periode laporan tidak valid (maksimal 366 hari)';
  end if;
  return query
  with a as (
    select count(distinct t.id) as trx,
           coalesce(sum(i.subtotal), 0) as omzet,
           coalesce(sum(i.subtotal - i.harga_beli * i.jumlah), 0) as laba,
           coalesce(sum(i.jumlah), 0) as qty
    from public.transactions t
    join public.transaction_items i on i.transaction_id = t.id
    where t.status = 'selesai'
      and (t.created_at at time zone 'Asia/Jakarta')::date between p_dari and p_sampai
      and (public.has_perm('transaksi.semua') or t.user_id = auth.uid())
  )
  select a.trx, a.omzet, case when v_m then a.laba end, a.qty::bigint,
         case when a.trx = 0 then 0 else round(a.omzet / a.trx, 0) end,
         case when v_m then (case when a.omzet = 0 then 0 else round(a.laba / a.omzet * 100, 1) end) end
  from a;
end;
$$;

create or replace function public.report_daily(p_dari date, p_sampai date)
returns table (tanggal date, jumlah_transaksi bigint, total_penjualan numeric)
language plpgsql stable security definer
set search_path = pg_catalog, public, auth, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Belum login'; end if;
  if not public.has_perm('laporan.lihat') then raise exception 'Tidak punya izin melihat laporan'; end if;
  if p_dari is null or p_sampai is null or p_dari > p_sampai or p_sampai - p_dari > 366 then
    raise exception 'Periode laporan tidak valid (maksimal 366 hari)';
  end if;
  return query
  select d::date, coalesce(x.trx, 0), coalesce(x.omzet, 0)
  from generate_series(p_dari, p_sampai, interval '1 day') as d
  left join (
    select (t.created_at at time zone 'Asia/Jakarta')::date as tgl,
           count(*) as trx, sum(t.total) as omzet
    from public.transactions t
    where t.status = 'selesai'
      and (public.has_perm('transaksi.semua') or t.user_id = auth.uid())
    group by 1
  ) x on x.tgl = d::date
  order by 1;
end;
$$;

create or replace function public.report_top_products(p_dari date, p_sampai date, p_limit integer default 5)
returns table (product_id bigint, nama_produk text, nama_kategori text,
               total_terjual bigint, total_penjualan numeric)
language plpgsql stable security definer
set search_path = pg_catalog, public, auth, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Belum login'; end if;
  if not public.has_perm('laporan.lihat') then raise exception 'Tidak punya izin melihat laporan'; end if;
  if p_dari is null or p_sampai is null or p_dari > p_sampai or p_sampai - p_dari > 366 then
    raise exception 'Periode laporan tidak valid (maksimal 366 hari)';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 then raise exception 'Batas hasil tidak valid'; end if;
  return query
  select i.product_id, max(i.nama_produk), coalesce(c.nama, 'Lain-lain'),
         sum(i.jumlah)::bigint, sum(i.subtotal)
  from public.transaction_items i
  join public.transactions t on t.id = i.transaction_id
  join public.products p on p.id = i.product_id
  left join public.categories c on c.id = p.category_id
  where t.status = 'selesai'
    and (t.created_at at time zone 'Asia/Jakarta')::date between p_dari and p_sampai
    and (public.has_perm('transaksi.semua') or t.user_id = auth.uid())
  group by i.product_id, coalesce(c.nama, 'Lain-lain')
  order by sum(i.jumlah) desc
  limit p_limit;
end;
$$;

create or replace function public.report_top_categories(p_dari date, p_sampai date)
returns table (kategori text, total_omzet numeric, persen numeric)
language plpgsql stable security definer
set search_path = pg_catalog, public, auth, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Belum login'; end if;
  if not public.has_perm('laporan.lihat') then raise exception 'Tidak punya izin melihat laporan'; end if;
  if p_dari is null or p_sampai is null or p_dari > p_sampai or p_sampai - p_dari > 366 then
    raise exception 'Periode laporan tidak valid (maksimal 366 hari)';
  end if;
  return query
  select coalesce(c.nama, 'Lain-lain'), sum(i.subtotal),
         round(sum(i.subtotal) * 100 / nullif(sum(sum(i.subtotal)) over (), 0), 1)
  from public.transaction_items i
  join public.transactions t on t.id = i.transaction_id
  join public.products p on p.id = i.product_id
  left join public.categories c on c.id = p.category_id
  where t.status = 'selesai'
    and (t.created_at at time zone 'Asia/Jakarta')::date between p_dari and p_sampai
    and (public.has_perm('transaksi.semua') or t.user_id = auth.uid())
  group by coalesce(c.nama, 'Lain-lain')
  order by sum(i.subtotal) desc;
end;
$$;

-- ---------------------------------------------------------------------
-- 10. PENGUATAN KEAMANAN
-- ---------------------------------------------------------------------
-- akun nonaktif kehilangan akses SAAT ITU JUGA (diperiksa di setiap permintaan, bukan hanya saat login)
create or replace function public.is_active_user()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and aktif);
$$;
grant execute on function public.is_active_user() to authenticated;
revoke execute on function public.is_active_user() from public, anon;

drop policy if exists store_settings_select on public.store_settings;
create policy store_settings_select on public.store_settings for select to authenticated using (public.is_active_user());
drop policy if exists categories_select on public.categories;
create policy categories_select on public.categories for select to authenticated using (public.is_active_user());
drop policy if exists shifts_select on public.shifts;   -- kasir: shift miliknya + shift yang sedang berjalan (perlu untuk bekerja); semua shift hanya untuk transaksi.semua/laporan.lihat
create policy shifts_select on public.shifts for select to authenticated
  using (public.is_active_user() and (
    public.has_perm('transaksi.semua') or public.has_perm('laporan.lihat')
    or ((public.has_perm('transaksi.buat') or public.has_perm('transaksi.lihat')) and (user_id = auth.uid() or waktu_tutup is null))));

create or replace function public.guard_products()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if current_setting('kasirku.bypass_guard', true) = '1' or auth.uid() is null then return new; end if;
  if tg_op = 'UPDATE' and new.stok is distinct from old.stok then   -- berlaku juga untuk admin: stok wajib lewat fungsi yang mencatat pergerakan
    raise exception 'Stok hanya bisa diubah lewat Tambah Stok / Sesuaikan Stok / Produksi / transaksi';
  end if;
  if public.is_admin() then return new; end if;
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

create or replace function public.dashboard_today()
returns table (penjualan_hari_ini numeric, penjualan_kemarin numeric, persen_vs_kemarin numeric,
               jumlah_transaksi bigint, produk_keluar bigint, jenis_item bigint,
               estimasi_laba numeric, margin_persen numeric, modal_terjual numeric)
language plpgsql stable security definer set search_path = public as $$
declare v_today date := (now() at time zone 'Asia/Jakarta')::date; v_m boolean := public.has_perm('modal.lihat');
  v_all boolean := public.has_perm('transaksi.semua');
  v_can boolean := public.has_perm('transaksi.lihat') or public.has_perm('transaksi.buat') or public.has_perm('laporan.lihat');
begin
  if auth.uid() is null then raise exception 'Belum login'; end if;
  if not (v_all or v_can) then   -- tanpa izin penjualan (mis. Petugas Stok, akun nonaktif): tidak ada angka omzet sama sekali
    return query select 0::numeric, 0::numeric, null::numeric, 0::bigint, 0::bigint, 0::bigint, null::numeric, null::numeric, null::numeric;
    return;
  end if;
  return query
  with tx as (
    select (t.created_at at time zone 'Asia/Jakarta')::date as tgl, t.id as trx_id, t.total as trx_total
    from public.transactions t
    where t.status = 'selesai' and (v_all or t.user_id = auth.uid()) and (t.created_at at time zone 'Asia/Jakarta')::date >= v_today - 1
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

-- audit log kebal diubah/dihapus, bahkan oleh pemilik tabel atau service_role (kecuali pemilik database sengaja mematikan trigger)
create or replace function public.audit_log_immutable()
returns trigger language plpgsql as $$
begin
  raise exception 'Audit log tidak boleh diubah atau dihapus';
end;
$$;
drop trigger if exists trg_audit_log_immutable on public.audit_log;
create trigger trg_audit_log_immutable before update or delete on public.audit_log for each row execute function public.audit_log_immutable();
drop trigger if exists trg_audit_log_no_truncate on public.audit_log;
create trigger trg_audit_log_no_truncate before truncate on public.audit_log for each statement execute function public.audit_log_immutable();

-- lapis ke-2 di bawah RLS: hak tulis ke tabel sensitif dicabut dari API (semua penulisan lewat fungsi bercatatan)
revoke insert, update, delete, truncate on public.transactions, public.transaction_items, public.stock_movements,
  public.shifts, public.bahan_movements, public.audit_log, public.profiles from anon, authenticated;
revoke truncate on all tables in schema public from anon, authenticated;
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from public, anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from public, anon;

-- tidak ada yang boleh membuat objek di schema public lewat API (mencegah pembajakan nama fungsi/tabel)
revoke create on schema public from public, anon, authenticated;

-- foto produk: hanya gambar (tanpa SVG yang bisa memuat skrip), maksimal 2 MB
do $$ begin
  update storage.buckets set file_size_limit = 2097152, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'] where id = 'product-images';
exception when undefined_column then
  raise notice 'Versi Supabase ini belum mendukung batas ukuran/tipe bucket; atur manual di Storage > product-images';
end $$;

-- ---------------------------------------------------------------------
-- 9. HAK EKSEKUSI
-- ---------------------------------------------------------------------
grant execute on function public.restock_product(bigint, numeric, text)  to authenticated;
grant execute on function public.adjust_stock(bigint, numeric, text)     to authenticated;
grant execute on function public.catat_produksi(bigint, numeric, text)   to authenticated;
grant execute on function public.batalkan_produksi(bigint, text)         to authenticated;
grant execute on function public.atur_mode_rakitan(bigint, text)         to authenticated;
grant execute on function public.tracks_stock(bigint)                    to authenticated;
grant execute on function public.perm_deps()                             to authenticated;

revoke execute on function public.restock_product(bigint, numeric, text) from public, anon;
revoke execute on function public.adjust_stock(bigint, numeric, text)    from public, anon;
revoke execute on function public.catat_produksi(bigint, numeric, text)  from public, anon;
revoke execute on function public.batalkan_produksi(bigint, text)        from public, anon;
revoke execute on function public.atur_mode_rakitan(bigint, text)        from public, anon;
revoke execute on function public.tracks_stock(bigint)                   from public, anon;
revoke execute on function public.perm_deps()                            from public, anon;

-- search_path fungsi SECURITY DEFINER: pg_catalog dulu, schema sementara (pg_temp) paling akhir -> tidak bisa dibayangi objek tiruan
do $$ declare r record; begin
  for r in select p.oid::regprocedure as fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.prosecdef and p.prokind = 'f' loop
    execute format('alter function %s set search_path = pg_catalog, public, pg_temp', r.fn);
  end loop;
end $$;

commit;

-- =====================================================================
-- SUMBER: docs/migrasi_v3_akun_admin.sql
-- =====================================================================
-- =====================================================================
-- KASIRKU V3 - KELOLA AKUN OLEH ADMIN
--   * Ganti password akun lain (tanpa email)
--   * Ubah email akun (mis. salah ketik waktu dibuat)
--   * Konfirmasi email akun (supaya langsung bisa masuk)
--   * Hapus akun (hanya akun yang belum punya riwayat transaksi/aktivitas)
--   * Status konfirmasi email + terakhir masuk untuk daftar akun
-- Jalankan SEKALI di Supabase > SQL Editor. Aman diulang. Prasyarat: migrasi_v3_tahap2.sql
-- Semua fungsi mengecek izin (akun.edit / akun.hapus / akun.lihat) di server;
-- akun admin hanya bisa dikelola admin.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- Pembantu internal: ambil akun target + cek izin (tidak bisa dipanggil dari aplikasi)
create or replace function public._akun_target(p_user uuid, p_izin text, p_baru_boleh boolean default false)
returns public.profiles
language plpgsql security definer set search_path = public as $$
declare t public.profiles%rowtype;
begin
  if auth.uid() is null then raise exception 'Belum login'; end if;
  select * into t from public.profiles where id = p_user;
  if not found then raise exception 'Akun tidak ditemukan'; end if;
  if not (public.has_perm(p_izin) or (p_baru_boleh and public.has_perm('akun.tambah') and not t.aktif)) then
    raise exception 'Tidak punya izin untuk tindakan ini';
  end if;
  if t.role = 'admin' and not public.is_admin() then
    raise exception 'Hanya admin yang boleh mengelola akun admin';
  end if;
  return t;
end;
$$;
revoke all on function public._akun_target(uuid, text, boolean) from public, anon, authenticated;

-- Status login tiap akun (untuk daftar akun)
create or replace function public.admin_status_akun()
returns table (user_id uuid, terkonfirmasi boolean, terakhir_masuk timestamptz)
language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then raise exception 'Belum login'; end if;
  if not public.has_perm('akun.lihat') then raise exception 'Tidak punya izin melihat akun'; end if;
  return query select u.id, (u.email_confirmed_at is not null), u.last_sign_in_at from auth.users u;
end;
$$;

-- Konfirmasi email: akun langsung bisa masuk tanpa menunggu email
create or replace function public.admin_konfirmasi_akun(p_user uuid)
returns void language plpgsql security definer set search_path = public, auth as $$
declare t public.profiles%rowtype;
begin
  t := public._akun_target(p_user, 'akun.edit', true);   -- pembuat akun (akun.tambah) boleh mengonfirmasi akun barunya
  update auth.users
     set email_confirmed_at = coalesce(email_confirmed_at, now()), confirmation_token = '', updated_at = now()
   where id = p_user;
  if not found then raise exception 'Data login akun tidak ditemukan'; end if;
  perform public.audit('konfirmasi_akun', 'akun', p_user::text, jsonb_build_object('nama', t.nama, 'email', t.email));
end;
$$;

-- Ganti password akun lain
create or replace function public.admin_atur_password(p_user uuid, p_password text)
returns void language plpgsql security definer set search_path = public, auth, extensions as $$
declare t public.profiles%rowtype;
begin
  t := public._akun_target(p_user, 'akun.edit');
  if p_user = auth.uid() then raise exception 'Untuk passwordmu sendiri, pakai menu Profil > Ganti password'; end if;
  if p_password is null or length(p_password) < 8 then raise exception 'Password minimal 8 karakter'; end if;
  update auth.users
     set encrypted_password = crypt(p_password, gen_salt('bf')), updated_at = now()
   where id = p_user;
  if not found then raise exception 'Data login akun tidak ditemukan'; end if;
  begin   -- keluarkan akun itu dari perangkat lain
    delete from auth.sessions where user_id = p_user;
  exception when undefined_table or insufficient_privilege then null;
  end;
  perform public.audit('reset_password', 'akun', p_user::text, jsonb_build_object('nama', t.nama));
end;
$$;

-- Ubah email akun lain (otomatis terkonfirmasi)
create or replace function public.admin_ubah_email(p_user uuid, p_email text)
returns void language plpgsql security definer set search_path = public, auth as $$
declare t public.profiles%rowtype; v_email text := lower(trim(coalesce(p_email, '')));
begin
  t := public._akun_target(p_user, 'akun.edit');
  if p_user = auth.uid() then raise exception 'Tidak bisa mengubah email akunmu sendiri dari sini'; end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'Format email tidak valid'; end if;
  if exists (select 1 from auth.users where lower(email) = v_email and id <> p_user) then raise exception 'Email ini sudah dipakai akun lain'; end if;
  update auth.users
     set email = v_email, email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now()
   where id = p_user;
  if not found then raise exception 'Data login akun tidak ditemukan'; end if;
  update auth.identities
     set identity_data = coalesce(identity_data, '{}'::jsonb) || jsonb_build_object('email', v_email, 'email_verified', true), updated_at = now()
   where user_id = p_user and provider = 'email';
  update public.profiles set email = v_email where id = p_user;
  perform public.audit('ubah_email', 'akun', p_user::text, jsonb_build_object('nama', t.nama, 'dari', t.email, 'ke', v_email));
end;
$$;

-- Hapus akun. Akun yang sudah punya riwayat (transaksi, shift, aktivitas) ditolak
-- supaya laporan tetap utuh; untuk itu pakai "Nonaktifkan".
create or replace function public.admin_hapus_akun(p_user uuid)
returns void language plpgsql security definer set search_path = public, auth as $$
declare t public.profiles%rowtype;
begin
  t := public._akun_target(p_user, 'akun.hapus');
  if p_user = auth.uid() then raise exception 'Tidak bisa menghapus akunmu sendiri'; end if;
  if t.role = 'admin' and t.aktif
     and not exists (select 1 from public.profiles x where x.id <> p_user and x.role = 'admin' and x.aktif) then
    raise exception 'Harus tersisa minimal 1 admin aktif';
  end if;
  begin
    delete from auth.users where id = p_user;   -- profiles ikut terhapus (on delete cascade)
  exception when foreign_key_violation then
    raise exception 'Akun "%" sudah punya riwayat transaksi atau aktivitas, jadi tidak bisa dihapus agar laporan tetap utuh. Gunakan Nonaktifkan.', t.nama;
  end;
  perform public.audit('hapus_akun', 'akun', p_user::text, jsonb_build_object('nama', t.nama, 'email', t.email));
end;
$$;

revoke execute on function public.admin_status_akun()                  from public, anon;
revoke execute on function public.admin_konfirmasi_akun(uuid)          from public, anon;
revoke execute on function public.admin_atur_password(uuid, text)      from public, anon;
revoke execute on function public.admin_ubah_email(uuid, text)         from public, anon;
revoke execute on function public.admin_hapus_akun(uuid)               from public, anon;
grant  execute on function public.admin_status_akun()                  to authenticated;
grant  execute on function public.admin_konfirmasi_akun(uuid)          to authenticated;
grant  execute on function public.admin_atur_password(uuid, text)      to authenticated;
grant  execute on function public.admin_ubah_email(uuid, text)         to authenticated;
grant  execute on function public.admin_hapus_akun(uuid)               to authenticated;

-- (Opsional, SEKALI) Akun lama yang terlanjur "belum dikonfirmasi" dan tidak bisa masuk:
-- hapus tanda "--" di depan baris di bawah lalu jalankan. Atau tekan tombol
-- "Konfirmasi email" per akun di menu Akun.
-- update auth.users set email_confirmed_at = now() where email_confirmed_at is null;

notify pgrst, 'reload schema';
