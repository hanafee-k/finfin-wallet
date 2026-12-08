-- กระเป๋าตัง (finfin-wallet) — Supabase PostgreSQL Schema & RLS (ครบทุกช่วง + ระบบหักกระเป๋า/รายจ่ายประจำ/ผ่อนชำระ)
-- นำไปวางและกด Run ใน Supabase Dashboard -> SQL Editor (รันซ้ำได้ปลอดภัย)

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

-- 2. ตารางบัญชี/กระเป๋า
create table if not exists public.accounts (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  type text not null check (type in ('cash', 'bank', 'ewallet')),
  initial_balance numeric(12, 2) not null default 0,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

-- 3. ตารางรายรับ-รายจ่าย
create table if not exists public.transactions (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  category_id uuid not null references public.categories(id),
  account_id uuid references public.accounts(id),
  type text not null check (type in ('income', 'expense')),
  amount numeric(12, 2) not null check (amount > 0),
  date date not null,
  note text not null default '',
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

alter table public.transactions
  add column if not exists account_id uuid references public.accounts(id);

-- 4. ตารางรายได้ขับ Grab รายวัน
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

-- 5. ตารางงบประมาณรายหมวด
create table if not exists public.budgets (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  category_id uuid not null references public.categories(id),
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  limit_amount numeric(12, 2) not null check (limit_amount > 0),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

-- 6. ตารางรายการประจำ (legacy recurring)
create table if not exists public.recurring (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  category_id uuid not null references public.categories(id),
  amount numeric(12, 2) not null check (amount > 0),
  day_of_month integer not null check (day_of_month between 1 and 31),
  note text not null default '',
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

-- 7. ตารางเป้าหมายการออม + กองทุนซ่อมรถ
create table if not exists public.goals (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  target_amount numeric(12, 2) not null check (target_amount > 0),
  saved_amount numeric(12, 2) not null default 0 check (saved_amount >= 0),
  deadline date,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

-- 8. ตารางการหักเงินออกจากหมวด/กระเป๋า (allocationSpends)
create table if not exists public.allocation_spends (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  category_id uuid not null references public.categories(id),
  amount numeric(12, 2) not null check (amount > 0),
  date date not null,
  note text not null default '',
  source_type text not null default 'manual' check (source_type in ('manual', 'fixed_expense', 'installment')),
  source_id uuid,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

-- 9. ตารางรายจ่ายประจำ (fixedExpenses)
create table if not exists public.fixed_expenses (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  preset_type text not null default 'other',
  amount numeric(12, 2) not null check (amount > 0),
  due_day integer not null check (due_day between 1 and 31),
  category_id uuid not null references public.categories(id),
  note text not null default '',
  last_paid_month text,
  last_paid_amount numeric(12, 2),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

-- 10. ตารางรายการผ่อนชำระ (installments)
create table if not exists public.installments (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  monthly_amount numeric(12, 2) not null check (monthly_amount > 0),
  total_installments integer not null check (total_installments >= 1),
  paid_installments integer not null default 0 check (paid_installments >= 0),
  due_day integer not null check (due_day between 1 and 31),
  category_id uuid not null references public.categories(id),
  note text not null default '',
  last_paid_month text,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

-- ดัชนีช่วยให้ซิงค์ข้อมูลตาม user_id และ updated_at ได้เร็ว
create index if not exists idx_categories_user_updated on public.categories (user_id, updated_at);
create index if not exists idx_accounts_user_updated on public.accounts (user_id, updated_at);
create index if not exists idx_transactions_user_updated on public.transactions (user_id, updated_at);
create index if not exists idx_grab_shifts_user_updated on public.grab_shifts (user_id, updated_at);
create index if not exists idx_budgets_user_updated on public.budgets (user_id, updated_at);
create index if not exists idx_recurring_user_updated on public.recurring (user_id, updated_at);
create index if not exists idx_goals_user_updated on public.goals (user_id, updated_at);
create index if not exists idx_allocation_spends_user_updated on public.allocation_spends (user_id, updated_at);
create index if not exists idx_fixed_expenses_user_updated on public.fixed_expenses (user_id, updated_at);
create index if not exists idx_installments_user_updated on public.installments (user_id, updated_at);

-- เปิด Row Level Security (RLS) ทุกตาราง
alter table public.categories enable row level security;
alter table public.accounts enable row level security;
alter table public.transactions enable row level security;
alter table public.grab_shifts enable row level security;
alter table public.budgets enable row level security;
alter table public.recurring enable row level security;
alter table public.goals enable row level security;
alter table public.allocation_spends enable row level security;
alter table public.fixed_expenses enable row level security;
alter table public.installments enable row level security;

-- นโยบายให้ผู้ใช้เข้าถึงเฉพาะแถวของตัวเอง
drop policy if exists "own rows" on public.categories;
create policy "own rows" on public.categories for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own rows" on public.accounts;
create policy "own rows" on public.accounts for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own rows" on public.transactions;
create policy "own rows" on public.transactions for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own rows" on public.grab_shifts;
create policy "own rows" on public.grab_shifts for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own rows" on public.budgets;
create policy "own rows" on public.budgets for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own rows" on public.recurring;
create policy "own rows" on public.recurring for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own rows" on public.goals;
create policy "own rows" on public.goals for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own rows" on public.allocation_spends;
create policy "own rows" on public.allocation_spends for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own rows" on public.fixed_expenses;
create policy "own rows" on public.fixed_expenses for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own rows" on public.installments;
create policy "own rows" on public.installments for all using (user_id = auth.uid()) with check (user_id = auth.uid());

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

  delete from public.allocation_spends where user_id = v_uid;
  delete from public.fixed_expenses where user_id = v_uid;
  delete from public.installments where user_id = v_uid;
  delete from public.transactions where user_id = v_uid;
  delete from public.grab_shifts where user_id = v_uid;
  delete from public.budgets where user_id = v_uid;
  delete from public.recurring where user_id = v_uid;
  delete from public.goals where user_id = v_uid;
  delete from public.accounts where user_id = v_uid;
  delete from public.categories where user_id = v_uid;
  delete from auth.users where id = v_uid;
end;
$$;

revoke all on function public.delete_my_account_data() from public;
grant execute on function public.delete_my_account_data() to authenticated;
