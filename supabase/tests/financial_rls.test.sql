create schema if not exists extensions;
create extension if not exists pgtap with schema extensions;

begin;
set local search_path = public, extensions;

select plan(61);

-- Fixtures are inserted as database owner; new-user trigger creates profiles.
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
(
  '10000000-0000-4000-8000-000000000001',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'economia-rls-a@example.test', '',
  now(), '{"provider":"email","providers":["email"]}'::jsonb,
  '{"full_name":"Econom-IA RLS A"}'::jsonb, now(), now()
),
(
  '10000000-0000-4000-8000-000000000002',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'economia-rls-b@example.test', '',
  now(), '{"provider":"email","providers":["email"]}'::jsonb,
  '{"full_name":"Econom-IA RLS B"}'::jsonb, now(), now()
)
on conflict (id) do nothing;

select has_table('public', 'profiles', 'profiles table exists');
select has_table('public', 'transactions', 'transactions table exists');
select has_table('public', 'budgets', 'budgets table exists');
select has_table('public', 'financial_goals', 'financial goals table exists');
select has_table('public', 'tickets', 'tickets table exists');
select has_table('public', 'ticket_items', 'ticket items table exists');

select ok((select relrowsecurity from pg_class where oid = 'public.profiles'::regclass), 'profiles RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.transactions'::regclass), 'transactions RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.budgets'::regclass), 'budgets RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.financial_goals'::regclass), 'financial_goals RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.tickets'::regclass), 'tickets RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.ticket_items'::regclass), 'ticket_items RLS enabled');

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

select is((select count(*)::integer from public.profiles), 1, 'User A sees only their own profile');
select lives_ok(
  $$insert into public.transactions (legacy_id, type, description, amount, category)
    values ('legacy-transaction-shared', 'expense', 'Compra de prueba A', 1000, 'Alimentos')$$,
  'User A can create a transaction'
);
select is((select count(*)::integer from public.transactions), 1, 'User A can read their transaction');
select throws_ok(
  $$insert into public.transactions (legacy_id, type, description, amount, category)
    values ('legacy-transaction-shared', 'expense', 'Duplicado A', 1000, 'Alimentos')$$,
  '23505', null, 'User A cannot import the same legacy transaction twice'
);
select lives_ok(
  $$insert into public.budgets (name, category, period_start, limit_amount)
    values ('Alimentos diciembre', 'Alimentos', date '2026-12-01', 300000)$$,
  'User A can create a budget'
);
select is((select count(*)::integer from public.budgets), 1, 'User A can read their budget');
select lives_ok(
  $$insert into public.financial_goals (name, target_amount, current_amount)
    values ('Fondo de emergencia', 500000, 75000)$$,
  'User A can create a financial goal'
);
select is((select count(*)::integer from public.financial_goals), 1, 'User A can read their goal');
select lives_ok(
  $$select public.create_ticket_with_items(
    '{"id":"30000000-0000-4000-8000-000000000001","legacy_id":"legacy-ticket-shared","merchant":"Comercio A","purchase_date":"2026-12-10","total":150,"currency":"ARS","source":"manual"}'::jsonb,
    '[{"description":"Yerba de prueba","quantity":1,"unit_price":150,"line_total":150}]'::jsonb
  )$$,
  'User A can atomically create a ticket with its items'
);
select is((select count(*)::integer from public.tickets), 1, 'User A can read their ticket');
select is((select count(*)::integer from public.ticket_items), 1, 'User A can read their ticket item');
select throws_ok(
  $$select public.create_ticket_with_items(
    '{"merchant":"Comercio A duplicado","purchase_date":"2026-12-10","total":150,"currency":"ARS","source":"legacy","legacy_id":"legacy-ticket-shared"}'::jsonb,
    '[]'::jsonb
  )$$,
  '23505', null, 'User A cannot import the same legacy ticket twice'
);

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}', true);

select is((select count(*)::integer from public.profiles), 1, 'User B sees only their own profile');
select is((select count(*)::integer from public.transactions), 0, 'User B cannot read User A transactions');
select is((select count(*)::integer from public.budgets), 0, 'User B cannot read User A budgets');
select is((select count(*)::integer from public.financial_goals), 0, 'User B cannot read User A financial goals');
select is((select count(*)::integer from public.tickets), 0, 'User B cannot read User A tickets');
select is((select count(*)::integer from public.ticket_items), 0, 'User B cannot read User A ticket items');

select lives_ok(
  $$update public.transactions set amount = 1 where description = 'Compra de prueba A'$$,
  'User B update of User A transaction is filtered without changing data'
);
select lives_ok(
  $$delete from public.tickets where id = '30000000-0000-4000-8000-000000000001'$$,
  'User B delete of User A ticket is filtered without changing data'
);
select lives_ok(
  $$update public.budgets set limit_amount = 1 where category = 'Alimentos'$$,
  'User B update of User A budget is filtered'
);
select lives_ok(
  $$delete from public.financial_goals where name = 'Fondo de emergencia'$$,
  'User B delete of User A goal is filtered'
);

select throws_ok(
  $$insert into public.profiles (user_id, full_name)
    values ('10000000-0000-4000-8000-000000000001', 'Forged profile')$$,
  '42501', null, 'User B cannot forge profile ownership'
);
select lives_ok(
  $$update public.profiles set full_name = 'Modified by B'
    where user_id = '10000000-0000-4000-8000-000000000001'$$,
  'User B update of User A profile is filtered'
);
select throws_ok(
  $$insert into public.transactions (user_id, type, description, amount, category)
    values ('10000000-0000-4000-8000-000000000001', 'expense', 'Forged transaction', 50, 'Otros')$$,
  '42501', null, 'User B cannot forge transaction ownership'
);
select throws_ok(
  $$insert into public.budgets (user_id, name, category, period_start, limit_amount)
    values ('10000000-0000-4000-8000-000000000001', 'Budget forged', 'Otros', date '2026-12-01', 1000)$$,
  '42501', null, 'User B cannot forge budget ownership'
);
select throws_ok(
  $$insert into public.financial_goals (user_id, name, target_amount)
    values ('10000000-0000-4000-8000-000000000001', 'Goal forged', 10000)$$,
  '42501', null, 'User B cannot forge goal ownership'
);
select throws_ok(
  $$insert into public.tickets (user_id, merchant, total)
    values ('10000000-0000-4000-8000-000000000001', 'Ticket forged', 100)$$,
  '42501', null, 'User B cannot forge ticket ownership'
);
select throws_ok(
  $$insert into public.ticket_items (user_id, ticket_id, description, quantity, unit_price, line_total)
    values ('10000000-0000-4000-8000-000000000002',
      '30000000-0000-4000-8000-000000000001', 'Item cruzado', 1, 50, 50)$$,
  '42501', null, 'User B cannot add an item to User A ticket'
);

select lives_ok(
  $$insert into public.transactions (legacy_id, type, description, amount, category)
    values ('legacy-transaction-shared', 'income', 'Ingreso de prueba B', 2000, 'Trabajo')$$,
  'User B can create their own transaction'
);
select is((select count(*)::integer from public.transactions), 1, 'User B can read their own transaction');
select lives_ok(
  $$select public.create_ticket_with_items(
    '{"merchant":"Comercio B","purchase_date":"2026-12-10","total":225,"currency":"ARS","source":"legacy","legacy_id":"legacy-ticket-shared"}'::jsonb,
    '[{"description":"Arroz B","quantity":1,"unit_price":225,"line_total":225}]'::jsonb
  )$$,
  'User B can import the same legacy ticket ID into their separate account'
);
select is((select count(*)::integer from public.tickets), 1, 'User B can read their own legacy ticket');


select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

select is((select full_name from public.profiles), 'Econom-IA RLS A', 'User A profile was not changed by User B');
select is((select count(*)::integer from public.transactions where description = 'Compra de prueba A'), 1, 'User A transaction survives User B attempts');
select is((select amount::numeric from public.transactions where description = 'Compra de prueba A'), 1000::numeric, 'User A transaction amount is unchanged');
select is((select count(*)::integer from public.budgets), 1, 'User A budget survives User B attempts');
select is((select count(*)::integer from public.financial_goals), 1, 'User A goal survives User B attempts');
select is((select count(*)::integer from public.tickets), 1, 'User A ticket survives User B attempts');
select is((select count(*)::integer from public.ticket_items), 1, 'User A ticket item survives User B attempts');

select lives_ok(
  $$update public.transactions set amount = 1200 where description = 'Compra de prueba A'$$,
  'User A can update their own transaction'
);
select is((select amount::numeric from public.transactions where description = 'Compra de prueba A'), 1200::numeric, 'User A transaction update is persisted');
select lives_ok(
  $$update public.financial_goals set current_amount = 90000 where name = 'Fondo de emergencia'$$,
  'User A can update their own financial goal'
);
select is((select current_amount::numeric from public.financial_goals where name = 'Fondo de emergencia'), 90000::numeric, 'User A financial goal update is persisted');
select lives_ok(
  $$delete from public.budgets where category = 'Alimentos'$$,
  'User A can delete their own budget'
);
select is((select count(*)::integer from public.budgets), 0, 'User A budget deletion is persisted');
select lives_ok(
  $$delete from public.tickets where id = '30000000-0000-4000-8000-000000000001'$$,
  'User A can delete their own ticket'
);
select is((select count(*)::integer from public.tickets), 0, 'User A ticket deletion is persisted');
select is((select count(*)::integer from public.ticket_items), 0, 'Deleting a ticket cascades only to its own items');

select * from finish();
rollback;
