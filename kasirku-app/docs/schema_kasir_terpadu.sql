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
