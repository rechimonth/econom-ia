import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import test from 'node:test';

// This smoke test proves that the Vercel Express entrypoint starts without
// optional providers and that protected routes fail closed when admin
// credentials have not been installed in the environment.
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
delete process.env.OPENAI_API_KEY;
delete process.env.OPENAI_MODEL;
delete process.env.STRIPE_SECRET_KEY;
delete process.env.STRIPE_PRO_PRICE_ID;
delete process.env.STRIPE_WEBHOOK_SECRET;

const { default: app } = await import('../app.js');

test('health is available and protected APIs fail closed without Supabase admin credentials', async (t) => {
  const server = createServer(app);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  t.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  });

  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const health = await fetch(`${baseUrl}/health`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'ok', service: 'econom-ia-api' });

  const protectedResponse = await fetch(`${baseUrl}/api/me`, {
    headers: { Authorization: 'Bearer test-token' },
  });
  assert.equal(protectedResponse.status, 503);
  assert.equal((await protectedResponse.json()).error, 'SUPABASE_BACKEND_NOT_CONFIGURED');
});
