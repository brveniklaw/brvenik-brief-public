// Talks to the Brief's data service (a Supabase Edge Function). Each call carries
// this deployment's Vercel OIDC token, which the service checks.
// For local tests, BRIEF_DATA_FILE points at a JSON file used instead.
import fs from 'node:fs';
import { getVercelOidcToken } from '@vercel/oidc';

const URL_ = process.env.BRIEF_DATA_URL || 'https://mdgapmgouvyaeykadyoz.supabase.co/functions/v1/brief-api';

export function dataClient(request) {
  const header = request?.headers?.get?.('x-vercel-oidc-token');
  async function token() {
    if (header) return header;
    try { return await getVercelOidcToken(); } catch { return process.env.VERCEL_OIDC_TOKEN || ''; }
  }
  async function call(op, body = {}) {
    if (process.env.BRIEF_DATA_FILE) return fileOp(op, body);
    const t = await token();
    let last;
    for (let i = 0; i < 2; i++) {
      try {
        const r = await fetch(URL_, { method: 'POST', headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json' }, body: JSON.stringify({ op, ...body }) });
        const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
        if (!r.ok || j.error) throw Object.assign(new Error(`data ${op}: ${j.error || r.status}`), { status: r.status });
        return j.data;
      } catch (e) {
        last = e;
        if (e.status && e.status < 500) break;
        await new Promise((ok) => setTimeout(ok, 400));
      }
    }
    throw last;
  }
  return { call, token };
}

// ---------- local test store ----------
function load() { try { return JSON.parse(fs.readFileSync(process.env.BRIEF_DATA_FILE, 'utf8')); } catch { return { posts: [], settings: {}, activity: [], feedback: [] }; } }
function save(d) { fs.writeFileSync(process.env.BRIEF_DATA_FILE, JSON.stringify(d)); }
async function fileOp(op, b) {
  const d = load();
  const now = new Date().toISOString();
  const find = (id) => d.posts.find((p) => p.id === id);
  switch (op) {
    case 'snapshot': return { posts: d.posts.filter((p) => !b.publishedOnly || p.status === 'published').sort((a, z) => new Date(z.published_at || z.created_at) - new Date(a.published_at || a.created_at)), settings: d.settings };
    case 'getPost': return find(b.id) || null;
    case 'savePost': { const p = { created_at: now, ...(find(b.post.id) || {}), ...b.post, updated_at: now }; d.posts = d.posts.filter((x) => x.id !== p.id).concat(p); save(d); return p; }
    case 'patchPost': { const p = find(b.id); if (!p) return null; Object.assign(p, b.fields, { updated_at: now }); save(d); return p; }
    case 'deletePost': d.posts = d.posts.filter((p) => !(p.id === b.id && p.kind === 'native')); save(d); return true;
    case 'bulkSave': for (const post of b.posts) { const p = { created_at: now, ...(find(post.id) || {}), ...post, updated_at: now }; d.posts = d.posts.filter((x) => x.id !== p.id).concat(p); } save(d); return b.posts.length;
    case 'setSetting': d.settings[b.key] = b.value; save(d); return true;
    case 'log': d.activity.unshift({ id: d.activity.length + 1, at: now, who: b.who, what: b.what, post_id: b.post_id || null }); save(d); return true;
    case 'activity': return d.activity.slice(0, b.limit || 40);
    case 'addFeedback': d.feedback.unshift({ id: d.feedback.length + 1, at: now, slug: b.slug, kind: b.kind, message: b.message, contact: b.contact || null, status: 'open' }); save(d); return true;
    case 'feedback': return d.feedback;
    case 'setFeedback': { const f = d.feedback.find((x) => x.id === b.id); if (f) f.status = b.status; save(d); return true; }
    case 'countJobsToday': return d.posts.filter((p) => p.job && Date.now() - new Date(p.created_at) < 864e5).length;
    case 'signUpload': return { path: 'uploads/test/' + b.name, token: 't', signedUrl: 'https://example.invalid/upload', publicUrl: 'https://example.invalid/' + b.name };
    case 'putFile': return { publicUrl: 'data:' + b.mime + ';base64,' + b.base64 };
    default: throw new Error('unknown op ' + op);
  }
}
