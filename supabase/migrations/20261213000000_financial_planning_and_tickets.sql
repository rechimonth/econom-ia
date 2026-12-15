-- Econom-IA: monthly budgets, savings goals, persistent tickets and ticket items.
-- All rows are owned by one Supabase Auth user and protected by RLS.
-- Receipt images are not retained; only reviewed OCR output is stored.

create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid()
    references auth.users(id) on delete cascade,
  name varchar(80) not null check (char_length(btrim(name)) between 2 and 80),
  category varchar(60) not null default 'General',
  period_start date not null
    check (extract(day from period_start) = 1),
  limit_amount numeric(14, 2) not null check (limit_amount > 0),
  currency varchar(3) not null default 'ARS'
    check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint budgets_user_period_category_key
    unique (user_id, period_start, category)
);

create index if not exists budgets_user_period_idx
  on public.budgets (user_id, period_start desc);

create table if not exists public.financial_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid()
    references auth.users(id) on delete cascade,
  name varchar(100) not null check (char_length(btrim(name)) between 2 and 100),
  description varchar(500) not null default '',
  target_amount numeric(14, 2) not null check (target_amount > 0),
  current_amount numeric(14, 2) not null default 0 check (current_amount >= 0),
  currency varchar(3) not null default 'ARS'
    check (currency ~ '^[A-Z]{3}$'),
  target_date date,
  status text not null default 'active'
    check (status in ('active', 'paused', 'completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists financial_goals_user_status_idx
  on public.financial_goals (user_id, status, target_date);

create table if not exists public.tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid()
    references auth.users(id) on delete cascade,
  legacy_id text,
  merchant varchar(120) not null default 'Comercio no identificado'
    check (char_length(btrim(merchant)) between 2 and 120),
  merchant_type varchar(60) not null default '',
  purchase_date date not null default
    (now() at time zone 'America/Argentina/Buenos_Aires')::date
    check (purchase_date <= (now() at time zone 'America/Argentina/Buenos_Aires')::date),
  total numeric(14, 2) not null check (total > 0),
  currency varchar(3) not null default 'ARS'
    check (currency ~ '^[A-Z]{3}$'),
  ocr_text text not null default ''
    check (char_length(ocr_text) <= 12000),
  ocr_confidence numeric(5, 2)
    check (ocr_confidence is null or ocr_confidence between 0 and 100),
  source text not null default 'manual'
    check (source in ('ocr', 'manual', 'legacy')),
  status text not null default 'confirmed'
    check (status in ('confirmed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tickets_id_user_key unique (id, user_id),
  constraint tickets_user_legacy_id_key unique (user_id, legacy_id)
);

create index if not exists tickets_user_date_idx
  on public.tickets (user_id, purchase_date desc, created_at desc);

create index if not exists tickets_user_merchant_idx
  on public.tickets (user_id, merchant);

create table if not exists public.ticket_items (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null,
  user_id uuid not null default auth.uid()
    references auth.users(id) on delete cascade,
  description varchar(160) not null
    check (char_length(btrim(description)) between 2 and 160),
  quantity numeric(12, 3) not null default 1 check (quantity > 0),
  unit_price numeric(14, 2) not null check (unit_price >= 0),
  line_total numeric(14, 2) not null check (line_total >= 0),
  created_at timestamptz not null default now(),
  constraint ticket_items_ticket_owner_fk
    foreign key (ticket_id, user_id)
    references public.tickets(id, user_id) on delete cascade
);

create index if not exists ticket_items_user_ticket_idx
  on public.ticket_items (user_id, ticket_id);

drop trigger if exists budgets_set_updated_at on public.budgets;
create trigger budgets_set_updated_at
before update on public.budgets
for each row execute function public.set_updated_at();

drop trigger if exists financial_goals_set_updated_at on public.financial_goals;
create trigger financial_goals_set_updated_at
before update on public.financial_goals
for each row execute function public.set_updated_at();

drop trigger if exists tickets_set_updated_at on public.tickets;
create trigger tickets_set_updated_at
before update on public.tickets
for each row execute function public.set_updated_at();

alter table public.budgets enable row level security;
alter table public.financial_goals enable row level security;
alter table public.tickets enable row level security;
alter table public.ticket_items enable row level security;

drop policy if exists "budgets_select_own" on public.budgets;
create policy "budgets_select_own"
on public.budgets for select to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "budgets_insert_own" on public.budgets;
create policy "budgets_insert_own"
on public.budgets for insert to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "budgets_update_own" on public.budgets;
create policy "budgets_update_own"
on public.budgets for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "budgets_delete_own" on public.budgets;
create policy "budgets_delete_own"
on public.budgets for delete to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "financial_goals_select_own" on public.financial_goals;
create policy "financial_goals_select_own"
on public.financial_goals for select to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "financial_goals_insert_own" on public.financial_goals;
create policy "financial_goals_insert_own"
on public.financial_goals for insert to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "financial_goals_update_own" on public.financial_goals;
create policy "financial_goals_update_own"
on public.financial_goals for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "financial_goals_delete_own" on public.financial_goals;
create policy "financial_goals_delete_own"
on public.financial_goals for delete to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "tickets_select_own" on public.tickets;
create policy "tickets_select_own"
on public.tickets for select to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "tickets_insert_own" on public.tickets;
create policy "tickets_insert_own"
on public.tickets for insert to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "tickets_update_own" on public.tickets;
create policy "tickets_update_own"
on public.tickets for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "tickets_delete_own" on public.tickets;
create policy "tickets_delete_own"
on public.tickets for delete to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "ticket_items_select_own" on public.ticket_items;
create policy "ticket_items_select_own"
on public.ticket_items for select to authenticated
using (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.tickets as parent
    where parent.id = ticket_id and parent.user_id = (select auth.uid())
  )
);

drop policy if exists "ticket_items_insert_own" on public.ticket_items;
create policy "ticket_items_insert_own"
on public.ticket_items for insert to authenticated
with check (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.tickets as parent
    where parent.id = ticket_id and parent.user_id = (select auth.uid())
  )
);

drop policy if exists "ticket_items_update_own" on public.ticket_items;
create policy "ticket_items_update_own"
on public.ticket_items for update to authenticated
using (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.tickets as parent
    where parent.id = ticket_id and parent.user_id = (select auth.uid())
  )
)
with check (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.tickets as parent
    where parent.id = ticket_id and parent.user_id = (select auth.uid())
  )
);

drop policy if exists "ticket_items_delete_own" on public.ticket_items;
create policy "ticket_items_delete_own"
on public.ticket_items for delete to authenticated
using (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.tickets as parent
    where parent.id = ticket_id and parent.user_id = (select auth.uid())
  )
);

revoke all on public.budgets from public, anon;
revoke all on public.financial_goals from public, anon;
revoke all on public.tickets from public, anon;
revoke all on public.ticket_items from public, anon;

grant select, insert, update, delete on public.budgets to authenticated;
grant select, insert, update, delete on public.financial_goals to authenticated;
grant select, insert, update, delete on public.tickets to authenticated;
grant select, insert, update, delete on public.ticket_items to authenticated;

-- One transaction boundary for a ticket and all its lines. The function runs
-- with caller privileges (not SECURITY DEFINER), so all table RLS checks apply.
create or replace function public.create_ticket_with_items(
  p_ticket jsonb,
  p_items jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_ticket_id uuid;
  v_item jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array' then
    raise exception 'Ticket items must be an array' using errcode = '22023';
  end if;

  insert into public.tickets (
    id, user_id, legacy_id, merchant, merchant_type, purchase_date,
    total, currency, ocr_text, ocr_confidence, source, status
  )
  values (
    coalesce(nullif(p_ticket ->> 'id', '')::uuid, gen_random_uuid()),
    v_user_id,
    nullif(p_ticket ->> 'legacy_id', ''),
    left(coalesce(nullif(btrim(p_ticket ->> 'merchant'), ''), 'Comercio no identificado'), 120),
    left(coalesce(p_ticket ->> 'merchant_type', ''), 60),
    coalesce(nullif(p_ticket ->> 'purchase_date', '')::date,
      (now() at time zone 'America/Argentina/Buenos_Aires')::date),
    (p_ticket ->> 'total')::numeric,
    coalesce(upper(nullif(p_ticket ->> 'currency', '')), 'ARS'),
    left(coalesce(p_ticket ->> 'ocr_text', ''), 12000),
    nullif(p_ticket ->> 'ocr_confidence', '')::numeric,
    coalesce(nullif(p_ticket ->> 'source', ''), 'manual'),
    'confirmed'
  )
  returning id into v_ticket_id;

  for v_item in
    select value from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) as item(value)
  loop
    insert into public.ticket_items (
      ticket_id, user_id, description, quantity, unit_price, line_total
    )
    values (
      v_ticket_id,
      v_user_id,
      left(btrim(v_item ->> 'description'), 160),
      coalesce(nullif(v_item ->> 'quantity', '')::numeric, 1),
      (v_item ->> 'unit_price')::numeric,
      (v_item ->> 'line_total')::numeric
    );
  end loop;

  return v_ticket_id;
end;
$$;

revoke all on function public.create_ticket_with_items(jsonb, jsonb) from public, anon;
grant execute on function public.create_ticket_with_items(jsonb, jsonb) to authenticated;
