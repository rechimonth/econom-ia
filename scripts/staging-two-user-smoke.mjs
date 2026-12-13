import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_STAGING_URL || '';
const anonKey = process.env.SUPABASE_STAGING_ANON_KEY || '';
const serviceRoleKey = process.env.SUPABASE_STAGING_SERVICE_ROLE_KEY || '';
const expectedRef = process.env.SUPABASE_STAGING_PROJECT_REF || '';
const productionRef = process.env.SUPABASE_PRODUCTION_PROJECT_REF || '';
const environment = process.env.SUPABASE_ENVIRONMENT || '';

function fail(message) {
  throw new Error(message);
}

const parsedUrl = new URL(url);
const actualRef = parsedUrl.hostname.split('.')[0];

if (environment !== 'staging') fail('This smoke test only runs with SUPABASE_ENVIRONMENT=staging.');
if (!expectedRef || actualRef !== expectedRef) fail('SUPABASE_STAGING_URL does not match the protected staging project ref.');
if (!productionRef || actualRef === productionRef) fail('Refusing to run against the production project.');
if (!anonKey || !serviceRoleKey) fail('Staging anon and service-role credentials must be configured in the protected staging Environment.');

const admin = createClient(url, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Argentina/Buenos_Aires',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());
const monthStart = today.slice(0, 7) + '-01';
const runId = crypto.randomUUID().replaceAll('-', '').slice(0, 16);
const emailA = 'economia-staging-a-' + runId + '@example.com';
const emailB = 'economia-staging-b-' + runId + '@example.com';
const passwordA = crypto.randomBytes(32).toString('base64url');
const passwordB = crypto.randomBytes(32).toString('base64url');

let userA = null;
let userB = null;
const results = [];

function record(name) {
  results.push(name);
  process.stdout.write('PASS ' + name + '\n');
}

async function createAuthenticatedUser(email, password, fullName) {
  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (created.error || !created.data.user) {
    throw new Error('Could not create an isolated staging smoke-test Auth user.');
  }

  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signedIn = await client.auth.signInWithPassword({ email, password });
  if (signedIn.error || !signedIn.data.user || !signedIn.data.session) {
    await admin.auth.admin.deleteUser(created.data.user.id);
    throw new Error('Could not establish a normal authenticated staging session.');
  }
  return { user: created.data.user, client };
}

async function assertNoRows(client, table, id, label) {
  const { data, error } = await client.from(table).select('id').eq('id', id).maybeSingle();
  if (error) throw new Error(label + ': query failed');
  assert.equal(data, null, label);
  record(label);
}

try {
  const a = await createAuthenticatedUser(emailA, passwordA, 'Staging RLS A ' + runId);
  userA = a.user;
  const b = await createAuthenticatedUser(emailB, passwordB, 'Staging RLS B ' + runId);
  userB = b.user;
  const clientA = a.client;
  const clientB = b.client;

  const profileA = await clientA.from('profiles').select('user_id').eq('user_id', userA.id).maybeSingle();
  if (profileA.error || profileA.data?.user_id !== userA.id) fail('Auth signup did not create/read User A profile.');
  const profileB = await clientB.from('profiles').select('user_id').eq('user_id', userB.id).maybeSingle();
  if (profileB.error || profileB.data?.user_id !== userB.id) fail('Auth signup did not create/read User B profile.');
  record('two separate Auth users can read only their own profile');
  const profileCrossRead = await clientB.from('profiles').select('user_id').eq('user_id', userA.id).maybeSingle();
  if (profileCrossRead.error) fail('User B profile isolation query failed.');
  assert.equal(profileCrossRead.data, null, 'User B must not read User A profile');
  record('User B cannot read User A profile');

  const transactionA = await clientA.from('transactions').insert({
    type: 'expense',
    description: 'Staging smoke A ' + runId,
    amount: 1234.56,
    category: 'Alimentos',
  }).select('id, amount').single();
  if (transactionA.error || !transactionA.data?.id) fail('User A transaction insert failed.');
  const ticketA = await clientA.rpc('create_ticket_with_items', {
    p_ticket: {
      merchant: 'Staging ticket A ' + runId,
      purchase_date: today,
      total: 1234.56,
      currency: 'ARS',
      source: 'manual',
    },
    p_items: [{
      description: 'Synthetic item A',
      quantity: 1,
      unit_price: 1234.56,
      line_total: 1234.56,
    }],
  });
  if (ticketA.error || !ticketA.data) fail('User A ticket RPC insert failed.');

  const budgetA = await clientA.from('budgets').insert({
    name: 'Staging budget A ' + runId,
    category: 'Alimentos',
    period_start: monthStart,
    limit_amount: 30000,
  }).select('id').single();
  if (budgetA.error || !budgetA.data?.id) fail('User A budget insert failed.');

  const goalA = await clientA.from('financial_goals').insert({
    name: 'Staging goal A ' + runId,
    target_amount: 100000,
    current_amount: 1000,
  }).select('id').single();
  if (goalA.error || !goalA.data?.id) fail('User A goal insert failed.');
  record('User A creates transaction, ticket with line items, budget and goal');

  await assertNoRows(clientB, 'transactions', transactionA.data.id, 'User B cannot read User A transaction');
  await assertNoRows(clientB, 'tickets', ticketA.data, 'User B cannot read User A ticket');
  await assertNoRows(clientB, 'budgets', budgetA.data.id, 'User B cannot read User A budget');
  await assertNoRows(clientB, 'financial_goals', goalA.data.id, 'User B cannot read User A goal');

  const itemsB = await clientB.from('ticket_items').select('id').eq('ticket_id', ticketA.data);
  if (itemsB.error) fail('User B ticket-item query failed.');
  assert.equal(itemsB.data?.length ?? 0, 0, 'User B must not list User A ticket items');
  record('User B cannot read User A ticket line items');

  const forged = await clientB.from('transactions').insert({
    user_id: userA.id,
    type: 'expense',
    description: 'Forged owner ' + runId,
    amount: 1,
    category: 'General',
  }).select('id').maybeSingle();
  assert.equal(forged.error?.code, '42501', 'Forged owner insert must be rejected by RLS');
  record('User B cannot forge User A transaction ownership');

  const crossItem = await clientB.from('ticket_items').insert({
    ticket_id: ticketA.data,
    user_id: userB.id,
    description: 'Cross-owner item',
    quantity: 1,
    unit_price: 1,
    line_total: 1,
  });
  assert.ok(crossItem.error, 'Cross-owner ticket item must fail');
  record('User B cannot attach a line item to User A ticket');

  const updateAttempt = await clientB.from('transactions')
    .update({ amount: 1 }).eq('id', transactionA.data.id).select('id');
  if (updateAttempt.error) fail('Cross-user update query returned an unexpected error.');
  assert.equal(updateAttempt.data.length, 0, 'Cross-user update must affect zero rows');
  const confirmA = await clientA.from('transactions').select('amount').eq('id', transactionA.data.id).single();
  if (confirmA.error) fail('User A could not re-read their own transaction.');
  assert.equal(Number(confirmA.data.amount), 1234.56);
  record('User B update has no effect on User A transaction');

  const transactionB = await clientB.from('transactions').insert({
    type: 'income',
    description: 'Staging smoke B ' + runId,
    amount: 987.65,
    category: 'Trabajo',
  }).select('id').single();
  if (transactionB.error || !transactionB.data?.id) fail('User B own insert failed.');
  await assertNoRows(clientA, 'transactions', transactionB.data.id, 'User A cannot read User B transaction');
  record('User B can write their own data while User A remains isolated');
} finally {
  // Delete only the two Auth users created by this exact run. FK cascades clean
  // up their test rows. Never delete an existing staging or production account.
  const cleanupFailures = [];
  for (const user of [userA, userB]) {
    if (user?.id) {
      const deletion = await admin.auth.admin.deleteUser(user.id);
      if (deletion.error) cleanupFailures.push(user.id);
    }
  }
  if (cleanupFailures.length) {
    process.stderr.write('ERROR: cleanup failed for temporary staging Auth user IDs: ' + cleanupFailures.join(', ') + '\n');
    throw new Error('Staging smoke test cannot pass while temporary Auth accounts remain.');
  }
}
process.stdout.write('Completed staging Auth smoke test: ' + results.length + ' assertions passed.\n');
