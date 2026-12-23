// Live preview: draws the Brief in the reader's browser from the WordPress API.
// Used only when the build could not read WordPress itself.
// bb_origin keeps each preview address's requests apart in the host's page cache,
// which otherwise replays another address's permission header.
import { buildSite } from './render.mjs';

const box = document.getElementById('bb-status');
const say = (t) => { if (box) box.textContent = t; };
try {
  const [cfg, ICONS] = await Promise.all([fetch('/assets/config.json').then(r => r.json()), fetch('/assets/icons.json').then(r => r.json())]);
  const API = cfg.source.replace(/\/$/, '') + '/wp-json/wp/v2/';
  async function all(ep, q = '') {
    const key = 'bb:' + ep;
    try { const c = JSON.parse(localStorage.getItem(key) || 'null'); if (c && Date.now() - c.t < 600000) return c.d; } catch (e) {}
    let page = 1, out = [];
    for (;;) {
      let r;
      for (let t = 0; t < 3; t++) {
        try { r = await fetch(`${API}${ep}?per_page=100&page=${page}${q}&bb_origin=${encodeURIComponent(location.host)}`, { credentials: 'omit' }); if (r.ok) break; } catch (e) { r = null; }
        await new Promise(ok => setTimeout(ok, 800 * (t + 1)));
      }
      if (!r || !r.ok) { if (page === 1 && ep === 'posts') throw new Error('posts request failed' + (r ? ' (' + r.status + ')' : '')); break; }
      out = out.concat(await r.json());
      const n = Number(r.headers.get('x-wp-totalpages') || 1);
      if (page >= n) break;
      page++;
    }
    try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), d: out })); } catch (e) {}
    return out;
  }
  const soft = (pr) => pr.catch(() => []);
  const rawPosts = await all('posts', '&_embed=author,wp:featuredmedia');
  const [rawPages, cats, tags, rawComments] = await Promise.all([
    soft(all('pages', '&_embed=author,wp:featuredmedia')), soft(all('categories')), soft(all('tags')), soft(all('comments')),
  ]);
  if (!rawPosts.length) throw new Error('no posts');
  // Stories written in the newsroom, merged in by category name.
  let extra = {};
  try {
    const nr = await fetch('/__newsroom.json').then((r) => r.ok ? r.json() : null);
    if (nr) {
      const wpBySlug = new Map(cats.map((c) => [c.slug, c])), nrById = new Map(nr.cats.map((c) => [c.id, c]));
      for (const c of nr.cats) if (!wpBySlug.has(c.slug)) { cats.push(c); wpBySlug.set(c.slug, c); }
      const tagBySlug = new Map(tags.map((t) => [t.slug, t])), nrTag = new Map(nr.tags.map((t) => [t.id, t]));
      for (const t of nr.tags) if (!tagBySlug.has(t.slug)) { tags.push(t); tagBySlug.set(t.slug, t); }
      for (const p of nr.rawPosts) {
        p.categories = p.categories.map((id) => wpBySlug.get(nrById.get(id)?.slug)?.id).filter(Boolean);
        p.tags = p.tags.map((id) => tagBySlug.get(nrTag.get(id)?.slug)?.id).filter(Boolean);
        if (!rawPosts.some((w) => w.slug === p.slug)) rawPosts.push(p);
      }
      extra = nr.extra;
    }
  } catch (e) { console.warn('newsroom stories not loaded', e); }
  const { files } = buildSite({ cfg, ICONS, rawPosts, rawPages, cats, tags, rawComments, localImages: false, scriptTag: false, NOINDEX: true, extra });
  window.__BB_SEARCH = JSON.parse(files.get('search.json'));
  let p = decodeURI(location.pathname);
  if (!p.endsWith('/') && !/\.[a-z0-9]+$/i.test(p)) p += '/';
  const html = files.get(p.replace(/^\//, '') + 'index.html') || files.get('404.html');
  const doc = new DOMParser().parseFromString(html, 'text/html');
  document.title = doc.title;
  document.body.replaceWith(doc.body);
  const s = document.createElement('script'); s.src = '/assets/site.js'; document.body.appendChild(s);
  if (location.hash) { const t = document.getElementById(location.hash.slice(1)); if (t) t.scrollIntoView(); }
} catch (e) {
  say('The posts could not be loaded from brvenikbrief.com right now. Please refresh to try again. (' + (e && e.message || e) + ')');
  console.error(e);
}
