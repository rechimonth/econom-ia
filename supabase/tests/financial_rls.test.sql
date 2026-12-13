create schema if not exists extensions;
create extension if not exists pgtap with schema extensions;

begin;
set local search_path = public, extensions;

select plan(22);

-- Fixtures are inserted as the database owner. The Auth trigger created by the
-- migration creates each user's private profile.
insert into auth.users (
  id,
  instance_id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at
)
values
  (
    '10000000-0000-4000-8000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'economia-rls-a@example.test',
    '',
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Econom-IA RLS A"}'::jsonb,
    now(),
    now()
  ),
  (
    '10000000-0000-4000-8000-000000000002',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'economia-rls-b@example.test',
    '',
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Econom-IA RLS B"}'::jsonb,
    now(),
    now()
  )
on conflict (id) do nothing;

select has_table('public', 'profiles', 'profiles table exists');
select has_table('public', 'transactions', 'transactions table exists');
select ok(
  (select relrowsecurity from pg_class where oid = 'public.profiles'::regclass),
  'profiles has row-level security enabled'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.transactions'::regclass),
  'transactions has row-level security enabled'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

select is(
  (select count(*)::integer from public.profiles),
  1,
  'User A can see only their own profile'
);
select lives_ok(
  $$insert into public.transactions (type, description, amount, category)
    values ('expense', 'Compra de prueba A', 1000, 'Alimentos')$$,
  'User A can create a financial transaction'
);
select is(
  (select count(*)::integer from public.transactions where description = 'Compra de prueba A'),
  1,
  'User A can read their own transaction'
);

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}', true);

select is(
  (select count(*)::integer from public.transactions where description = 'Compra de prueba A'),
  0,
  'User B cannot read User A transaction'
);
select is(
  (select count(*)::integer from public.profiles),
  1,
  'User B sees only their own profile'
);
select lives_ok(
  $$update public.transactions
      set amount = 1
    where description = 'Compra de prueba A'$$,
  'User B update against User A transaction is safely filtered'
);
select lives_ok(
  $$delete from public.transactions where description = 'Compra de prueba A'$$,
  'User B delete against User A transaction is safely filtered'
);
select throws_ok(
  $$insert into public.transactions
      (user_id, type, description, amount, category)
    values
      ('10000000-0000-4000-8000-000000000001', 'expense', 'Forged owner', 50, 'Otros')$$,
  '42501',
  null,
  'User B cannot insert a transaction owned by User A'
);
select lives_ok(
  $$update public.profiles
      set full_name = 'Modified by B'
    where user_id = '10000000-0000-4000-8000-000000000001'$$,
  'User B update against User A profile is safely filtered'
);

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

select is(
  (select count(*)::integer from public.transactions where description = 'Compra de prueba A'),
  1,
  'User A transaction remains after User B update and delete attempts'
);
select is(
  (select amount::numeric from public.transactions where description = 'Compra de prueba A'),
  1000::numeric,
  'User A transaction amount was not changed by User B'
);
select is(
  (select full_name from public.profiles),
  'Econom-IA RLS A',
  'User A profile was not changed by User B'
);
select lives_ok(
  $$update public.transactions
      set amount = 1200
    where description = 'Compra de prueba A'$$,
  'User A can update their own transaction'
);
select is(
  (select amount::numeric from public.transactions where description = 'Compra de prueba A'),
  1200::numeric,
  'User A update is persisted'
);
select lives_ok(
  $$delete from public.transactions where description = 'Compra de prueba A'$$,
  'User A can delete their own transaction'
);
select is(
  (select count(*)::integer from public.transactions where description = 'Compra de prueba A'),
  0,
  'User A deletion is persisted'
);

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select lives_ok(
  $$insert into public.transactions (type, description, amount, category)
    values ('income', 'Ingreso de prueba B', 2000, 'Trabajo')$$,
  'User B can create their own transaction'
);
select is(
  (select count(*)::integer from public.transactions where description = 'Ingreso de prueba B'),
  1,
  'User B can read their own transaction'
);

select * from finish();
rollback;
