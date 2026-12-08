-- Finfin Wallet: sync tables migration
-- Run this entire file in Supabase Dashboard -> SQL Editor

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

alter table public.fixed_expenses add column if not exists preset_type text not null default 'other';
alter table public.fixed_expenses add column if not exists last_paid_amount numeric(12, 2);
alter table public.fixed_expenses add column if not exists last_paid_month text;
alter table public.installments add column if not exists last_paid_month text;

alter table public.allocation_spends enable row level security;
alter table public.fixed_expenses enable row level security;
alter table public.installments enable row level security;

drop policy if exists "own rows" on public.allocation_spends;
create policy "own rows" on public.allocation_spends for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own rows" on public.fixed_expenses;
create policy "own rows" on public.fixed_expenses for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own rows" on public.installments;
create policy "own rows" on public.installments for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create index if not exists idx_allocation_spends_user_updated
  on public.allocation_spends (user_id, updated_at);
create index if not exists idx_fixed_expenses_user_updated
  on public.fixed_expenses (user_id, updated_at);
create index if not exists idx_installments_user_updated
  on public.installments (user_id, updated_at);

NOTIFY pgrst, 'reload schema';
