// Builds the Brvenik Brief as a static site in dist/.
// Content comes from the WordPress site's public REST API at build time
// (or from a local folder of JSON when BRIEF_CONTENT_DIR is set), and every
// image it uses is copied into dist/ so the pages don't load images from WordPress.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import https from 'node:https';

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

const [rawPosts, rawPages, cats, tags, rawComments] = await Promise.all([
  api('posts', '&_embed=author,wp:featuredmedia'),
  api('pages', '&_embed=author,wp:featuredmedia'),
  api('categories'),
  api('tags'),
  api('comments'),
]);
if (!rawPosts.length) throw new Error('No posts came back from WordPress; stopping so a blank site is never published.');

let homeHtml = '';
if (!LOCAL) { try { homeHtml = (await httpGet(SRC + '/')).body.toString('utf8'); } catch {} }
else { try { homeHtml = await fs.readFile(path.join(LOCAL, 'home.html'), 'utf8'); } catch {} }

// ---------- normalise ----------
const uploadRe = /https?:\/\/(?:www\.)?brvenikbrief\.com(\/wp-content\/uploads\/[^"'\s)<>,]+)/g;
const uploads = new Set();
function fixText(s) {
  if (!s) return s || '';
  for (const [a, b] of cfg.textFixes) s = s.split(a).join(b);
  return s;
}
function localise(html) {
  if (!html) return '';
  html = html.replace(uploadRe, (m, p) => { uploads.add(p.split('?')[0]); return p.split('?')[0]; });
  html = html.replace(/https?:\/\/(?:www\.)?brvenikbrief\.com\/author\/brveniklawaol-com\//g, '/author/andrea-brvenik/');
  html = html.replace(/(href=["'])https?:\/\/(?:www\.)?brvenikbrief\.com\//g, '$1/');
  return html;
}
function stripShare(html) {
  // AddToAny buttons are added to the post body by a plugin; the page draws its own share row.
  return html.replace(/<div class="addtoany_share_save_container[\s\S]*?<\/div>\s*<\/div>/g, '')
             .replace(/<div class="a2a_kit[\s\S]*?<\/div>/g, '');
}
function author(p) {
  const a = p._embedded?.author?.[0];
  const slug = a?.slug || '';
  if (cfg.authors[slug]) return cfg.authors[slug];
  if (a?.name && !a.name.includes('@')) return { name: a.name, slug };
  return { name: 'Andrea Brvenik', slug: 'andrea-brvenik' };
}
function featured(p) {
  const fm = p._embedded?.['wp:featuredmedia']?.[0];
  if (!fm?.source_url) return null;
  const pick = (k) => fm.media_details?.sizes?.[k]?.source_url;
  const fix = (u) => u ? localise(u) : null;
  return { full: fix(fm.source_url), medium: fix(pick('medium_large') || pick('large') || fm.source_url), thumb: fix(pick('medium') || pick('thumbnail') || fm.source_url), alt: fm.alt_text || '' };
}
const catById = new Map(cats.map(c => [c.id, c]));
const tagById = new Map(tags.map(t => [t.id, t]));
const plain = (h) => String(h || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const attr = (s) => plain(s).replace(/"/g, '&quot;');

const posts = rawPosts.filter(p => p.status === undefined || p.status === 'publish').map(p => ({
  id: p.id, slug: p.slug, date: new Date(p.date), dateRaw: p.date,
  title: fixText(p.title?.rendered || ''),
  excerpt: fixText(localise(p.excerpt?.rendered || '')),
  content: fixText(localise(stripShare(p.content?.rendered || ''))),
  cats: (p.categories || []).map(id => catById.get(id)).filter(Boolean),
  tags: (p.tags || []).map(id => tagById.get(id)).filter(Boolean),
  author: author(p), img: featured(p),
})).sort((a, b) => b.date - a.date);
const pages = rawPages.map(p => ({ slug: p.slug, title: fixText(p.title?.rendered || ''), content: fixText(localise(stripShare(p.content?.rendered || ''))), img: featured(p) }));
const bySlug = new Map(posts.map(p => [p.slug, p]));
const comments = rawComments.map(c => ({ post: c.post, name: c.author_name, date: new Date(c.date), html: c.content?.rendered || '' }));

// Mailchimp signup form, taken from the live site's own form when it is there.
let mc = null;
{
  const m = homeHtml.match(/<form[^>]+action="(https:\/\/[a-z0-9.-]*list-manage\.com\/subscribe\/post[^"]*)"[\s\S]*?<\/form>/i);
  if (m) {
    const bot = m[0].match(/name="(b_[a-z0-9_]+)"/i);
    mc = { action: m[1].replace(/&amp;/g, '&'), bot: bot ? bot[1] : null };
  }
}

// ---------- helpers ----------
const fmt = (d) => d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
const ymd = (d) => [d.getUTCFullYear(), String(d.getUTCMonth() + 1).padStart(2, '0'), String(d.getUTCDate()).padStart(2, '0')];
const dayUrl = (d) => '/' + ymd(d).join('/') + '/';
const url = (p) => `/${p.slug}/`;
const get = (s) => bySlug.get(s);
const pickList = (slugs) => (slugs || []).map(get).filter(Boolean);
const inCat = (slug) => posts.filter(p => p.cats.some(c => c.slug === slug));
const primaryCat = (p) => p.cats.find(c => c.slug !== 'uncategorized') || p.cats[0];
const icon = (name, size = 14) => name === 'linkedin'
  ? `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><text x="3" y="18" font-family="Arial,sans-serif" font-weight="700" font-size="15" fill="currentColor">in</text></svg>`
  : `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path fill="currentColor" d="${ICONS[name]}"/></svg>`;
const socials = () => `<ul class="socials">${cfg.social.map(s => `<li><a href="${s.href}" target="_blank" rel="noopener" aria-label="${s.name}" style="background:${s.color}">${icon(s.icon)}</a></li>`).join('')}</ul>`;
const meta = (p) => `<div class="meta"><a href="/author/${p.author.slug}/">${p.author.name}</a><span class="sep"></span><a href="${dayUrl(p.date)}"><time datetime="${p.dateRaw}">${fmt(p.date)}</time></a></div>`;
const excerpt = (p, words = 32) => { const w = plain(p.excerpt).replace(/\[…\]|\[&hellip;\]|…$/g, '').split(' '); return w.slice(0, words).join(' ') + (w.length > words ? '…' : ''); };
const imgTag = (p, size = 'medium', cls = '') => p.img ? `<img class="${cls}" src="${p.img[size]}" alt="${attr(p.img.alt || p.title)}" loading="lazy">` : `<div class="noimg ${cls}"></div>`;

function card(p, opts = {}) {
  const { size = 'medium', ex = false, overlay = false, h = 'h3', cls = '' } = opts;
  if (overlay) return `<article class="card overlay ${cls}"><a class="thumb" href="${url(p)}">${imgTag(p, size)}</a><div class="body">${opts.cat && primaryCat(p) ? `<a class="pill" href="/category/${primaryCat(p).slug}/">${primaryCat(p).name}</a>` : ''}<${h}><a href="${url(p)}">${p.title}</a></${h}>${meta(p)}${ex ? `<p>${excerpt(p, 24)}</p>` : ''}</div></article>`;
  return `<article class="card ${cls}">${opts.noimg ? '' : `<a class="thumb" href="${url(p)}">${imgTag(p, size)}</a>`}<div class="body"><${h}><a href="${url(p)}">${p.title}</a></${h}>${meta(p)}${ex ? `<p>${excerpt(p)}</p>` : ''}</div></article>`;
}
const section = (title, inner, cls = '') => `<section class="block ${cls}"><header class="block-head"><h2>${title}</h2></header>${inner}</section>`;

function subscribeForm() {
  if (mc) return `<form class="mc" action="${mc.action.replace(/&/g, "&amp;")}" method="post" target="_blank" novalidate>
    <label>Email Address <span>*</span><input type="email" name="EMAIL" required></label>
    <label>First Name<input type="text" name="FNAME"></label>
    <label>Phone Number<input type="tel" name="PHONE"></label>
    ${mc.bot ? `<div aria-hidden="true" style="position:absolute;left:-5000px"><input type="text" name="${mc.bot}" tabindex="-1" value=""></div>` : ''}
    <button type="submit" class="btn-red">Subscribe</button></form>`;
  return `<p><a class="btn-red" href="http://eepurl.com/4Xl7ZEO1DW" target="_blank" rel="noopener">Open the signup form</a></p>`;
}

function layout({ title, desc = cfg.tagline, body, active = '/' }) {
  const t = title ? `${plain(title)} – ${cfg.name}` : `${cfg.name} – ${cfg.tagline}`;
  const ticker = posts.slice(0, 10).map(p => `<a href="${url(p)}">${p.title}</a>`).join('');
  const beyond = inCat(cfg.home.beyondCategory).slice(0, 2);
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${t}</title><meta name="description" content="${attr(desc)}">${NOINDEX ? '<meta name="robots" content="noindex,nofollow">' : ''}
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Oswald:wght@400;500;700&family=PT+Serif:wght@400;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/style.css"><script>try{if(localStorage.getItem('bb-dark')==='1')document.documentElement.classList.add('dark')}catch(e){}</script></head>
<body><a class="skip" href="#content">Skip to the content</a>
<header class="site-header"><div class="wrap topbar"><div class="today" id="today"></div>${socials()}</div>
<div class="wrap brand"><div class="logo"><a href="/">${cfg.name}</a></div><div class="tagline">${cfg.tagline}</div></div>
<div class="wrap navrow"><button class="menu-btn" aria-label="Menu" data-menu>☰</button><nav aria-label="Horizontal"><ul>${cfg.nav.map(n => `<li><a class="${n.href === active ? 'on' : ''}" href="${n.href}">${n.label}</a></li>`).join('')}</ul></nav>
<div class="tools"><button class="mode" aria-label="Switch color mode" data-mode><span></span></button><button class="icon-btn" aria-label="Search" data-search><svg viewBox="0 0 24 24" width="20" height="20"><circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="2" fill="none"/><path d="M20 20l-4-4" stroke="currentColor" stroke-width="2"/></svg></button>
<button class="btn-red" data-subscribe><svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M2 5h20v14H2z" opacity=".0"/><path fill="currentColor" d="M2 6l10 7 10-7v12H2zM2 5h20L12 12z"/></svg> Subscribe</button></div></div></header>
<div class="wrap ticker"><span class="label">Top Stories ⚡</span><div class="track"><div class="run">${ticker}${ticker}</div></div></div>
<main id="content" class="wrap">${body}</main>
<footer class="site-footer"><div class="wrap">${beyond.length ? section('Beyond The Headlines', `<div class="grid-2">${beyond.map(p => card(p, { overlay: true, ex: true, cat: true })).join('')}</div><div class="center"><a class="btn-red" href="/category/${cfg.home.beyondCategory}/">Discover More →</a></div>`) : ''}
<div class="bottom"><p>Copyright © ${new Date().getUTCFullYear()} <a href="/">${cfg.name}.</a> All rights reserved.</p>${socials()}</div></div></footer>
<div class="modal" id="subscribe" hidden><div class="panel"><button class="close" data-close aria-label="Close">×</button><h2>Join Our Membership</h2>${subscribeForm()}</div></div>
<div class="modal" id="search" hidden><div class="panel"><button class="close" data-close aria-label="Close">×</button><label class="sr" for="q">Search for:</label><input id="q" type="search" placeholder="Search the Brief…" autocomplete="off"><ul id="results"></ul></div></div>
<script src="/assets/site.js" defer></script></body></html>`;
}

// ---------- pages ----------
const files = new Map();
const put = (p, html) => files.set(p.replace(/^\//, '') + (p.endsWith('/') ? 'index.html' : ''), html);

// Home
{
  const H = cfg.home;
  const slides = pickList(H.slider).length ? pickList(H.slider) : posts.slice(0, 4);
  const side = pickList(H.sideCards).length ? pickList(H.sideCards) : posts.slice(4, 6);
  const picks = pickList(H.editorsPick).length ? pickList(H.editorsPick) : posts.slice(0, 3);
  const tL = pickList(H.technology.left), tC = pickList(H.technology.center), tR = pickList(H.technology.right);
  const ideaF = get(H.ideas.feature) || posts[0], ideaL = pickList(H.ideas.list);
  const slider = `<div class="slider" data-slider>${slides.map((p, i) => `<article class="slide${i ? '' : ' on'}"><a class="thumb" href="${url(p)}">${imgTag(p, 'full')}</a><div class="box"><h2><a href="${url(p)}">${p.title}</a></h2>${meta(p)}<p>${excerpt(p, 26)}</p></div></article>`).join('')}<div class="arrows"><button aria-label="Previous Slide" data-prev>←</button><button aria-label="Next Slide" data-next>→</button></div></div>`;
  const body = `<div class="hero">${slider}<div class="side">${side.map(p => card(p, { overlay: true })).join('')}</div></div>
${section("Editor's Pick", `<div class="picks">${picks.map((p, i) => card(p, { ex: true, noimg: i > 0, cls: i ? '' : 'pick-main' })).join('')}</div>`)}
<div class="tech-row">${section('Technology', `<div class="tech"><div class="tech-left">${tL.map(p => card(p, { size: 'thumb', cls: 'mini' })).join('')}</div><div class="tech-center">${tC.map(p => card(p, { overlay: true, h: 'h2' })).join('')}</div></div>`, 'tech-block')}
<aside class="tabs-block"><div class="tabs"><a class="on">All</a></div>${tR.map(p => card(p, { size: 'thumb', cls: 'mini' })).join('')}</aside></div>
${section('Ideas and Innovation', `<div class="ideas">${card(ideaF, { overlay: true, ex: true, h: 'h2', size: 'full', cls: 'big' })}<div class="ideas-list">${ideaL.map(p => `<h3><a href="${url(p)}">${p.title}</a></h3>`).join('')}</div></div>`)}`;
  put('/', layout({ body }));
}

// Articles
posts.forEach((p, i) => {
  const cat = primaryCat(p);
  const prev = posts[i + 1], next = posts[i - 1];
  const more = posts.filter(x => x !== p).slice(0, 6);
  const pc = comments.filter(c => c.post === p.id);
  const share = encodeURIComponent(`${SRC}${url(p)}`), st = encodeURIComponent(plain(p.title));
  const body = `<nav class="crumbs" aria-label="Breadcrumbs"><a href="/">Home</a>${cat ? `<a href="/category/${cat.slug}/">${cat.name}</a>` : ''}<a href="${url(p)}">${p.title}</a></nav>
<article class="single">${p.img ? `<figure class="hero-img"><img src="${p.img.full}" alt="${attr(p.img.alt || p.title)}"></figure>` : ''}
${cat ? `<a class="pill" href="/category/${cat.slug}/">${cat.name}</a>` : ''}<h1>${p.title}</h1>${meta(p)}
<div class="entry">${p.content}</div>
<div class="share"><a href="https://www.facebook.com/sharer/sharer.php?u=${share}" target="_blank" rel="noopener">Facebook</a><a href="https://x.com/intent/post?url=${share}&text=${st}" target="_blank" rel="noopener">X</a><a href="https://www.linkedin.com/sharing/share-offsite/?url=${share}" target="_blank" rel="noopener">LinkedIn</a><a href="mailto:?subject=${st}&body=${share}">Email</a><button data-copy="${SRC}${url(p)}">Copy Link</button></div>
${p.tags.length ? `<div class="tags">In ${p.tags.map(t => `<a href="/tag/${t.slug}/">#${t.name}</a>`).join(' ')}</div>` : ''}
${pc.length ? `<section class="comments"><h2>${pc.length} ${pc.length === 1 ? 'Comment' : 'Comments'}</h2>${pc.map(c => `<div class="comment"><strong>${c.name}</strong> <span>${fmt(c.date)}</span>${c.html}</div>`).join('')}</section>` : ''}
</article>
<nav class="postnav">${prev ? `<a class="prev" href="${url(prev)}"><span>Previous post</span>${prev.title}</a>` : '<span></span>'}${next ? `<a class="next" href="${url(next)}"><span>Next post</span>${next.title}</a>` : '<span></span>'}</nav>
${section('More Stories', `<div class="grid-3">${more.map(x => card(x, { size: 'medium' })).join('')}</div>`)}`;
  put(url(p), layout({ title: p.title, desc: excerpt(p, 30), body, active: cat ? `/category/${cat.slug}/` : '' }));
});

// WordPress pages (if any) at their own slugs
for (const pg of pages) {
  if (bySlug.has(pg.slug)) continue;
  put(`/${pg.slug}/`, layout({ title: pg.title, body: `<article class="single"><h1>${pg.title}</h1><div class="entry">${pg.content}</div></article>` }));
}

// Archives
function archive(base, title, list, kind) {
  const per = 10, n = Math.max(1, Math.ceil(list.length / per));
  for (let i = 0; i < n; i++) {
    const slice = list.slice(i * per, i * per + per);
    const pager = n > 1 ? `<nav class="pager">${i > 0 ? `<a href="${i === 1 ? base : `${base}page/${i}/`}">← Newer</a>` : ''}${i < n - 1 ? `<a href="${base}page/${i + 2}/">Older →</a>` : ''}</nav>` : '';
    const body = `<header class="archive-head"><span>${kind}</span><h1>${title}</h1></header>${slice.length ? `<div class="archive">${slice.map(p => card(p, { ex: true, size: 'medium', cls: 'row' })).join('')}</div>` : '<p class="empty">Nothing here yet.</p>'}${pager}`;
    put(i === 0 ? base : `${base}page/${i + 1}/`, layout({ title, body, active: base }));
  }
}
for (const c of cats) archive(`/category/${c.slug}/`, c.name, inCat(c.slug), 'Category');
for (const t of tags) archive(`/tag/${t.slug}/`, '#' + t.name, posts.filter(p => p.tags.some(x => x.id === t.id)), 'Tag');
const authors = new Map(); posts.forEach(p => authors.set(p.author.slug, p.author));
for (const a of authors.values()) archive(`/author/${a.slug}/`, a.name, posts.filter(p => p.author.slug === a.slug), 'Author');
const days = new Map(); posts.forEach(p => { const k = dayUrl(p.date); days.set(k, (days.get(k) || []).concat(p)); });
for (const [k, list] of days) archive(k, fmt(list[0].date), list, 'Day');
const months = new Map(); posts.forEach(p => { const [y, m] = ymd(p.date); const k = `/${y}/${m}/`; months.set(k, (months.get(k) || []).concat(p)); });
for (const [k, list] of months) archive(k, list[0].date.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }), list, 'Month');
files.set('404.html', layout({ title: 'Page not found', body: `<header class="archive-head"><h1>Page not found</h1></header><p class="empty">That page isn't here. <a href="/">Go to the home page</a>.</p>` }));

// Search index and feeds
files.set('search.json', JSON.stringify(posts.map(p => ({ t: plain(p.title), u: url(p), d: fmt(p.date), x: plain(p.excerpt).slice(0, 200), c: plain(p.content).slice(0, 4000) }))));
files.set('robots.txt', NOINDEX ? 'User-agent: *\nDisallow: /\n' : 'User-agent: *\nAllow: /\n');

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
