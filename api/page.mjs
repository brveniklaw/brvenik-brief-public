// Serves every public page of the Brief, drawn from the newsroom's published stories.
import { dataClient } from '../lib/data.mjs';
import { renderAll, compose, cfg } from '../lib/site.mjs';
import { shellHtml } from '../lib/shell.mjs';

let cache = null; // { t, files }
const TTL = 20_000;

const TYPES = { html: 'text/html; charset=utf-8', json: 'application/json; charset=utf-8', txt: 'text/plain; charset=utf-8', xml: 'application/xml; charset=utf-8' };

export async function GET(request) {
  const u = new URL(request.url);
  let p = (u.searchParams.get('p') ?? u.pathname).replace(/^\/+/, '');
  try { p = decodeURIComponent(p); } catch {}
  if (p.startsWith('api/page')) p = '';
  if (p === '__newsroom.json') return siteData(request);
  if (p === '' || p.endsWith('/')) p += 'index.html';
  else if (!/\.[a-z0-9]+$/i.test(p)) p += '/index.html';
  const fresh = u.searchParams.has('fresh');
  try {
    if (!cache || fresh || Date.now() - cache.t > TTL) {
      const snap = await dataClient(request).call('snapshot', { publishedOnly: true });
      // Until the WordPress stories are copied in, readers get the live preview (WordPress + newsroom stories, drawn in the browser).
      if (!snap.settings?.wp?.importedAt) cache = { t: Date.now(), empty: true };
      else cache = { t: Date.now(), files: renderAll(snap, { NOINDEX: process.env.BRIEF_INDEXABLE !== '1' }).files };
    }
  } catch (e) {
    console.error('page data', e);
    if (!cache) return new Response(shellHtml(cfg), { status: 200, headers: { 'content-type': TYPES.html, 'cache-control': 'no-store' } });
  }
  if (cache.empty) return new Response(shellHtml(cfg), { headers: { 'content-type': TYPES.html, 'cache-control': 'no-store' } });
  const body = cache.files.get(p);
  const ext = (p.match(/\.([a-z0-9]+)$/i) || [])[1] || 'html';
  const headers = { 'content-type': TYPES[ext] || TYPES.html, 'cache-control': 'public, max-age=0, s-maxage=20, stale-while-revalidate=300' };
  if (body == null) return new Response(cache.files.get('404.html'), { status: 404, headers: { ...headers, 'content-type': TYPES.html } });
  return new Response(body, { headers });
}

// Newsroom stories and settings for the live preview, which merges them with WordPress in the browser.
async function siteData(request) {
  const snap = await dataClient(request).call('snapshot', { publishedOnly: true });
  const c = compose(snap);
  return new Response(JSON.stringify({ rawPosts: c.rawPosts, cats: c.cats, tags: c.tags, extra: { promos: c.settings.promos, site: { ...c.settings.site, askEnabled: c.settings.site.askEnabled && c.settings.aiStatus?.ok !== false }, desks: c.settings.desks } }),
    { headers: { 'content-type': TYPES.json, 'cache-control': 'public, max-age=0, s-maxage=20, stale-while-revalidate=120' } });
}
