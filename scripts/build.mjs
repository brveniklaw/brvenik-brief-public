// Builds the Brvenik Brief as a static site in dist/.
// Content comes from the WordPress site's public REST API at build time
// (or from a local folder of JSON when BRIEF_CONTENT_DIR is set), and every
// image it uses is copied into dist/ so the pages don't load images from WordPress.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import https from 'node:https';
import { buildSite } from '../site/render.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'dist');
const cfg = JSON.parse(await fs.readFile(path.join(ROOT, 'site/config.json'), 'utf8'));
const ICONS = JSON.parse(await fs.readFile(path.join(ROOT, 'site/icons.json'), 'utf8'));
const SRC = cfg.source.replace(/\/$/, '');
const LOCAL = process.env.BRIEF_CONTENT_DIR;
const NOINDEX = process.env.BRIEF_INDEXABLE !== '1';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
// HTTP/1.1 requests with retries (the WordPress host rejects some HTTP/2 streams).
function httpGet(u, tries = 4) {
  return new Promise((resolve, reject) => {
    const req = https.get(u, { headers: { 'User-Agent': UA, 'Accept': 'text/html,application/json,image/avif,image/webp,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9' }, timeout: 30000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume(); return resolve(httpGet(new URL(res.headers.location, u).href, tries));
      }
      const chunks = []; res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ ok: res.statusCode < 300, status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  }).catch(async (e) => {
    if (tries <= 1) throw e;
    await new Promise(r => setTimeout(r, 1500));
    return httpGet(u, tries - 1);
  });
}

// ---------- fetch content ----------
async function api(endpoint, query = '') {
  if (LOCAL) {
    try { return JSON.parse(await fs.readFile(path.join(LOCAL, endpoint + '.json'), 'utf8')); } catch { return []; }
  }
  let page = 1, all = [];
  for (;;) {
    const r = await httpGet(`${SRC}/wp-json/wp/v2/${endpoint}?per_page=100&page=${page}${query}`);
    if (!r.ok) { if (page === 1) console.warn(`[warn] ${endpoint}: HTTP ${r.status}`); break; }
    all = all.concat(JSON.parse(r.body.toString('utf8')));
    const pages = Number(r.headers['x-wp-totalpages'] || 1);
    if (page >= pages) break;
    page++;
  }
  return all;
}

let rawPosts = [], rawPages = [], cats = [], tags = [], rawComments = [];
try {
  [rawPosts, rawPages, cats, tags, rawComments] = await Promise.all([
    api('posts', '&_embed=author,wp:featuredmedia'),
    api('pages', '&_embed=author,wp:featuredmedia'),
    api('categories'),
    api('tags'),
    api('comments'),
  ]);
} catch (e) { console.warn('[warn] could not read WordPress during the build:', e.message); }

if (!rawPosts.length) {
  if (LOCAL) throw new Error('No posts found in ' + LOCAL);
  // The WordPress host refuses Vercel's build servers. Publish the live preview
  // instead: the same pages, drawn in the reader's browser from the WordPress API.
  await fs.rm(OUT, { recursive: true, force: true });
  await fs.cp(path.join(ROOT, 'site/assets'), path.join(OUT, 'assets'), { recursive: true });
  for (const f of ['render.mjs', 'config.json', 'icons.json']) await fs.copyFile(path.join(ROOT, 'site', f), path.join(OUT, 'assets', f));
  const shell = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${cfg.name} – ${cfg.tagline}</title><meta name="robots" content="noindex,nofollow">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Oswald:wght@400;500;700&family=PT+Serif:wght@400;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/style.css"><script>try{if(localStorage.getItem('bb-dark')==='1')document.documentElement.classList.add('dark')}catch(e){}</script></head>
<body><div class="site-header"><div class="wrap brand"><div class="logo"><a href="/">${cfg.name}</a></div><div class="tagline">${cfg.tagline}</div></div></div><p class="wrap empty" id="bb-status" style="padding:40px 15px">Loading the Brief…</p><script type="module" src="/assets/app.mjs"></script></body></html>`;
  await fs.writeFile(path.join(OUT, 'index.html'), shell);
  await fs.writeFile(path.join(OUT, '404.html'), shell);
  await fs.writeFile(path.join(OUT, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  await fs.writeFile(path.join(OUT, 'build-report.json'), JSON.stringify({ built_at: new Date().toISOString(), mode: 'live-preview', reason: 'WordPress could not be read from the build server' }, null, 2));
  console.log('Built the live preview (WordPress could not be read during the build).');
  process.exit(0);
}
let homeHtml = '';
if (!LOCAL) { try { homeHtml = (await httpGet(SRC + '/')).body.toString('utf8'); } catch {} }
else { try { homeHtml = await fs.readFile(path.join(LOCAL, 'home.html'), 'utf8'); } catch {} }

const { files, uploads, mc, posts, pages, comments } = buildSite({ cfg, ICONS, rawPosts, rawPages, cats, tags, rawComments, homeHtml, NOINDEX });

// ---------- write ----------
await fs.rm(OUT, { recursive: true, force: true });
for (const [rel, html] of files) {
  const dest = path.join(OUT, rel);
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.writeFile(dest, html);
}
await fs.cp(path.join(ROOT, 'site/assets'), path.join(OUT, 'assets'), { recursive: true });

// Copy images
const failed = [];
const list = [...uploads];
async function grab(p) {
  const dest = path.join(OUT, decodeURI(p));
  try {
    if (LOCAL) { await fs.mkdir(path.dirname(dest), { recursive: true }); await fs.writeFile(dest, ''); return; }
    const r = await httpGet(SRC + p);
    if (!r.ok) throw new Error(String(r.status));
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, r.body);
  } catch (e) { failed.push(p + ' ' + e.message); }
}
for (let i = 0; i < list.length; i += 4) await Promise.all(list.slice(i, i + 4).map(grab));

const report = { built_at: new Date().toISOString(), posts: posts.length, pages: pages.length, categories: cats.length, tags: tags.length, comments: comments.length, images: list.length - failed.length, images_failed: failed, mailchimp_form: !!mc, html_files: files.size };
await fs.writeFile(path.join(OUT, 'build-report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
if (failed.length > list.length / 2) throw new Error('More than half the images failed to copy; stopping.');
