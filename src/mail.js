import { config } from './config.js';
import { one } from './db.js';

// Replies go to the contact email from Shop settings, since the sending address may have no inbox.
async function getReplyTo() {
  const saved = await one(`SELECT value FROM settings WHERE key = 'contactEmail'`);
  return saved ? JSON.parse(saved.value) : 'nineadvise@gmail.com';
}

export async function sendMail(to, { subject, text, html }, replyTo) {
  if (!config.resendKey) { console.log(`\n[email not set up] To: ${to}\n${subject}\n${text}\n`); return; }
  try {
    replyTo ||= await getReplyTo();
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${config.resendKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: config.mailFrom, to: [].concat(to), subject, text, html, reply_to: replyTo }),
    });
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  } catch (err) { console.error(`Email was not sent: ${err.message}\nTo: ${to}\n${subject}`); } // the subject holds the sign-in code, so the owner can still get in
}
