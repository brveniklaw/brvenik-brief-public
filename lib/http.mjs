export const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
const hits = new Map();
// Small per-address limiter for public endpoints (per server instance).
export function limited(request, key, max, windowMs) {
  const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
  const k = `${key}:${ip}`; const t = Date.now();
  const list = (hits.get(k) || []).filter((x) => t - x < windowMs);
  list.push(t); hits.set(k, list);
  return list.length > max;
}
// The newsroom works only on Vercel's protected addresses (team sign-in), never on a public custom domain.
export function newsroomAllowed(request) {
  const host = (request.headers.get('x-forwarded-host') || request.headers.get('host') || '').toLowerCase();
  return host.endsWith('.vercel.app') || host.startsWith('localhost') || process.env.BRIEF_DATA_FILE;
}
