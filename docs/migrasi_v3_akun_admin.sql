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
