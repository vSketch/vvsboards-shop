// Private sign-in. Only emails in ADMIN_EMAILS or the team table ever get a code.
// The list is checked again on every request, so removing someone locks them out at once.
import crypto from 'node:crypto';
import { config } from './config.js';
import { one, run } from './db.js';
import { UserError } from './errors.js';
import { sendMail } from './mail.js';
import { later } from './later.js';

const CODE_MINUTES = 10, SESSION_DAYS = 7, MAX_TRIES = 5;
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const COOKIE = config.production ? '__Host-vvs' : 'vvs';

let secret;
async function getSecret() {
  if (!secret) {
    await run(`INSERT INTO settings VALUES ('_secret', ?) ON CONFLICT DO NOTHING`, crypto.randomBytes(32).toString('hex'));
    secret = (await one(`SELECT value FROM settings WHERE key = '_secret'`)).value;
  }
  return secret;
}

export const cleanEmail = v => String(v ?? '').trim().toLowerCase().slice(0, 200);
export const validEmail = v => /^[^\s@,<>]+@[^\s@,<>]+\.[^\s@,<>]+$/.test(v);

export async function roleOf(email) {
  if (config.owners.includes(email)) return 'owner';
  return (await one('SELECT role FROM team WHERE email = ?', email))?.role || null;
}

// Counted in the database, because the site may run on several servers at once.
export async function limit(key, max, minutes) {
  const now = Date.now(), until = now + minutes * 60000;
  if (Math.random() < .02) later(run('DELETE FROM hits WHERE until < ?', now));
  const { n } = await one(`INSERT INTO hits (key, n, until) VALUES (?, 1, ?) ON CONFLICT (key) DO UPDATE SET
    n = CASE WHEN hits.until < ? THEN 1 ELSE hits.n + 1 END, until = CASE WHEN hits.until < ? THEN excluded.until ELSE hits.until END RETURNING n`, key, until, now, now);
  return n <= max;
}

export async function requestCode(rawEmail, ip) {
  const email = cleanEmail(rawEmail);
  if (!validEmail(email)) throw new UserError('Enter a full email address.');
  if (!await limit(`code-ip:${ip}`, 20, 15)) throw new UserError('Too many tries. Wait 15 minutes, then try again.', 429);
  // Same answer, in the same time, whether or not the email has access, so the list can't be guessed.
  later(sendCode(email));
}
async function sendCode(email) {
  if (!await roleOf(email) || !await limit(`code:${email}`, 5, 15)) return;
  const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
  await run(`INSERT INTO login_codes (email, hash, expires, attempts) VALUES (?, ?, ?, 0)
       ON CONFLICT (email) DO UPDATE SET hash = excluded.hash, expires = excluded.expires, attempts = 0`,
    email, sha(await getSecret() + email + code), Date.now() + CODE_MINUTES * 60000);
  await sendMail(email, `${code} is your VVSBOARDS sign-in code`,
    `Your sign-in code is ${code}\n\nIt works once, for ${CODE_MINUTES} minutes. If you didn't ask for it, ignore this email.`);
}

export async function verifyCode(rawEmail, code, ip, res) {
  const email = cleanEmail(rawEmail);
  if (!await limit(`verify-ip:${ip}`, 30, 15)) throw new UserError('Too many tries. Wait 15 minutes, then try again.', 429);
  const bad = new UserError('That code is wrong or has expired. Check it, or ask for a new one.', 400);
  const row = await one('UPDATE login_codes SET attempts = attempts + 1 WHERE email = ? AND expires > ? AND attempts < ? RETURNING hash', email, Date.now(), MAX_TRIES);
  const role = row && await roleOf(email);
  if (!role) throw bad;
  const given = sha(await getSecret() + email + String(code ?? '').replace(/\D/g, ''));
  if (!crypto.timingSafeEqual(Buffer.from(given), Buffer.from(row.hash))) throw bad;
  if (!(await run('DELETE FROM login_codes WHERE email = ? AND hash = ?', email, row.hash)).changes) throw bad; // used already
  await run('DELETE FROM sessions WHERE expires < ?', Date.now());
  const token = crypto.randomBytes(32).toString('base64url');
  await run('INSERT INTO sessions VALUES (?, ?, ?)', sha(token), email, Date.now() + SESSION_DAYS * 864e5);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: config.production, path: '/', maxAge: SESSION_DAYS * 864e5 });
  return { email, role };
}

const readToken = req => (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);

export async function currentUser(req) {
  const token = readToken(req);
  const s = token && await one('SELECT email FROM sessions WHERE hash = ? AND expires > ?', sha(token), Date.now());
  const role = s && await roleOf(s.email);
  return role ? { email: s.email, role } : null;
}

export async function signOut(req, res) {
  const token = readToken(req);
  if (token) await run('DELETE FROM sessions WHERE hash = ?', sha(token));
  res.clearCookie(COOKIE, { path: '/', secure: config.production, httpOnly: true, sameSite: 'lax' });
}

export const requireTeam = async (req, res, next) => {
  req.user = await currentUser(req);
  if (!req.user) return next(new UserError('Sign in to continue.', 401));
  next();
};
export const requireOwner = (req, res, next) =>
  next(req.user?.role === 'owner' ? undefined : new UserError('Only an owner can do that.', 403));
