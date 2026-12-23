// Live preview: draws the Brief in the reader's browser from the WordPress API.
// Used only when the build could not read WordPress itself.
import { buildSite } from './render.mjs';

const box = document.getElementById('bb-status');
const say = (t) => { if (box) box.textContent = t; };
try {
  const [cfg, ICONS] = await Promise.all([fetch('/assets/config.json').then(r => r.json()), fetch('/assets/icons.json').then(r => r.json())]);
  const API = cfg.source.replace(/\/$/, '') + '/wp-json/wp/v2/';
  async function all(ep, q = '') {
    const key = 'bb:' + ep;
    try { const c = JSON.parse(sessionStorage.getItem(key) || 'null'); if (c && Date.now() - c.t < 600000) return c.d; } catch (e) {}
    let page = 1, out = [];
    for (;;) {
      const r = await fetch(`${API}${ep}?per_page=100&page=${page}${q}`);
      if (!r.ok) break;
      out = out.concat(await r.json());
      const n = Number(r.headers.get('x-wp-totalpages') || 1);
      if (page >= n) break;
      page++;
    }
    try { sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), d: out })); } catch (e) {}
    return out;
  }
  const [rawPosts, rawPages, cats, tags, rawComments] = await Promise.all([
    all('posts', '&_embed=author,wp:featuredmedia'), all('pages', '&_embed=author,wp:featuredmedia'),
    all('categories'), all('tags'), all('comments'),
  ]);
  if (!rawPosts.length) throw new Error('no posts');
  const { files } = buildSite({ cfg, ICONS, rawPosts, rawPages, cats, tags, rawComments, localImages: false, scriptTag: false, NOINDEX: true });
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
  say('The posts could not be loaded from brvenikbrief.com right now. Please refresh to try again.');
  console.error(e);
}
