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
