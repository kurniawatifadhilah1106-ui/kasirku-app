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
