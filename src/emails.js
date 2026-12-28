// The emails the shop sends. Each one returns { subject, text, html }.
// Email apps ignore most modern CSS, so the layout is tables with inline styles, and pictures are PNG or JPG.
import { config } from './config.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const money = c => `$${(c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const orderNumber = id => `VVS-${1000 + Number(id)}`;

const FONT = `font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;`;
const INK = '#111111', SOFT = '#5c605a', LINE = '#dfe1dc', CLOUD = '#eceeea';
const url = p => /^https?:/.test(p) ? p : config.siteUrl + p;

const row = (inner, pad = '0 40px') => `<tr><td class="px" style="padding:${pad};${FONT}color:${INK};">${inner}</td></tr>`;
const heading = (title, sub) => row(`<h1 style="margin:0;font-size:30px;line-height:36px;font-weight:700;letter-spacing:-.6px;">${esc(title)}</h1><p style="margin:12px 0 0;font-size:16px;line-height:25px;color:${SOFT};">${esc(sub)}</p>`, '40px 40px 0');
const button = (label, href) => row(`<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${INK}" style="background:${INK};"><a href="${esc(href)}" style="display:inline-block;padding:15px 28px;${FONT}font-size:16px;line-height:20px;font-weight:700;color:#ffffff;text-decoration:none;">${esc(label)}</a></td></tr></table>`, '28px 40px 0');
const rule = pad => row(`<div style="border-top:1px solid ${LINE};font-size:0;line-height:0;">&nbsp;</div>`, pad);

function layout({ preheader, body, foot }) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>VVSBOARDS</title>
<style>@media (max-width:600px){.px{padding-left:22px!important;padding-right:22px!important}.half{display:block!important;width:100%!important;padding:0 0 22px!important}}</style></head>
<body style="margin:0;padding:0;background:${CLOUD};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${CLOUD}"><tr><td align="center" style="padding:24px 12px 40px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:600px;background:#ffffff;">
<tr><td bgcolor="${INK}" align="left" class="px" style="background:${INK};padding:26px 40px;"><a href="${esc(config.siteUrl)}" style="text-decoration:none;"><img src="${esc(url('/images/email/logo.png'))}" width="190" height="18" alt="vvsboards" style="display:block;border:0;${FONT}font-size:20px;font-weight:700;color:#ffffff;"></a></td></tr>
${body}
${rule('36px 40px 0')}
${row(`<p style="margin:0;font-size:13px;line-height:21px;color:${SOFT};">${foot}</p>`, '20px 40px 36px')}
</table></td></tr></table></body></html>`;
}

function thumb(i) {
  const src = i.image || (i.art && `/images/email/${encodeURIComponent(i.art)}.jpg`);
  return src ? `<img src="${esc(url(src))}" width="76" alt="" style="display:block;width:76px;height:auto;border:0;background:${CLOUD};">` : '';
}
const items = o => row(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${o.items.map(i => `<tr>
<td width="76" valign="top" style="padding:16px 0;border-top:1px solid ${LINE};">${thumb(i)}</td>
<td valign="middle" style="padding:16px 12px 16px 18px;border-top:1px solid ${LINE};${FONT}font-size:15px;line-height:22px;color:${INK};"><b>${esc(i.name)}</b><br><span style="color:${SOFT};">Size ${esc(i.size)}<br>Quantity ${i.qty}</span></td>
<td valign="middle" align="right" style="padding:16px 0;border-top:1px solid ${LINE};${FONT}font-size:15px;line-height:22px;color:${INK};white-space:nowrap;">${money(i.price * i.qty)}</td></tr>`).join('')}</table>`, '32px 40px 0');

const sums = o => [['Subtotal', money(o.subtotal)], ['Shipping', o.shipping ? money(o.shipping) : 'Free'], ...(o.tax ? [['Tax', money(o.tax)]] : [])];
const totals = o => row(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid ${LINE};">${[...sums(o), ['Total', money(o.total)]].map(([a, b], n, l) => {
  const last = n === l.length - 1, s = `padding:${n ? 4 : 16}px 0 ${last ? 0 : 4}px;${last ? 'padding-top:12px;' : ''}${FONT}font-size:${last ? 18 : 15}px;line-height:24px;color:${last ? INK : SOFT};font-weight:${last ? 700 : 400};`;
  return `<tr><td style="${s}">${a}</td><td align="right" style="${s}">${b}</td></tr>`;
}).join('')}</table>`);

const lines = o => { const a = o.address; return [o.name, a?.line1, a?.line2, a && [[a.city, a.state].filter(Boolean).join(', '), a.postal_code].filter(Boolean).join(' '), a?.country].filter(Boolean); };
const day = o => new Date(o.createdAt.replace(' ', 'T') + 'Z').toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/New_York' });
const facts = cols => row(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${cols.filter(c => c[1]).map(([h, v]) => `<td class="half" width="50%" valign="top" style="padding:0 16px 0 0;${FONT}font-size:15px;line-height:23px;color:${INK};"><b>${h}</b><br><span style="color:${SOFT};">${v}</span></td>`).join('')}</tr></table>`, '32px 40px 0');
const practice = o => o.test ? row(`<p style="margin:0;padding:12px 16px;background:${CLOUD};font-size:14px;line-height:21px;">This is a practice order. No money moved.</p>`, '24px 40px 0') : '';

const tag = o => o.test ? '[TEST] ' : '';
const help = 'Questions about your order? Reply to this email and we\'ll help.';
const plainItems = o => o.items.map(i => `${i.qty} x ${i.name}, size ${i.size}: ${money(i.price * i.qty)}`).join('\n');
const plainTotals = o => [...sums(o), ['Total', money(o.total)]].map(([a, b]) => `${a}: ${b}`).join('\n');
const first = o => String(o.name || '').trim().split(/\s+/)[0].slice(0, 40);

export function confirmation(o) {
  const no = orderNumber(o.id), link = `${config.siteUrl}/order/${o.token}`, to = lines(o);
  const title = first(o) ? `Thanks, ${first(o)}. Your order is confirmed.` : 'Thanks. Your order is confirmed.';
  const next = 'We\'re getting it ready now. You\'ll get another email when it ships.';
  return {
    subject: `${tag(o)}Order confirmed: ${no}`,
    text: `${title}\n${next}\n\nOrder ${no}, ${day(o)}${o.test ? '\nThis is a practice order. No money moved.' : ''}\n\n${plainItems(o)}\n\n${plainTotals(o)}${to.length ? `\n\nShipping to\n${to.join('\n')}` : ''}\n\nView your order: ${link}\n\n${help}\n\nVVSBOARDS\n${config.siteUrl}`,
    html: layout({ preheader: `${no}, ${money(o.total)}. ${next}`, foot: `${help}<br><a href="${esc(config.siteUrl)}/policies" style="color:${SOFT};">Shipping and returns</a>`,
      body: heading(title, next) + practice(o) + facts([['Order number', no], ['Order date', day(o)]]) + items(o) + totals(o) + facts([['Shipping to', to.map(esc).join('<br>')], ['Confirmation sent to', esc(o.email)]]) + button('View your order', link) }),
  };
}

// Links only for formats that belong to one carrier. Anything else is shown as typed.
export function trackingLink(t) {
  if (/^https:\/\/\S+$/i.test(t)) return t;
  const n = t.replace(/\s/g, '');
  if (/^1Z[0-9A-Z]{16}$/i.test(n)) return `https://www.ups.com/track?tracknum=${n}`;
  if (/^9[1-5]\d{18,20}$/.test(n)) return `https://tools.usps.com/go/TrackConfirmAction?tLabels=${n}`;
  return '';
}
export function shipped(o) {
  const no = orderNumber(o.id), page = `${config.siteUrl}/order/${o.token}`, track = trackingLink(o.tracking || ''), to = lines(o);
  const title = 'Your order is on its way.', sub = `${no} has shipped.${o.tracking ? '' : ' There\'s no tracking number for this one.'}`;
  const shown = o.tracking && !/^https:/i.test(o.tracking) ? o.tracking : '';
  return {
    subject: `${tag(o)}Order shipped: ${no}`,
    text: `${title}\n${sub}${o.tracking ? `\n\nTracking: ${o.tracking}${track && track !== o.tracking ? `\n${track}` : ''}` : ''}\n\n${o.items.map(i => `${i.qty} x ${i.name}, size ${i.size}`).join('\n')}${to.length ? `\n\nShipping to\n${to.join('\n')}` : ''}\n\nView your order: ${page}\n\n${help}\n\nVVSBOARDS\n${config.siteUrl}`,
    html: layout({ preheader: shown ? `Tracking number ${shown}` : sub, foot: help,
      body: heading(title, sub) + practice(o) + facts([['Tracking number', esc(shown)], ['Shipping to', to.map(esc).join('<br>')]]) + button(track ? 'Track your package' : 'View your order', track || page) + items(o) }),
  };
}

export function newOrder(o) {
  const no = orderNumber(o.id), to = lines(o), n = o.items.reduce((s, i) => s + i.qty, 0);
  const sub = `${n} ${n === 1 ? 'item' : 'items'} to pack${o.name ? ` for ${o.name}` : ''}.`;
  return {
    subject: `${tag(o)}New order ${no}: ${money(o.total)}`,
    text: `New order ${no}\n${sub}${o.test ? '\nThis is a practice order. No money moved.' : ''}\n\n${plainItems(o)}\n\n${plainTotals(o)}\n\nShip to\n${to.join('\n')}\n${o.email || ''}\n\nOpen orders: ${config.siteUrl}/admin/orders`,
    html: layout({ preheader: `${money(o.total)}. ${sub}`, foot: `Reply to this email to write to the customer. When it's packed, add the tracking number in Orders and they'll get an email.`,
      body: heading(`New order: ${money(o.total)}`, sub) + practice(o) + facts([['Order number', no], ['Order date', day(o)]]) + button('Open orders', `${config.siteUrl}/admin/orders`) + items(o) + totals(o) + facts([['Ship to', to.map(esc).join('<br>')], ['Customer email', esc(o.email)]]) }),
  };
}

export function signInCode(code, minutes) {
  const note = `It works once, for ${minutes} minutes. If you didn't ask for it, ignore this email.`;
  return {
    subject: `${code} is your VVSBOARDS sign-in code`,
    text: `Your sign-in code is ${code}\n\n${note}`,
    html: layout({ preheader: note, foot: 'Sent because someone entered this email on the VVSBOARDS sign-in page.',
      body: heading('Your sign-in code', note) + row(`<p style="margin:0;padding:22px 0;background:${CLOUD};text-align:center;font-size:38px;line-height:44px;font-weight:700;letter-spacing:8px;">${code}</p>`, '28px 40px 0') }),
  };
}
