// Data service for the Brvenik Brief newsroom.
// Only the Brief's own Vercel deployments can call it: each request must carry
// the Vercel OIDC token that Vercel gives that project's functions, and the
// token's signature, issuer, audience and subject are checked here.
// The database is reached through the project's own connection; nothing here
// is open to the public Supabase API.
import postgres from "npm:postgres@3.4.5";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
import * as jose from "npm:jose@5.9.6";

const TEAM = "brvenikbriefmedia";
const PROJECT = "brvenik-brief-public";
const AUD = `https://vercel.com/${TEAM}`;
const ISSUERS = [`https://oidc.vercel.com/${TEAM}`, "https://oidc.vercel.com"];
const SUB = new RegExp(`^owner:${TEAM}:project:${PROJECT}:environment:(preview|production|development)$`);
const jwks = new Map(ISSUERS.map((i) => [i, jose.createRemoteJWKSet(new URL(`${i}/.well-known/jwks`))]));

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 2, prepare: false, idle_timeout: 20 });
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const BUCKET = "brief-media";

async function authorized(req: Request) {
  const h = req.headers.get("authorization") || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (!token) return false;
  try {
    const { iss } = jose.decodeJwt(token);
    const set = jwks.get(String(iss));
    if (!set) return false;
    const { payload } = await jose.jwtVerify(token, set, { issuer: String(iss), audience: AUD });
    return SUB.test(String(payload.sub || ""));
  } catch {
    return false;
  }
}

const COLS = ["id","kind","status","slug","title","dek","body_html","key_points","why","category","tags","author","desk","image","video","sources","ledger","quality","featured","promo_id","raw","job","created_at","updated_at","published_at"];
const JSONCOLS = new Set(["key_points","tags","author","image","video","sources","ledger","quality","raw","job"]);

function row(p: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const c of COLS) if (p[c] !== undefined) out[c] = JSONCOLS.has(c) && p[c] !== null ? sql.json(p[c] as any) : p[c];
  return out;
}

let bucketReady = false;
async function ensureBucket() {
  if (bucketReady) return;
  const { data } = await admin.storage.getBucket(BUCKET);
  if (!data) {
    await admin.storage.createBucket(BUCKET, { public: true, fileSizeLimit: 50 * 1024 * 1024,
      allowedMimeTypes: ["image/jpeg","image/png","image/webp","image/gif","image/svg+xml","video/mp4","video/webm","video/quicktime"] });
  }
  bucketReady = true;
}
const publicUrl = (path: string) => admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;

type Body = Record<string, any>;
const ops: Record<string, (b: Body) => Promise<unknown>> = {
  async snapshot(b) {
    const where = b.publishedOnly ? sql`where status = 'published'` : sql``;
    const posts = await sql`select * from brief.posts ${where} order by coalesce(published_at, created_at) desc`;
    const settings = await sql`select key, value from brief.settings`;
    return { posts, settings: Object.fromEntries(settings.map((s) => [s.key, s.value])) };
  },
  async getPost(b) { const [p] = await sql`select * from brief.posts where id = ${b.id}`; return p || null; },
  async savePost(b) {
    const r = row({ ...b.post, updated_at: new Date().toISOString() });
    const [p] = await sql`insert into brief.posts ${sql(r)} on conflict (id) do update set ${sql(r, Object.keys(r).filter((k) => k !== "id" && k !== "created_at"))} returning *`;
    return p;
  },
  async patchPost(b) {
    const r = row({ ...b.fields, updated_at: new Date().toISOString() });
    delete r.id;
    const [p] = await sql`update brief.posts set ${sql(r)} where id = ${b.id} returning *`;
    return p || null;
  },
  async deletePost(b) { await sql`delete from brief.posts where id = ${b.id} and kind = 'native'`; return true; },
  async bulkSave(b) {
    for (const post of b.posts || []) await ops.savePost({ post });
    return (b.posts || []).length;
  },
  async setSetting(b) {
    await sql`insert into brief.settings (key, value, updated_at) values (${b.key}, ${sql.json(b.value)}, now())
      on conflict (key) do update set value = excluded.value, updated_at = now()`;
    return true;
  },
  async log(b) { await sql`insert into brief.activity (who, what, post_id) values (${String(b.who).slice(0, 80)}, ${String(b.what).slice(0, 500)}, ${b.post_id || null})`; return true; },
  async activity(b) { return await sql`select * from brief.activity order by id desc limit ${Math.min(Number(b.limit) || 40, 200)}`; },
  async addFeedback(b) {
    await sql`insert into brief.feedback (slug, kind, message, contact) values (${String(b.slug || "").slice(0, 200)}, ${String(b.kind || "correction").slice(0, 40)}, ${String(b.message || "").slice(0, 4000)}, ${b.contact ? String(b.contact).slice(0, 200) : null})`;
    return true;
  },
  async feedback() { return await sql`select * from brief.feedback order by id desc limit 100`; },
  async setFeedback(b) { await sql`update brief.feedback set status = ${String(b.status)} where id = ${Number(b.id)}`; return true; },
  async countJobsToday() {
    const [r] = await sql`select count(*)::int as n from brief.posts where job is not null and created_at > now() - interval '24 hours'`;
    return r.n;
  },
  async signUpload(b) {
    await ensureBucket();
    const safe = String(b.name || "file").toLowerCase().replace(/[^a-z0-9.]+/g, "-").slice(-60);
    const path = `uploads/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID().slice(0, 8)}-${safe}`;
    const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(path);
    if (error) throw error;
    return { path, token: data.token, signedUrl: data.signedUrl, publicUrl: publicUrl(path) };
  },
  async putFile(b) {
    await ensureBucket();
    const bytes = Uint8Array.from(atob(b.base64), (c) => c.charCodeAt(0));
    const { error } = await admin.storage.from(BUCKET).upload(b.path, bytes, { contentType: b.mime, upsert: true });
    if (error) throw error;
    return { publicUrl: publicUrl(b.path) };
  },
};

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Not found", { status: 404 });
  if (!(await authorized(req))) return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 });
  let body: Body;
  try { body = await req.json(); } catch { return new Response(JSON.stringify({ error: "bad json" }), { status: 400 }); }
  const fn = ops[body.op];
  if (!fn) return new Response(JSON.stringify({ error: "unknown op" }), { status: 400 });
  try {
    const data = await fn(body);
    return new Response(JSON.stringify({ data }), { headers: { "content-type": "application/json" } });
  } catch (e) {
    console.error(body.op, e);
    return new Response(JSON.stringify({ error: String((e as Error)?.message || e) }), { status: 500 });
  }
});
