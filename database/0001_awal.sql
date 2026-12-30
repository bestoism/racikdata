-- RacikData: skema awal. Jalankan SEKALI di Supabase > SQL Editor.
-- Prinsip: isi CSV tidak disimpan di tabel. Tabel hanya berisi metadata, kontrak, dan hasil.
-- Setiap tabel punya user_id dan RLS, jadi pengguna hanya melihat miliknya.

create table public.proyek (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nama text not null check (char_length(nama) between 1 and 80),
  deskripsi text not null default '' check (char_length(deskripsi) <= 500),
  dibuat timestamptz not null default now(),
  diubah timestamptz not null default now(),
  unique (id, user_id)
);

create table public.dataset (
  id uuid primary key default gen_random_uuid(),
  proyek_id uuid not null,
  user_id uuid not null default auth.uid(),
  nama text not null check (char_length(nama) between 1 and 120),
  versi int not null default 1 check (versi > 0),
  induk_id uuid,
  sidik_sha256 text not null check (sidik_sha256 ~ '^[0-9a-f]{64}$'),
  baris int not null check (baris between 1 and 50000),
  kolom int not null check (kolom between 1 and 200),
  profil jsonb not null default '{}' check (pg_column_size(profil) < 300000),
  resep jsonb not null default '[]' check (jsonb_typeof(resep) = 'array'),
  jalur_storage text,             -- null = file hanya ada di browser pengguna
  dibuat timestamptz not null default now(),
  unique (id, user_id),
  unique (id, proyek_id, user_id),
  unique (proyek_id, nama, versi),
  foreign key (proyek_id, user_id) references public.proyek (id, user_id) on delete cascade,
  foreign key (induk_id, proyek_id, user_id) references public.dataset (id, proyek_id, user_id) on delete no action deferrable initially deferred
);

create table public.kontrak (
  id uuid primary key default gen_random_uuid(),
  proyek_id uuid not null,
  user_id uuid not null default auth.uid(),
  nama text not null check (char_length(nama) between 1 and 120),
  versi text not null check (versi ~ '^\d+\.\d+\.\d+$'),
  status text not null default 'draf' check (status in ('draf', 'aktif', 'usang')),
  isi jsonb not null check (jsonb_typeof(isi -> 'kolom') = 'array' and pg_column_size(isi) < 300000),
  catatan text not null default '' check (char_length(catatan) <= 1000),
  dibuat timestamptz not null default now(),
  unique (id, user_id),
  unique (id, proyek_id, user_id),
  unique (proyek_id, nama, versi),
  foreign key (proyek_id, user_id) references public.proyek (id, user_id) on delete cascade
);
create unique index kontrak_satu_aktif on public.kontrak (proyek_id, nama) where status = 'aktif';

create table public.pemeriksaan (
  id uuid primary key default gen_random_uuid(),
  proyek_id uuid not null,
  user_id uuid not null default auth.uid(),
  kontrak_id uuid not null,
  dataset_id uuid,
  sumber text not null default 'web' check (sumber in ('web', 'api')),
  status text not null check (status in ('lolos', 'peringatan', 'ditolak')),
  temuan jsonb not null default '[]' check (jsonb_typeof(temuan) = 'array' and pg_column_size(temuan) < 300000),
  dibuat timestamptz not null default now(),
  foreign key (kontrak_id, proyek_id, user_id) references public.kontrak (id, proyek_id, user_id) on delete cascade,
  foreign key (dataset_id, proyek_id, user_id) references public.dataset (id, proyek_id, user_id) on delete cascade
);

create table public.eksperimen (
  id uuid primary key default gen_random_uuid(),
  proyek_id uuid not null,
  user_id uuid not null default auth.uid(),
  dataset_id uuid not null,
  nama text not null check (char_length(nama) between 1 and 120),
  tugas text not null check (tugas in ('klasifikasi', 'regresi', 'klaster')),
  konfigurasi jsonb not null default '{}',
  hasil jsonb not null default '{}' check (pg_column_size(hasil) < 500000),
  versi_mesin text not null,
  jalur_model text,
  dibuat timestamptz not null default now(),
  foreign key (dataset_id, proyek_id, user_id) references public.dataset (id, proyek_id, user_id) on delete cascade
);

-- Kunci API: yang disimpan hanya hash SHA-256. Kunci asli ditampilkan satu kali.
create table public.kunci_api (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  nama text not null check (char_length(nama) between 1 and 60),
  awalan text not null,
  hash_sha256 text not null unique check (hash_sha256 ~ '^[0-9a-f]{64}$'),
  terakhir_dipakai timestamptz,
  dicabut timestamptz,
  dibuat timestamptz not null default now()
);

create table public.pemakaian (
  user_id uuid not null references auth.users(id) on delete cascade,
  jenis text not null check (jenis in ('asisten', 'api_periksa')),
  tanggal date not null default current_date,
  jumlah int not null default 0,
  primary key (user_id, jenis, tanggal)
);

create index on public.proyek (user_id, diubah desc);
create index on public.dataset (user_id, proyek_id, dibuat desc);
create index on public.kontrak (user_id, proyek_id, dibuat desc);
create index on public.pemeriksaan (user_id, proyek_id, dibuat desc);
create index on public.pemeriksaan (kontrak_id);
create index on public.pemeriksaan (dataset_id);
create index on public.eksperimen (user_id, proyek_id, dibuat desc);
create index on public.eksperimen (dataset_id);
create index on public.kunci_api (user_id);

-- Kontrak yang sudah aktif tidak boleh diubah isinya. Buat versi baru.
create function public.jaga_kontrak() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status <> 'draf' and (new.isi, new.versi, new.nama, new.proyek_id) is distinct from (old.isi, old.versi, old.nama, old.proyek_id) then
    raise exception 'Kontrak yang sudah aktif tidak bisa diubah. Buat versi baru.';
  end if;
  if old.status <> 'draf' and new.status = 'draf' then
    raise exception 'Kontrak aktif tidak bisa kembali menjadi draf.';
  end if;
  return new;
end $$;
create trigger jaga_kontrak before update on public.kontrak for each row execute function public.jaga_kontrak();

create function public.sentuh_diubah() returns trigger language plpgsql set search_path = '' as $$
begin new.diubah := now(); return new; end $$;
create trigger sentuh_proyek before update on public.proyek for each row execute function public.sentuh_diubah();

-- Mengaktifkan satu versi sekaligus menandai versi lama usang, dalam satu transaksi.
create function public.aktifkan_kontrak(p_id uuid) returns void language plpgsql security invoker set search_path = '' as $$
declare k public.kontrak;
begin
  select * into k from public.kontrak where id = p_id and status = 'draf' for update;
  if not found then raise exception 'Draf kontrak tidak ditemukan.'; end if;
  update public.kontrak set status = 'usang' where proyek_id = k.proyek_id and nama = k.nama and status = 'aktif';
  update public.kontrak set status = 'aktif' where id = p_id;
end $$;

-- Kuota harian yang aman dari dua permintaan bersamaan. Hanya dipanggil backend.
create function public.pakai_kuota(p_user uuid, p_jenis text, p_batas int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if p_batas < 1 then return false; end if;
  insert into public.pemakaian as p (user_id, jenis, jumlah) values (p_user, p_jenis, 1)
  on conflict (user_id, jenis, tanggal) do update set jumlah = p.jumlah + 1 where p.jumlah < p_batas
  returning jumlah into n;
  return n is not null;
end $$;

-- Hak akses
do $$ declare t text; begin
  foreach t in array array['proyek','dataset','kontrak','pemeriksaan','eksperimen','kunci_api','pemakaian'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
  foreach t in array array['proyek','dataset','kontrak','pemeriksaan','eksperimen'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy milik_sendiri on public.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
  end loop;
end $$;
grant select (id, user_id, nama, awalan, terakhir_dipakai, dicabut, dibuat) on public.kunci_api to authenticated;
create policy lihat_sendiri on public.kunci_api for select to authenticated using ((select auth.uid()) = user_id);
grant select on public.pemakaian to authenticated;
create policy lihat_sendiri on public.pemakaian for select to authenticated using ((select auth.uid()) = user_id);

revoke execute on function public.pakai_kuota(uuid, text, int) from public, anon, authenticated;
grant execute on function public.pakai_kuota(uuid, text, int) to service_role;
revoke execute on function public.aktifkan_kontrak(uuid) from public, anon;
grant execute on function public.aktifkan_kontrak(uuid) to authenticated;

-- Storage opsional. Jalur wajib: <user_id>/<proyek_id>/<nama file>
insert into storage.buckets (id, name, public, file_size_limit) values ('berkas', 'berkas', false, 10485760)
on conflict (id) do nothing;
create policy berkas_milik_sendiri on storage.objects for all to authenticated
  using (bucket_id = 'berkas' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'berkas' and (storage.foldername(name))[1] = (select auth.uid())::text);
