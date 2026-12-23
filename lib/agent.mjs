// Agent journalists: research with live web search, write, check the draft
// against its sources, make a cover, then file it for the editor (or publish,
// if the desk is set to publish on its own and the check passes).
import { askJSON, ask, textOf, cost, hasAI } from './claude.mjs';
import { withDefaults } from './defaults.mjs';
import { coverSvg } from './cover.mjs';
import { slugify } from './site.mjs';

const now = () => new Date().toISOString();
const newId = () => 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export function sanitize(html) {
  const allowed = new Set(['p', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'strong', 'em', 'b', 'i', 'a', 'br', 'figure', 'figcaption', 'img']);
  return String(html || '')
    .replace(/<(script|style|iframe|object|embed|form)[\s\S]*?<\/\1>/gi, '')
    .replace(/<\/?([a-z0-9]+)([^>]*)>/gi, (m, tag, attrs) => {
      const t = tag.toLowerCase();
      if (!allowed.has(t)) return '';
      if (m.startsWith('</')) return `</${t}>`;
      if (t === 'a') { const h = attrs.match(/href\s*=\s*"(https?:\/\/[^"]+|\/[^"]*)"/i); return h ? `<a href="${h[1]}"${/^https?:/.test(h[1]) ? ' target="_blank" rel="noopener nofollow"' : ''}>` : '<a>'; }
      if (t === 'img') { const s = attrs.match(/src\s*=\s*"(https:\/\/[^"]+)"/i); const a = attrs.match(/alt\s*=\s*"([^"]*)"/i); return s ? `<img src="${s[1]}" alt="${a ? a[1] : ''}" loading="lazy">` : ''; }
      return `<${t}>`;
    });
}

export function findDesk(desks, name) {
  const k = String(name || '').toLowerCase().trim();
  return desks.find((d) => d.slug === k) || desks.find((d) => d.name.toLowerCase() === k)
    || desks.find((d) => d.name.toLowerCase().includes(k) || (d.categoryName || '').toLowerCase().includes(k) || d.category === k);
}

export async function createAssignment(db, { desk, topic, notes = '', editor = 'Editor', video = null }) {
  if (!hasAI()) throw new Error('No Claude key is set for this project, so agents cannot write yet.');
  if (!topic || String(topic).trim().length < 4) throw new Error('Give the desk a topic to cover.');
  const snap = await db.call('snapshot', { publishedOnly: true });
  const S = withDefaults(snap.settings);
  const d = findDesk(S.desks, desk);
  if (!d) throw new Error(`There is no desk called “${desk}”.`);
  if (d.mode === 'off') throw new Error(`The ${d.name} is switched off. Turn it on in Desks first.`);
  const today = await db.call('countJobsToday');
  if (today >= S.site.agentDailyLimit) throw new Error(`The agents have written ${today} stories in the last 24 hours, which is the daily limit you set (${S.site.agentDailyLimit}).`);
  const post = {
    id: newId(), kind: 'native', status: 'writing', slug: null, title: String(topic).slice(0, 200), dek: '', body_html: '',
    category: d.category, desk: d.slug, tags: [], video,
    author: { name: `${d.name.replace(/ \(editor only\)$/, '')} (AI)`, slug: slugify(d.name), kind: 'agent' },
    job: { stage: 'queued', topic: String(topic).slice(0, 500), notes: String(notes || '').slice(0, 2000), started: now() },
    ledger: [{ at: now(), who: editor, what: `assigned the story: “${String(topic).slice(0, 160)}”` }],
  };
  await db.call('savePost', { post });
  await db.call('log', { who: editor, what: `Assigned “${post.title}” to the ${d.name}`, post_id: post.id });
  return post;
}

const RESEARCH_SYSTEM = (d) => `You are the research reporter on the ${d.name} of the Brvenik Brief, an AI-native news site with a human editor. Beat: ${d.beat}
Search the web for current, reliable reporting and primary sources (government, court, company and official statements, and established news outlets). Today is ${new Date().toDateString()}.
Rules: every main claim needs at least two independent sources, or must be marked "single source". Note each source's publisher and date. Never invent quotes, numbers or sources. Leave out anything that names or identifies a minor, and do not accuse private people of crimes.
Finish with a research memo in this order: 1) a one-line summary of the news, 2) numbered facts, each ending with the source numbers that support it, 3) what is disputed or could not be confirmed, 4) a SOURCES list: [n] Title | Publisher | Date | URL.`;

const ARTICLE_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['headline', 'dek', 'keyPoints', 'whyItMatters', 'bodyHtml', 'tags', 'sources', 'imageAlt'],
  properties: {
    headline: { type: 'string', description: 'Clear, specific news headline, under 90 characters, no clickbait.' },
    dek: { type: 'string', description: 'One-sentence summary under 200 characters.' },
    keyPoints: { type: 'array', items: { type: 'string' }, description: '3 to 5 short bullet points.' },
    whyItMatters: { type: 'string', description: 'One or two sentences on why this matters to readers.' },
    bodyHtml: { type: 'string', description: 'The story, 600 to 900 words, as HTML using only p, h2, ul, ol, li, blockquote, strong, em and a href.' },
    tags: { type: 'array', items: { type: 'string' }, description: '2 to 5 short topic tags.' },
    sources: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['title', 'publisher', 'url'], properties: { title: { type: 'string' }, publisher: { type: 'string' }, url: { type: 'string' } } } },
    imageAlt: { type: 'string', description: 'Alt text describing a fitting illustration.' },
  },
};

const CHECK_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['score', 'verdict', 'issues', 'note'],
  properties: {
    score: { type: 'integer', description: '0 to 100: how well every claim in the story is supported by the research memo.' },
    verdict: { type: 'string', enum: ['ready', 'needs-edits', 'hold'] },
    issues: { type: 'array', items: { type: 'string' }, description: 'Specific claims that are unsupported, overstated or single-sourced, and anything unfair or risky.' },
    note: { type: 'string', description: 'One sentence for the editor.' },
  },
};

export async function runAgent(db, id) {
  let post = await db.call('getPost', { id });
  if (!post) return;
  const snap = await db.call('snapshot', {});
  const S = withDefaults(snap.settings);
  const d = findDesk(S.desks, post.desk) || S.desks[0];
  const job = { ...(post.job || {}) };
  const usage = { input: 0, output: 0, searches: 0 };
  const add = (u) => { usage.input += u.input; usage.output += u.output; usage.searches += u.searches || 0; };
  const stage = async (s) => { job.stage = s; await db.call('patchPost', { id, fields: { job } }); };
  try {
    await stage('researching');
    const token = await db.token();
    const r = await ask({
      token, system: RESEARCH_SYSTEM(d), effort: 'medium', max_tokens: 12000,
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 5 }],
      messages: [{ role: 'user', content: `Story assignment: ${job.topic}${job.notes ? `\nEditor's notes: ${job.notes}` : ''}\nResearch it and write the memo.` }],
    });
    add(r.usage);
    const memo = textOf(r.res);
    const cited = [];
    for (const b of r.res.content) for (const c of b.citations || []) if (c.url && !cited.some((x) => x.url === c.url)) cited.push({ title: c.title || c.url, url: c.url });
    if (memo.length < 200) throw new Error('The research came back too thin to write from.');

    await stage('writing');
    const w = await askJSON({
      token, effort: 'medium', max_tokens: 12000, format: ARTICLE_SCHEMA,
      system: `You write for the Brvenik Brief ("The Pursuit of Truth"): clear, neutral, plain-language reporting that explains what happened, who it affects and what comes next. Use only facts in the research memo, attribute claims to their sources in the text ("according to ..."), and never invent quotes. Short paragraphs, two or three h2 subheads. Desk: ${d.name}. Standards: ${S.site.standards}`,
      messages: [{ role: 'user', content: `Assignment: ${job.topic}${job.notes ? `\nEditor's notes: ${job.notes}` : ''}\n\nResearch memo:\n${memo}` }],
    });
    add(w.usage);
    const a = w.data;

    await stage('checking');
    const c = await askJSON({
      token, effort: 'low', max_tokens: 4000, format: CHECK_SCHEMA,
      system: 'You are the fact checker for a news site. Compare the story with the research memo. Score how well each claim is supported, list problems precisely, and be strict about numbers, dates, names and quotes.',
      messages: [{ role: 'user', content: `Research memo:\n${memo}\n\nStory:\n# ${a.headline}\n${a.dek}\n${a.bodyHtml}` }],
    });
    add(c.usage);
    const q = c.data;

    await stage('illustrating');
    const svg = coverSvg({ title: a.headline, label: d.categoryName || d.name, color: d.color });
    const file = await db.call('putFile', { path: `covers/${id}.svg`, mime: 'image/svg+xml', base64: Buffer.from(svg).toString('base64') });

    const slugs = new Set(snap.posts.map((p) => p.slug));
    let slug = slugify(a.headline); for (let n = 2; slugs.has(slug); n++) slug = `${slugify(a.headline)}-${n}`;
    const sources = (a.sources || []).filter((s) => /^https?:\/\//.test(s.url));
    for (const s of cited) if (!sources.some((x) => x.url === s.url) && sources.length < 12) sources.push({ title: s.title, publisher: '', url: s.url });
    const auto = d.mode === 'auto' && q.verdict === 'ready' && q.score >= S.site.autoPublishMinScore;
    job.stage = 'done'; job.finished = now(); job.usage = usage; job.cost = cost(usage);
    post = await db.call('patchPost', { id, fields: {
      status: auto ? 'published' : 'review', slug, title: a.headline, dek: a.dek, key_points: a.keyPoints.slice(0, 5), why: a.whyItMatters,
      body_html: sanitize(a.bodyHtml), tags: a.tags.slice(0, 5), sources,
      image: post.image?.url ? post.image : { url: file.publicUrl, alt: a.imageAlt, credit: 'Illustration made by the newsroom' },
      quality: { score: q.score, verdict: q.verdict, issues: q.issues, note: q.note }, job,
      published_at: auto ? now() : null,
      ledger: [...(post.ledger || []),
        { at: now(), who: `${d.name} (AI)`, what: `researched the story with live web search (${usage.searches} searches, ${sources.length} sources kept)` },
        { at: now(), who: `${d.name} (AI)`, what: 'wrote the draft from the research memo' },
        { at: now(), who: 'Fact-check agent (AI)', what: `checked the draft against the sources: ${q.score}/100, ${q.verdict}` },
        ...(auto ? [{ at: now(), who: 'Newsroom', what: 'published it automatically under the desk’s auto-publish setting' }] : []),
      ] } });
    await db.call('setSetting', { key: 'aiStatus', value: { ok: true, at: now() } });
    await db.call('log', { who: `${d.name} (AI)`, what: `${auto ? 'Published' : 'Filed for review'}: “${a.headline}” (check ${q.score}/100, about $${job.cost})`, post_id: id });
  } catch (e) {
    if (e?.aiAccess) await db.call('setSetting', { key: 'aiStatus', value: { ok: false, reason: e.message, at: now() } }).catch(() => {});
    job.stage = 'failed'; job.error = String(e?.message || e).slice(0, 500); job.usage = usage; job.cost = cost(usage);
    await db.call('patchPost', { id, fields: { status: 'failed', job } }).catch(() => {});
    await db.call('log', { who: `${d.name} (AI)`, what: `Could not finish “${post.title}”: ${job.error}`, post_id: id }).catch(() => {});
  }
}
