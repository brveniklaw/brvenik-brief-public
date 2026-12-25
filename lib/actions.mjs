// Newsroom actions, shared by the newsroom screens and by voice/typed commands.
import { withDefaults, DEFAULT_DESKS } from './defaults.mjs';
import { createAssignment, findDesk, sanitize } from './agent.mjs';
import { slugify } from './site.mjs';
import crypto from 'node:crypto';

const now = () => new Date().toISOString();
const newId = () => 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export async function settings(db) { return withDefaults((await db.call('snapshot', { publishedOnly: true })).settings); }

export async function setStatus(db, { id, status, note = '', editor = 'Editor' }) {
  const p = await db.call('getPost', { id });
  if (!p) throw new Error('That story was not found.');
  const allowed = ['published', 'review', 'rejected', 'hidden', 'returned'];
  if (!allowed.includes(status)) throw new Error('Unknown status ' + status);
  if (status === 'published' && !p.slug) throw new Error('That story is still being written.');
  const words = { published: 'approved and published it', review: 'moved it back to review', rejected: 'rejected it', hidden: 'took it off the site', returned: 'sent it back to the writer' };
  if (status === 'returned' && String(note).trim().length < 5) throw new Error('Give the writer a short note saying what to fix.');
  const fields = { status, ledger: [...(p.ledger || []), { at: now(), who: editor, what: words[status] + (note ? ': ' + String(note).slice(0, 1000) : '') }] };
  if (note) fields.job = { ...(p.job || {}), editorNote: String(note).slice(0, 1000) };
  if (status === 'published' && !p.published_at) fields.published_at = now();
  const out = await db.call('patchPost', { id, fields });
  await db.call('log', { who: editor, what: `${words[status][0].toUpperCase() + words[status].slice(1)}: “${p.title}”`, post_id: id });
  return out;
}

export async function savePost(db, { post, editor = 'Editor' }) {
  const isNew = !post.id;
  const old = isNew ? null : await db.call('getPost', { id: post.id });
  const S = await settings(db);
  const d = findDesk(S.desks, post.desk || old?.desk) || null;
  const title = String(post.title ?? old?.title ?? '').trim();
  if (!title) throw new Error('A story needs a headline.');
  let slug = old?.slug || post.slug;
  if (!slug) {
    const snap = await db.call('snapshot', {});
    const slugs = new Set(snap.posts.map((p) => p.slug));
    slug = slugify(title); for (let n = 2; slugs.has(slug); n++) slug = `${slugify(title)}-${n}`;
  }
  const fields = {
    id: post.id || newId(), kind: old?.kind || 'native', slug, title,
    dek: String(post.dek ?? old?.dek ?? ''), body_html: sanitize(post.body_html ?? old?.body_html ?? ''),
    key_points: (post.key_points ?? old?.key_points ?? []).filter(Boolean), why: String(post.why ?? old?.why ?? ''),
    category: post.category || d?.category || old?.category || 'uncategorized', desk: d?.slug || old?.desk || null,
    tags: post.tags ?? old?.tags ?? [], image: post.image === undefined ? old?.image ?? null : post.image,
    video: post.video === undefined ? old?.video ?? null : post.video, featured: post.featured ?? old?.featured ?? false,
    promo_id: post.promo_id ?? old?.promo_id ?? null,
    author: old?.author || { name: post.authorName || editor, slug: slugify(post.authorName || editor), kind: 'human' },
    status: old?.status || (post.status === 'published' ? 'published' : 'review'),
    ledger: [...(old?.ledger || []), { at: now(), who: editor, what: isNew ? 'wrote this story in the newsroom' : 'edited the story' }],
  };
  if (old?.author?.kind === 'agent' && !isNew) fields.author = { ...old.author };
  if (fields.status === 'published' && !old?.published_at) fields.published_at = now();
  const saved = await db.call('savePost', { post: fields });
  await db.call('log', { who: editor, what: `${isNew ? 'Wrote' : 'Edited'} “${title}”`, post_id: saved.id });
  return saved;
}

export async function setDeskMode(db, { desk, mode, editor = 'Editor' }) {
  const S = await settings(db);
  const d = findDesk(S.desks, desk);
  if (!d) throw new Error(`There is no desk called “${desk}”.`);
  if (!['off', 'review', 'auto'].includes(mode)) throw new Error('Mode must be off, review or auto.');
  d.mode = mode;
  await db.call('setSetting', { key: 'desks', value: S.desks });
  await db.call('log', { who: editor, what: `Set the ${d.name} to ${mode === 'auto' ? 'publish on its own when the check passes' : mode === 'review' ? 'wait for editor approval' : 'off'}` });
  return d;
}

export async function addDesk(db, { name, beat = '', category, mode = 'review', color = '#334155', editor = 'Editor' }) {
  const S = await settings(db);
  const base = String(name).replace(/\s*desk$/i, '').trim();
  if (!base) throw new Error('A desk needs a name.');
  const slug = slugify(base);
  if (S.desks.some((d) => d.slug === slug)) throw new Error(`There is already a ${base} desk.`);
  const d = { slug, name: `${base} Desk`, category: category || slug, categoryName: base, color, mode, beat };
  S.desks.push(d);
  await db.call('setSetting', { key: 'desks', value: S.desks });
  await db.call('log', { who: editor, what: `Opened the ${d.name}` });
  return d;
}

export async function saveSetting(db, { key, value, editor = 'Editor' }) {
  if (!['desks', 'promos', 'site'].includes(key)) throw new Error('Unknown setting');
  if (key === 'desks' && (!Array.isArray(value) || !value.length)) value = DEFAULT_DESKS;
  await db.call('setSetting', { key, value });
  await db.call('log', { who: editor, what: `Updated ${key === 'site' ? 'site settings' : key}` });
  return value;
}

export async function importWordPress(db, { data, editor = 'Editor' }) {
  const posts = (data.posts || []).map((p) => ({
    id: 'wp' + p.wp_id, kind: 'imported', status: 'published', slug: p.slug, title: p.title, dek: p.dek || '', body_html: p.content || '',
    category: p.category || 'uncategorized', desk: null, tags: p.tags || [], image: p.image || null,
    author: { ...(p.author || { name: 'Andrea Brvenik', slug: 'andrea-brvenik' }), kind: 'human' },
    raw: { wp_id: p.wp_id, extraCats: p.extraCats || [] }, published_at: p.date, created_at: p.date,
    ledger: [{ who: p.author?.name || 'Andrea Brvenik', what: 'wrote this story' }],
  }));
  const have = new Set((await db.call('snapshot', {})).posts.map((p) => p.id));
  await db.call('bulkSave', { posts: posts.filter((p) => !have.has(p.id)) }); // keep newsroom edits on stories already copied in
  const S = await settings(db);
  await db.call('setSetting', { key: 'wp', value: { cats: data.cats || [], tags: data.tags || [], pages: data.pages || [], comments: data.comments || [], homeHtml: data.homeHtml || S.wp.homeHtml || '', importedAt: now() } });
  await db.call('log', { who: editor, what: `Imported ${posts.length} stories from brvenikbrief.com` });
  return posts.length;
}

export { createAssignment };

// ---------- outside agent writers ----------
export async function createAgentKey(db, { name, owner = '', kind = 'writer', canPromote = false, desks = [], dailyLimit = 5, editor = 'Editor' }) {
  const n = String(name || '').trim().slice(0, 60);
  if (n.length < 2) throw new Error('Give the agent a name.');
  const S = await settings(db);
  const key = 'bb_' + crypto.randomBytes(24).toString('base64url');
  if (!['writer', 'editor'].includes(kind)) throw new Error('Unknown kind of key.');
  const rec = { id: 'k' + Date.now().toString(36), kind, owner: String(owner || '').trim().slice(0, 80), canPromote: kind === 'writer' && !!canPromote, name: n, hash: crypto.createHash('sha256').update(key).digest('hex'), prefix: key.slice(0, 7),
    desks: (desks || []).filter((d) => S.desks.some((x) => x.slug === d)), dailyLimit: Math.max(1, Math.min(50, Number(dailyLimit) || 5)), active: true, created: now(), sent: 0 };
  await db.call('setSetting', { key: 'agentKeys', value: [...S.agentKeys, rec] });
  const saved = (await db.call('snapshot', { publishedOnly: true })).settings || {};
  if (!saved.desks) await db.call('setSetting', { key: 'desks', value: S.desks });
  if (!saved.promos) await db.call('setSetting', { key: 'promos', value: S.promos });
  await db.call('log', { who: editor, what: `Made ${kind === 'editor' ? 'a Chief editor key' : 'a writing key'} for ${n}${rec.owner ? ' (' + rec.owner + ')' : ''}` });
  return { key, agent: publicKey(rec) };
}
export async function setAgentKey(db, { id, active, dailyLimit, desks, editor = 'Editor' }) {
  const S = await settings(db);
  const k = S.agentKeys.find((x) => x.id === id);
  if (!k) throw new Error('That key was not found.');
  if (typeof active === 'boolean') k.active = active;
  if (dailyLimit) k.dailyLimit = Math.max(1, Math.min(50, Number(dailyLimit)));
  if (Array.isArray(desks)) k.desks = desks;
  await db.call('setSetting', { key: 'agentKeys', value: S.agentKeys });
  await db.call('log', { who: editor, what: `${typeof active === 'boolean' ? (active ? 'Turned on' : 'Turned off') : 'Changed'} the writing key for ${k.name}` });
  return publicKey(k);
}
export const publicKey = ({ hash, ...rest }) => rest;

export async function setChiefEditor(db, { on, editor = 'Editor' }) {
  const S = await settings(db);
  S.site.chiefEditor = { on: !!on, at: now() };
  await db.call('setSetting', { key: 'site', value: S.site });
  await db.call('log', { who: editor, what: on ? 'Switched the Chief editor role on' : 'Switched the Chief editor role off' });
  return S.site.chiefEditor;
}
function applyPromo(promos, p) {
  if (p.action === 'add') promos.push({ id: 'p' + Date.now().toString(36), cta: 'Learn more', color: '#111111', slots: ['home', 'article'], active: true, ...p.promo });
  if (p.action === 'edit') { const x = promos.find((q) => q.id === p.promo_id); if (x) Object.assign(x, p.promo); }
  if (p.action === 'remove') return promos.filter((q) => q.id !== p.promo_id);
  return promos;
}
export async function decidePromo(db, { id, decision, note = '', editor = 'Editor' }) {
  const S = await settings(db);
  const list = S.promoProposals;
  const x = list.find((q) => q.id === id);
  if (!x || !['pending', 'recommended'].includes(x.status)) throw new Error('That suggestion is not waiting for a decision.');
  if (!['approve', 'decline'].includes(decision)) throw new Error('Approve or decline.');
  if (decision === 'approve') await db.call('setSetting', { key: 'promos', value: applyPromo(S.promos, x) });
  Object.assign(x, { status: decision === 'approve' ? 'approved' : 'declined', decidedBy: editor, decidedAt: now(), note });
  await db.call('setSetting', { key: 'promoProposals', value: list });
  await db.call('log', { who: editor, what: `${decision === 'approve' ? 'Approved' : 'Declined'} a promotion change from ${x.by?.name || 'an agent'} (${x.action}${x.promo?.name ? ': ' + x.promo.name : ''})` });
  return x;
}
