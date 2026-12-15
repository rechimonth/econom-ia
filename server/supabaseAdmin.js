import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

let client;

export function isSupabaseAdminConfigured() {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function getSupabaseAdmin() {
  if (!isSupabaseAdminConfigured()) {
    const error = new Error('SUPABASE_ADMIN_NOT_CONFIGURED');
    error.code = 'SUPABASE_ADMIN_NOT_CONFIGURED';
    throw error;
  }

  if (!client) {
    client = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    });
  }

  return client;
}

// Keep service imports stable while deferring privileged client creation until
// a protected route is invoked. Health checks can run without secrets.
export const supabaseAdmin = new Proxy({}, {
  get(_target, property) {
    const admin = getSupabaseAdmin();
    const value = admin[property];
    return typeof value === 'function' ? value.bind(admin) : value;
  },
});
