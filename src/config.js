import path from 'node:path';
const e = process.env;
const onVercel = !!e.VERCEL;
export const config = {
  production: e.NODE_ENV === 'production' || onVercel,
  onVercel,
  port: Number(e.PORT) || 3000,
  siteUrl: (e.SITE_URL || (e.VERCEL_PROJECT_PRODUCTION_URL ? `https://${e.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000')).replace(/\/+$/, ''),
  databaseUrl: e.DATABASE_URL || e.POSTGRES_URL || '',
  blob: !!(e.BLOB_READ_WRITE_TOKEN || e.BLOB_STORE_ID),
  dataDir: path.resolve(e.DATA_DIR || './data'),
  owners: (e.ADMIN_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean),
  stripeKey: e.STRIPE_SECRET_KEY || '',
  stripeWebhookSecret: e.STRIPE_WEBHOOK_SECRET || '',
  stripeTax: e.STRIPE_TAX === 'true',
  resendKey: e.RESEND_API_KEY || '',
  mailFrom: e.MAIL_FROM || 'VVSBOARDS <shop@vvsboards.com>',
  shipCountries: (e.SHIP_COUNTRIES || 'US').split(',').map(s => s.trim().toUpperCase()).filter(Boolean),
};
