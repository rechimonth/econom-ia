import Stripe from 'stripe';

let stripeClient;

export function isStripeConfigured() {
  return Boolean(
    process.env.STRIPE_SECRET_KEY
    && process.env.STRIPE_PRO_PRICE_ID
    && process.env.STRIPE_WEBHOOK_SECRET
  );
}

function getStripeClient() {
  if (!process.env.STRIPE_SECRET_KEY) {
    const error = new Error('STRIPE_NOT_CONFIGURED');
    error.code = 'STRIPE_NOT_CONFIGURED';
    throw error;
  }

  if (!stripeClient) {
    stripeClient = new Stripe(process.env.STRIPE_SECRET_KEY, {
      apiVersion: '2026-02-25.clover',
      maxNetworkRetries: 2,
      timeout: 30_000,
    });
  }

  return stripeClient;
}

export const stripe = new Proxy({}, {
  get(_target, property) {
    const client = getStripeClient();
    const value = client[property];
    return typeof value === 'function' ? value.bind(client) : value;
  },
});

export const STRIPE_PRO_PRICE_ID = process.env.STRIPE_PRO_PRICE_ID || '';
export const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || '';
export const BILLING_CURRENCY = (process.env.BILLING_CURRENCY || 'usd').toLowerCase();
export const BILLING_INTERVAL = process.env.BILLING_INTERVAL || 'month';
export const BILLING_CANCEL_AT_PERIOD_END = process.env.BILLING_CANCEL_AT_PERIOD_END !== 'false';
export const PUBLIC_APP_URL = (process.env.PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/$/, '');
