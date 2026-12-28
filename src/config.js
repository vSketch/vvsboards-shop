import path from 'node:path';
const e = process.env;
const onVercel = !!e.VERCEL;
const stripeKey = (e.STRIPE_SECRET_KEY || '').trim();
const stripeKeyOk = /^(sk|rk)_(test|live)_/.test(stripeKey);
if (stripeKey && !stripeKeyOk) console.error(`STRIPE_SECRET_KEY is not a secret key, so checkout stays closed. It should start with sk_test_ or sk_live_, but it starts with "${stripeKey.match(/^[a-z]{2,6}_(test_|live_|org_)?/)?.[0] || 'something else'}" and is ${stripeKey.length} characters long.`);
export const config = {
  production: e.NODE_ENV === 'production' || onVercel,
  onVercel,
  port: Number(e.PORT) || 3000,
  siteUrl: (e.SITE_URL || (e.VERCEL_PROJECT_PRODUCTION_URL ? `https://${e.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000')).replace(/\/+$/, ''),
  databaseUrl: e.DATABASE_URL || e.POSTGRES_URL || '',
  blob: !!(e.BLOB_READ_WRITE_TOKEN || e.BLOB_STORE_ID),
  dataDir: path.resolve(e.DATA_DIR || './data'),
  owners: (e.ADMIN_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean),
  stripeKey: stripeKeyOk ? stripeKey : '',
  stripeWebhookSecret: e.STRIPE_WEBHOOK_SECRET || '',
  stripeTax: e.STRIPE_TAX === 'true',
  resendKey: (e.RESEND_API_KEY || '').trim(),
  mailFrom: e.MAIL_FROM || 'VVSBOARDS <shop@vvsboards.com>',
  shipCountries: (e.SHIP_COUNTRIES || 'US').split(',').map(s => s.trim().toUpperCase()).filter(Boolean),
};
