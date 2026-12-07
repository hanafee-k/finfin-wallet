-- กระเป๋าตัง (finfin-wallet) — Supabase PostgreSQL Schema & RLS
-- นำไปวางและกด Run ใน Supabase Dashboard -> SQL Editor

-- 1. ตารางหมวดหมู่
create table if not exists public.categories (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  type text not null check (type in ('income', 'expense')),
  color text not null default '#64748b',
  is_archived boolean not null default false,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

-- 2. ตารางรายรับ-รายจ่าย
create table if not exists public.transactions (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  category_id uuid not null references public.categories(id),
  type text not null check (type in ('income', 'expense')),
  amount numeric(12, 2) not null check (amount > 0),
  date date not null,
  note text not null default '',
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

-- 3. ตารางรายได้ขับ Grab รายวัน
create table if not exists public.grab_shifts (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  fare numeric(12, 2) not null default 0 check (fare >= 0),
  tip numeric(12, 2) not null default 0 check (tip >= 0),
  bonus numeric(12, 2) not null default 0 check (bonus >= 0),
  trips integer not null default 0 check (trips >= 0),
  hours numeric(6, 2) not null default 0 check (hours >= 0),
  fuel_cost numeric(12, 2) not null default 0 check (fuel_cost >= 0),
  other_cost numeric(12, 2) not null default 0 check (other_cost >= 0),
  note text not null default '',
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

-- ดัชนีช่วยให้ซิงค์ข้อมูลตาม user_id และ updated_at ได้เร็ว
create index if not exists idx_categories_user_updated
  on public.categories (user_id, updated_at);

create index if not exists idx_transactions_user_updated
  on public.transactions (user_id, updated_at);

create index if not exists idx_grab_shifts_user_updated
  on public.grab_shifts (user_id, updated_at);

-- เปิด Row Level Security (RLS) ทุกตาราง
alter table public.categories enable row level security;
alter table public.transactions enable row level security;
alter table public.grab_shifts enable row level security;

-- นโยบายให้ผู้ใช้เข้าถึงเฉพาะแถวของตัวเอง
drop policy if exists "own rows" on public.categories;
create policy "own rows" on public.categories
  for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "own rows" on public.transactions;
create policy "own rows" on public.transactions
  for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "own rows" on public.grab_shifts;
create policy "own rows" on public.grab_shifts
  for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ฟังก์ชันสำหรับลบบัญชีและข้อมูลทั้งหมดของผู้ใช้ที่ล็อกอินอยู่
create or replace function public.delete_my_account_data()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  delete from public.transactions where user_id = v_uid;
  delete from public.grab_shifts where user_id = v_uid;
  delete from public.categories where user_id = v_uid;
  delete from auth.users where id = v_uid;
end;
$$;

revoke all on function public.delete_my_account_data() from public;
grant execute on function public.delete_my_account_data() to authenticated;
