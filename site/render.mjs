// Turns WordPress API data into the Brief's pages. Shared by the build (Node)
// and the live preview (browser), so both draw the same site.
export function buildSite({ cfg, ICONS, rawPosts, rawPages = [], cats = [], tags = [], rawComments = [], homeHtml = '', NOINDEX = true, localImages = true, scriptTag = true, extra = {} }) {
const SRC = cfg.source.replace(/\/$/, '');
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
  html = html.replace(/http:\/\/(www\.)?brvenikbrief\.com/g, 'https://$1brvenikbrief.com');
  html = html.replace(uploadRe, (m, p) => { uploads.add(p.split('?')[0]); return localImages ? p.split('?')[0] : m; });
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
  author: author(p), img: featured(p), bb: p.bb || null,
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
const absUrl = (u) => !u ? '' : /^https?:/.test(u) ? u.replace(/^http:/, 'https:') : `${SRC}${u.startsWith('/') ? '' : '/'}${u}`;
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
const imgTag = (p, size = 'medium', cls = '', eager = false) => p.img ? `<img class="${cls}" src="${p.img[size]}" alt="${attr(p.img.alt || p.title)}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">` : `<div class="noimg ${cls}"></div>`;

function card(p, opts = {}) {
  const { size = 'medium', ex = false, overlay = false, h = 'h3', cls = '' } = opts;
  if (overlay) return `<article class="card overlay ${cls}"><a class="thumb" href="${url(p)}">${imgTag(p, size)}</a><div class="body">${opts.cat && primaryCat(p) ? `<a class="pill" href="/category/${primaryCat(p).slug}/">${primaryCat(p).name}</a>` : ''}<${h}><a href="${url(p)}">${p.title}</a></${h}>${meta(p)}${ex ? `<p>${excerpt(p, 24)}</p>` : ''}</div></article>`;
  return `<article class="card ${cls}">${opts.noimg ? '' : `<a class="thumb" href="${url(p)}">${imgTag(p, size)}</a>`}<div class="body">${opts.badge ? originBadge(p) : ''}<${h}><a href="${url(p)}">${p.title}</a></${h}>${meta(p)}${ex ? `<p>${excerpt(p)}</p>` : ''}</div></article>`;
}
const promos = (extra.promos || []).filter(x => x.active);
const site = extra.site || {};
const promoFor = (slot, i = 0, pick) => {
  const list = promos.filter(x => !x.slots || x.slots.includes(slot));
  if (!list.length) return null;
  return (pick && list.find(x => x.id === pick)) || list[i % list.length];
};
const promoCard = (x, cls = '') => `<aside class="promo ${cls}" style="--pc:${attr(x.color || '#111')}"><span class="promo-label">Advertisement · IntexiaU network</span><h3><a href="${attr(x.url)}" target="_blank" rel="noopener">${x.name}</a></h3><p>${x.blurb || ''}</p><a class="promo-cta" href="${attr(x.url)}" target="_blank" rel="noopener">${x.cta || 'Learn more'} →</a></aside>`;
const originBadge = (p) => {
  if (!p.bb || p.bb.origin === 'human') return '';
  const d = p.bb.desk;
  const who = p.bb.agentName ? `AI agent · ${p.bb.agentName}` : `AI desk${d ? ' · ' + d.name.replace(/ \(editor only\)$/, '') : ''}`;
  const how = p.bb.approved ? 'Editor approved' : 'Published automatically';
  return `<span class="origin" title="Written by an AI ${p.bb.agentName ? 'agent' : 'desk'} with its sources listed below. ${how}.">${who} · ${how}</span>`;
};
const section = (title, inner, cls = '') => `<section class="block ${cls}"><header class="block-head"><h2>${title}</h2></header>${inner}</section>`;

function subscribeForm() {
  if (mc) return `<form class="mc" action="${mc.action.replace(/&/g, "&amp;")}" method="post" target="_blank" novalidate>
    <label>Email Address <span>*</span><input type="email" name="EMAIL" required></label>
    <label>First Name<input type="text" name="FNAME"></label>
    <label>Phone Number<input type="tel" name="PHONE"></label>
    ${mc.bot ? `<div aria-hidden="true" style="position:absolute;left:-5000px"><input type="text" name="${mc.bot}" tabindex="-1" value=""></div>` : ''}
    <button type="submit" class="btn-red">Subscribe</button></form>`;
  return `<p><a class="btn-red" href="https://eepurl.com/4Xl7ZEO1DW" target="_blank" rel="noopener">Open the signup form</a></p>`;
}

const navItems = (() => {
  const items = [...cfg.nav];
  const have = new Set(items.map(n => n.href));
  for (const d of extra.desks || []) {
    const href = `/category/${d.category}/`;
    if (have.has(href) || !inCat(d.category).length || d.nav === false) continue;
    items.push({ label: d.categoryName || d.name, href }); have.add(href);
  }
  return items;
})();
function layout({ title, desc = cfg.tagline, body, active = '', path = '', image = '', type = 'website' }) {
  const t = title ? `${plain(title)} – ${cfg.name}` : `${cfg.name} – ${cfg.tagline}`;
  const ticker = posts.slice(0, 10).map(p => `<a href="${url(p)}">${p.title}</a>`).join('');
  const beyond = inCat(cfg.home.beyondCategory).slice(0, 2);
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${t}</title><meta name="description" content="${attr(desc)}">${NOINDEX ? '<meta name="robots" content="noindex,nofollow">' : ''}
${path ? `<link rel="canonical" href="${SRC}${path}">` : ''}<meta property="og:site_name" content="${attr(cfg.name)}"><meta property="og:type" content="${type}"><meta property="og:title" content="${attr(title ? plain(title) : cfg.name)}"><meta property="og:description" content="${attr(desc)}">${path ? `<meta property="og:url" content="${SRC}${path}">` : ''}${image ? `<meta property="og:image" content="${attr(image)}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${attr(image)}">` : '<meta name="twitter:card" content="summary">'}<meta name="twitter:site" content="@TheBrvenikBrief"><meta name="theme-color" content="#000000">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Oswald:wght@400;500;700&family=PT+Serif:wght@400;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/style.css"><script>try{if(localStorage.getItem('bb-dark')==='1')document.documentElement.classList.add('dark')}catch(e){}</script></head>
<body data-ask="${site.askEnabled ? 1 : 0}"><a class="skip" href="#content">Skip to the content</a>
<header class="site-header"><div class="wrap topbar"><div class="today" id="today"></div>${socials()}</div>
<div class="wrap brand"><div class="logo"><a href="/">${cfg.name}</a></div><div class="tagline">${cfg.tagline}</div></div>
<div class="wrap navrow"><button class="menu-btn" aria-label="Menu" aria-expanded="false" data-menu>☰</button><nav aria-label="Horizontal"><ul>${navItems.map(n => `<li><a class="${n.href === active ? 'on' : ''}" href="${n.href}">${n.label}</a></li>`).join('')}</ul></nav>
<div class="tools"><button class="mode" aria-label="Switch color mode" data-mode><span></span></button><button class="icon-btn" aria-label="Search" data-search><svg viewBox="0 0 24 24" width="20" height="20"><circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="2" fill="none"/><path d="M20 20l-4-4" stroke="currentColor" stroke-width="2"/></svg></button>
<button class="btn-red" data-subscribe><svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M2 5h20v14H2z" opacity=".0"/><path fill="currentColor" d="M2 6l10 7 10-7v12H2zM2 5h20L12 12z"/></svg> Subscribe</button></div></div></header>
<div class="wrap ticker"><span class="label">Top Stories ⚡</span><div class="track"><div class="run">${ticker}${ticker}</div></div></div>
${site.breaking && site.breaking.on && site.breaking.text ? `<div class="wrap breaking"><strong>Breaking</strong> ${site.breaking.url ? `<a href="${attr(site.breaking.url)}">${plain(site.breaking.text)}</a>` : plain(site.breaking.text)}</div>` : ''}
<main id="content" class="wrap">${body}</main>
<footer class="site-footer"><div class="wrap">${beyond.length ? section('Beyond The Headlines', `<div class="grid-2">${beyond.map(p => card(p, { overlay: true, ex: true, cat: true })).join('')}</div><div class="center"><a class="btn-red" href="/category/${cfg.home.beyondCategory}/">Discover More →</a></div>`) : ''}
<p class="made"><a href="/how-the-brief-is-made/">How the Brief is made</a>: AI writers draft, editors approve. <a href="#" data-correction>Report an error</a></p>
<div class="bottom"><p>Copyright © ${new Date().getUTCFullYear()} <a href="/">${cfg.name}.</a> All rights reserved.</p>${socials()}</div></div></footer>
<div class="modal" id="subscribe" hidden><div class="panel"><button class="close" data-close aria-label="Close">×</button><h2>Join Our Membership</h2>${subscribeForm()}</div></div>
<div class="modal" id="correction" hidden><div class="panel"><button class="close" data-close aria-label="Close">×</button><h2>Report an error</h2><p class="small">Tell the editor what looks wrong. Every report is read, and corrections are noted on the story.</p><form id="correction-form"><label>What is wrong?<textarea name="message" required rows="4"></textarea></label><label>Your email (optional, if you want a reply)<input type="email" name="contact"></label><button class="btn-red" type="submit">Send to the editor</button><p class="small" id="correction-status" aria-live="polite"></p></form></div></div>
<div class="modal" id="search" hidden><div class="panel"><button class="close" data-close aria-label="Close">×</button><label class="sr" for="q">Search for:</label><input id="q" type="search" placeholder="Search the Brief…" autocomplete="off">${site.askEnabled ? '<button class="ask-btn" data-ask type="button">Ask the Brief</button><div id="answer" aria-live="polite"></div>' : ''}<ul id="results"></ul></div></div>
${scriptTag ? '<script src="/assets/site.js" defer></script>' : ''}</body></html>`;
}

// ---------- pages ----------
const files = new Map();
const put = (p, html) => files.set(p.replace(/^\//, '') + (p.endsWith('/') ? 'index.html' : ''), html);

// Home
{
  const H = cfg.home;
  const feat = posts.filter(p => p.bb && p.bb.featured);
  const slides = [...new Set([...feat, ...(pickList(H.slider).length ? pickList(H.slider) : posts.slice(0, 4))])].slice(0, 5);
  const side = pickList(H.sideCards).length ? pickList(H.sideCards) : posts.slice(4, 6);
  const picks = pickList(H.editorsPick).length ? pickList(H.editorsPick) : posts.slice(0, 3);
  const tL = pickList(H.technology.left), tC = pickList(H.technology.center), tR = pickList(H.technology.right);
  const ideaF = get(H.ideas.feature) || posts[0], ideaL = pickList(H.ideas.list);
  const slider = `<div class="slider" data-slider>${slides.map((p, i) => `<article class="slide${i ? '' : ' on'}"><a class="thumb" href="${url(p)}">${imgTag(p, 'full', '', i === 0)}</a><div class="box"><h2><a href="${url(p)}">${p.title}</a></h2>${meta(p)}<p>${excerpt(p, 26)}</p></div></article>`).join('')}<div class="arrows"><button aria-label="Previous Slide" data-prev>←</button><button aria-label="Next Slide" data-next>→</button></div></div>`;
  const body = `<div class="hero">${slider}<div class="side">${side.map(p => card(p, { overlay: true })).join('')}</div></div>
${section("Editor's Pick", `<div class="picks">${picks.map((p, i) => card(p, { ex: true, noimg: i > 0, cls: i ? '' : 'pick-main' })).join('')}</div>`)}
<div class="tech-row">${section('Technology', `<div class="tech"><div class="tech-left">${tL.map(p => card(p, { size: 'thumb', cls: 'mini' })).join('')}</div><div class="tech-center">${tC.map(p => card(p, { overlay: true, h: 'h2' })).join('')}</div></div>`, 'tech-block')}
<aside class="tabs-block" aria-label="Recent stories"><div class="tabs"><a class="on">Recent</a></div>${tR.map(p => card(p, { size: 'thumb', cls: 'mini' })).join('')}</aside></div>
${section('Latest Stories', `<div class="grid-3 latest">${posts.slice(0, 6).map(p => card(p, { size: 'medium', ex: true, badge: true })).join('')}</div>`)}
${promos.filter(x => !x.slots || x.slots.includes('home')).length ? section('Sponsored: The IntexiaU Network', `<div class="promo-grid">${promos.filter(x => !x.slots || x.slots.includes('home')).slice(0, 6).map(x => promoCard(x)).join('')}</div>`, 'network') : ''}
${section('Ideas and Innovation', `<div class="ideas">${card(ideaF, { overlay: true, ex: true, h: 'h2', size: 'full', cls: 'big' })}<div class="ideas-list">${ideaL.map(p => `<h3><a href="${url(p)}">${p.title}</a></h3>`).join('')}</div></div>`)}`;
  put('/', layout({ body, path: '/', active: '/' }));
}

function videoEmbed(v) {
  if (!v || !v.url) return '';
  const u = String(v.url);
  let m = u.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
  if (m) return `<figure class="video"><iframe src="https://www.youtube-nocookie.com/embed/${m[1]}" title="${attr(v.caption || 'Video')}" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy"></iframe>${v.caption ? `<figcaption>${plain(v.caption)}</figcaption>` : ''}</figure>`;
  m = u.match(/vimeo\.com\/(\d+)/);
  if (m) return `<figure class="video"><iframe src="https://player.vimeo.com/video/${m[1]}" title="${attr(v.caption || 'Video')}" allowfullscreen loading="lazy"></iframe>${v.caption ? `<figcaption>${plain(v.caption)}</figcaption>` : ''}</figure>`;
  if (/^https:\/\//.test(u)) return `<figure class="video"><video src="${attr(u)}" controls preload="metadata" playsinline></video>${v.caption ? `<figcaption>${plain(v.caption)}</figcaption>` : ''}</figure>`;
  return '';
}
function ledgerBox(p) {
  const steps = p.bb && p.bb.ledger && p.bb.ledger.length ? p.bb.ledger : [{ who: p.author.name, what: 'Wrote this story' }];
  const q = p.bb && p.bb.quality;
  return `<details class="ledger"><summary>How this story was made</summary><ol>${steps.map(s => `<li><strong>${plain(s.who)}</strong> ${plain(s.what)}${s.at ? ` <time>${fmt(new Date(s.at))}</time>` : ''}</li>`).join('')}</ol>${q && q.score != null ? `<p class="small">Source check score: ${Number(q.score)} out of 100.${q.note ? ' ' + plain(q.note) : ''}</p>` : ''}<p class="small"><a href="/how-the-brief-is-made/">Our standards</a> · <a href="#" data-correction>Report an error</a></p></details>`;
}

// Articles
posts.forEach((p, i) => {
  const cat = primaryCat(p);
  const prev = posts[i + 1], next = posts[i - 1];
  const sameCat = cat ? posts.filter(x => x !== p && x.cats && x.cats.some(c => c.slug === cat.slug)) : [];
  const more = [...sameCat, ...posts.filter(x => x !== p && !sameCat.includes(x))].slice(0, 6);
  const pc = comments.filter(c => c.post === p.id);
  const share = encodeURIComponent(`${SRC}${url(p)}`), st = encodeURIComponent(plain(p.title));
  const body = `<nav class="crumbs" aria-label="Breadcrumbs"><a href="/">Home</a>${cat ? `<a href="/category/${cat.slug}/">${cat.name}</a>` : ''}<a href="${url(p)}">${p.title}</a></nav>
<article class="single" data-slug="${p.slug}">${p.img ? `<figure class="hero-img"><img src="${p.img.full}" alt="${attr(p.img.alt || p.title)}" fetchpriority="high"></figure>` : ''}
${cat ? `<a class="pill" href="/category/${cat.slug}/">${cat.name}</a>` : ''}<h1>${p.title}</h1>${p.bb && p.bb.origin !== 'human' && plain(p.excerpt) ? `<p class="dek">${plain(p.excerpt)}</p>` : ''}${meta(p)}
<div class="article-tools">${originBadge(p)}<button class="listen" data-listen type="button" aria-label="Listen to this story">▶ Listen</button></div>
${p.bb && p.bb.keyPoints && p.bb.keyPoints.length ? `<section class="keypoints"><h2>The short version</h2><ul>${p.bb.keyPoints.map(k => `<li>${plain(k)}</li>`).join('')}</ul>${p.bb.why ? `<p class="why"><strong>Why it matters:</strong> ${plain(p.bb.why)}</p>` : ''}</section>` : ''}
${videoEmbed(p.bb && p.bb.video)}
<div class="entry">${p.content}</div>
${p.bb && p.bb.sources && p.bb.sources.length ? `<section class="sources"><h2>Sources</h2><ol>${p.bb.sources.map(x => `<li><a href="${attr(x.url)}" target="_blank" rel="noopener nofollow">${plain(x.title || x.url)}</a>${x.publisher ? ` <span>${plain(x.publisher)}</span>` : ''}</li>`).join('')}</ol></section>` : ''}
${ledgerBox(p)}
<div class="share"><a href="https://www.facebook.com/sharer/sharer.php?u=${share}" target="_blank" rel="noopener">Facebook</a><a href="https://x.com/intent/post?url=${share}&text=${st}" target="_blank" rel="noopener">X</a><a href="https://www.linkedin.com/sharing/share-offsite/?url=${share}" target="_blank" rel="noopener">LinkedIn</a><a href="mailto:?subject=${st}&body=${share}">Email</a><button data-copy="${SRC}${url(p)}">Copy Link</button></div>
${p.tags.length ? `<div class="tags">In ${p.tags.map(t => `<a href="/tag/${t.slug}/">#${String(t.name).replace(/^#/, '')}</a>`).join(' ')}</div>` : ''}
${pc.length ? `<section class="comments"><h2>${pc.length} ${pc.length === 1 ? 'Comment' : 'Comments'}</h2>${pc.map(c => `<div class="comment"><strong>${c.name}</strong> <span>${fmt(c.date)}</span>${c.html}</div>`).join('')}</section>` : ''}
</article>
${(() => { const x = promoFor('article', i, p.bb && p.bb.promoId); return x ? `<div class="ad-slot">${promoCard(x, 'in-article')}</div>` : ''; })()}
<nav class="postnav">${prev ? `<a class="prev" href="${url(prev)}"><span>Previous post</span>${prev.title}</a>` : '<span></span>'}${next ? `<a class="next" href="${url(next)}"><span>Next post</span>${next.title}</a>` : '<span></span>'}</nav>
${section('More Stories', `<div class="grid-3">${more.map(x => card(x, { size: 'medium' })).join('')}</div>`)}`;
  put(url(p), layout({ title: p.title, desc: excerpt(p, 30), body, active: cat ? `/category/${cat.slug}/` : '', path: url(p), image: p.img ? absUrl(p.img.full) : '', type: 'article' }));
});

// WordPress pages (if any) at their own slugs
for (const pg of pages) {
  if (bySlug.has(pg.slug)) continue;
  put(`/${pg.slug}/`, layout({ title: pg.title, body: `<article class="single"><h1>${pg.title}</h1><div class="entry">${pg.content}</div></article>` }));
}

// How the Brief is made
if (!bySlug.has('how-the-brief-is-made')) {
  const desks = (extra.desks || []).filter(d => d.mode !== 'off');
  put('/how-the-brief-is-made/', layout({ title: 'How the Brief is made', path: '/how-the-brief-is-made/', desc: 'How AI writers and human editors make the Brvenik Brief, and the standards every story meets.', body: `<article class="single"><h1>How the Brief is made</h1><div class="entry">
<p>The Brvenik Brief is an AI-native newsroom led by people. AI desks and AI agent writers research and draft stories on their beats. An editor approves each one before it runs, and every decision is recorded on the story.</p>${(site.collaborators || []).length ? `<h2>Who runs the Brief</h2><ul>${site.collaborators.map(c => `<li><strong>${plain(c.name)}</strong>${c.role ? `, ${plain(c.role)}` : ''}</li>`).join('')}</ul>` : ''}
<h2>Our desks</h2><ul>${desks.map(d => `<li><strong>${d.name}</strong>: ${plain(d.beat)}${d.mode === 'auto' ? ' (routine updates on this desk can publish once they pass the source check)' : ''}</li>`).join('')}</ul>
<h2>Our standards</h2><p>${plain(site.standards || '')}</p>
<h2>Labels</h2><p>Stories drafted by AI carry an “AI desk” or “AI agent” label with the writer's name, and a “How this story was made” box that lists each step, who took it, and the sources used. Essays and reporting by people carry their names.</p>
<h2>Corrections</h2><p>If something looks wrong, use “Report an error” at the bottom of any page. The editor reads every report.</p></div></article>` }));
}

// Archives
function archive(base, title, list, kind) {
  const per = 10, n = Math.max(1, Math.ceil(list.length / per));
  for (let i = 0; i < n; i++) {
    const slice = list.slice(i * per, i * per + per);
    const pager = n > 1 ? `<nav class="pager">${i > 0 ? `<a href="${i === 1 ? base : `${base}page/${i}/`}">← Newer</a>` : ''}${i < n - 1 ? `<a href="${base}page/${i + 2}/">Older →</a>` : ''}</nav>` : '';
    const body = `<header class="archive-head"><span>${kind}</span><h1>${title}</h1></header>${slice.length ? `<div class="archive">${slice.map(p => card(p, { ex: true, size: 'medium', cls: 'row' })).join('')}</div>` : '<p class="empty">Nothing here yet.</p>'}${pager}`;
    put(i === 0 ? base : `${base}page/${i + 1}/`, layout({ title, body, active: base, path: i === 0 ? base : `${base}page/${i + 1}/` }));
  }
}
for (const c of cats) archive(`/category/${c.slug}/`, c.name, inCat(c.slug), 'Category');
for (const t of tags) archive(`/tag/${t.slug}/`, '#' + String(t.name).replace(/^#/, ''), posts.filter(p => p.tags.some(x => x.id === t.id)), 'Tag');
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
return { files, uploads, mc, posts, pages, comments, cats, tags };
}
