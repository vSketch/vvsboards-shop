// All data comes through here. In the offline preview it's answered in the browser instead of by the server.
export const PREVIEW = document.documentElement.hasAttribute('data-preview');
const mock = PREVIEW ? await import('./preview-api.js') : null;

export async function api(method, path, body) {
  if (mock) return mock.handle(method, path, body);
  const file = body instanceof Blob;
  let res;
  try {
    res = await fetch('/api' + path, { method, headers: body ? { 'content-type': file ? body.type : 'application/json' } : {}, body: file ? body : body && JSON.stringify(body) });
  } catch { throw new Error('No connection. Check your internet and try again.'); }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(data?.error || 'Something broke. Try again.'), { status: res.status });
  return data;
}
// Pages use normal addresses on the real site and #names in the preview.
export const link = path => PREVIEW ? '#' + (path === '/' ? 'home' : path.slice(1).replaceAll('/', '--')) : path;
export const currentPath = () => {
  if (!PREVIEW) return location.pathname.replace(/(.)\/$/, '$1');
  const h = location.hash.slice(1);
  return !h || h === 'home' ? '/' : '/' + h.replaceAll('--', '/');
};
export const asset = p => PREVIEW && p.startsWith('/') ? p.slice(1) : p;
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const money = c => (c / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: c % 100 ? 2 : 0 });
