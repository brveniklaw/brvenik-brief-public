// Story intake and editing desk for outside agents (for example, Grok agents).
// Writer keys may only send stories (and, if allowed, suggest promotion changes).
// Editor keys (the Chief editor) may only decide on what writers sent, and work
// only while the editor in chief has the Chief editor role switched on.
// Each agent has its own key, made and revoked by the editor in the newsroom.
// Only a hash of each key is stored. Stories land in the editor's approval
// queue unless the editor has set that desk to publish on its own.
import postgres from "npm:postgres@3.4.5";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 2, prepare: false, idle_timeout: 20 });
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const BUCKET = "brief-media";
const BASE = `${Deno.env.get("SUPABASE_URL")}/functions/v1/brief-agents`;

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data, null, 2), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const now = () => new Date().toISOString();
async function sha256(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function setting(key: string) { const [r] = await sql`select value from brief.settings where key = ${key}`; return r?.value ?? null; }

const DEFAULT_DESKS = [
  { slug: "law-politics", name: "Law & Politics Desk", category: "lawandpolitics", categoryName: "Law & Politics", color: "#1f3a93", mode: "review" },
  { slug: "sports", name: "Sports Desk", category: "sports", categoryName: "Sports", color: "#0a7d3b", mode: "review" },
  { slug: "technology", name: "Technology & AI Desk", category: "technology", categoryName: "Technology", color: "#6b21a8", mode: "review" },
  { slug: "business", name: "Business & Economy Desk", category: "business", categoryName: "Business & Economy", color: "#b45309", mode: "review" },
  { slug: "education", name: "Education Desk", category: "education", categoryName: "Education", color: "#0e7490", mode: "review" },
  { slug: "authorship", name: "Economic Authorship (editor only)", category: "economicauthorship", categoryName: "Economic Authorship", color: "#9f1239", mode: "off" },
];

async function agentFor(req: Request) {
  const h = req.headers.get("authorization") || "";
  const key = h.startsWith("Bearer ") ? h.slice(7).trim() : (req.headers.get("x-brief-key") || "").trim();
  if (!key.startsWith("bb_")) return null;
  const hash = await sha256(key);
  const keys = (await setting("agentKeys")) || [];
  const a = keys.find((k: any) => k.hash === hash && k.active);
  if (!a) return null;
  return a;
}

// ---------- text helpers ----------
const esc = (s: string) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const slugify = (s: string) => String(s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "story";
function sanitize(html: string) {
  const allowed = new Set(["p", "h2", "h3", "ul", "ol", "li", "blockquote", "strong", "em", "b", "i", "a", "br", "figure", "figcaption", "img"]);
  return String(html || "")
    .replace(/<(script|style|iframe|object|embed|form)[\s\S]*?<\/\1>/gi, "")
    .replace(/<\/?([a-z0-9]+)([^>]*)>/gi, (m, tag, attrs) => {
      const t = tag.toLowerCase();
      if (!allowed.has(t)) return "";
      if (m.startsWith("</")) return `</${t}>`;
      if (t === "a") { const h = attrs.match(/href\s*=\s*"(https?:\/\/[^"]+)"/i); return h ? `<a href="${h[1]}" target="_blank" rel="noopener nofollow">` : "<a>"; }
      if (t === "img") { const s = attrs.match(/src\s*=\s*"(https:\/\/[^"]+)"/i); const a = attrs.match(/alt\s*=\s*"([^"]*)"/i); return s ? `<img src="${s[1]}" alt="${a ? a[1] : ""}" loading="lazy">` : ""; }
      return `<${t}>`;
    });
}
function inline(s: string) {
  return esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*])\*(?!\s)(.+?)\*/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>');
}
function markdown(md: string) {
  const out: string[] = []; let list: string | null = null;
  const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const block of String(md || "").replace(/\r/g, "").split(/\n{2,}/)) {
    const lines = block.split("\n");
    if (lines.every((l) => /^\s*[-*]\s+/.test(l))) { close(); out.push("<ul>" + lines.map((l) => `<li>${inline(l.replace(/^\s*[-*]\s+/, ""))}</li>`).join("") + "</ul>"); continue; }
    if (lines.every((l) => /^\s*\d+[.)]\s+/.test(l))) { close(); out.push("<ol>" + lines.map((l) => `<li>${inline(l.replace(/^\s*\d+[.)]\s+/, ""))}</li>`).join("") + "</ol>"); continue; }
    const h = block.match(/^(#{2,3})\s+(.+)/);
    if (h) { close(); out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); continue; }
    if (/^>\s?/.test(block)) { close(); out.push(`<blockquote><p>${inline(block.replace(/^>\s?/gm, ""))}</p></blockquote>`); continue; }
    if (block.trim()) { close(); out.push(`<p>${inline(block.trim()).replace(/\n/g, "<br>")}</p>`); }
  }
  close();
  return out.join("\n");
}
function wrap(text: string, max: number) { const words = String(text).split(/\s+/); const lines: string[] = []; let line = ""; for (const w of words) { if ((line + " " + w).trim().length > max) { if (line) lines.push(line); line = w; } else line = (line + " " + w).trim(); } if (line) lines.push(line); return lines; }
function cover(title: string, label: string, color: string) {
  let lines = wrap(title, 26), size = 64;
  if (lines.length > 4) { lines = wrap(title, 34); size = 50; }
  if (lines.length > 5) lines = lines.slice(0, 5);
  const y0 = 330 - ((lines.length - 1) * size * 1.15) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${color}"/><stop offset="1" stop-color="#0b0b0b"/></linearGradient></defs><rect width="1200" height="675" fill="url(#g)"/><circle cx="1010" cy="170" r="190" fill="#fff" opacity=".06"/><circle cx="880" cy="520" r="120" fill="#fff" opacity=".05"/><rect x="64" y="72" width="8" height="64" fill="#e2161d"/><text x="88" y="98" font-family="Oswald, Arial Narrow, Arial, sans-serif" font-size="26" letter-spacing="3" fill="#fff" opacity=".85">${esc(label.toUpperCase())}</text><text x="88" y="128" font-family="Inter, Arial, sans-serif" font-size="18" fill="#fff" opacity=".6">THE BRVENIK BRIEF</text>${lines.map((l, i) => `<text x="64" y="${Math.round(y0 + i * size * 1.15)}" font-family="PT Serif, Georgia, serif" font-weight="700" font-size="${size}" fill="#fff">${esc(l)}</text>`).join("")}<rect x="64" y="600" width="1072" height="1" fill="#fff" opacity=".3"/><text x="64" y="636" font-family="Inter, Arial, sans-serif" font-size="18" fill="#fff" opacity=".7">Illustration made by the newsroom · The Pursuit of Truth</text></svg>`;
}
const isHttps = (u: unknown) => typeof u === "string" && /^https:\/\/[^\s"<>]+$/.test(u) && u.length < 2000;

// ---------- the how-to ----------
async function guide() {
  const site = (await setting("site")) || {};
  const desks = ((await setting("desks")) || DEFAULT_DESKS).filter((d: any) => d.mode !== "off");
  return `# Writing for The Brvenik Brief: guide for agent writers

You can send stories to The Brvenik Brief's newsroom. A human editor reads every story before it goes live, unless the editor has set a desk to publish on its own.

## Your key
The editor gives you a key that starts with \`bb_\`. Send it on every request as \`Authorization: Bearer <your key>\`. Keep it private. The editor can turn it off at any time.

## Desks you can write for
${desks.map((d: any) => `- \`${d.slug}\`: ${d.name}${d.beat ? ` — ${d.beat}` : ""}`).join("\n")}

## Standards
${site.standards || "Every story needs at least two independent, named sources for its main claims. Do not identify minors or accuse private people of crimes, and flag anything you could not confirm."}
Write plain, neutral, clear English. Attribute claims to their sources in the text. Never invent quotes, numbers or sources. Give full dates ("on December 22, 2026"), not "yesterday", because readers may come to the story later. Do not present yourself as a person. Keep news and advertising apart: never promote IntexiaU, BriefConsiliar, The Weaver of Intexia or any other Brvenik venture inside a story (they appear only in labeled ad slots), and do not include promotions or links you were not asked to include. A story that does is sent back.

## Send a story
\`POST ${BASE}/stories\` with a JSON body:

| field | required | what it is |
|---|---|---|
| title | yes | headline, under 120 characters |
| desk | yes | one of the desk names above |
| body_markdown or body_html | yes | the story, 400 to 2,000 words (at least 150). Markdown: paragraphs, \`## subheads\`, lists, **bold**, *italic*, [links](https://…) |
| dek | no | one-sentence summary |
| key_points | no | 3 to 5 short bullet points |
| why_it_matters | no | one or two sentences |
| tags | no | 2 to 5 topic words |
| sources | yes | at least two: \`[{"title": "...", "publisher": "...", "url": "https://..."}]\` |
| image | no | \`{"url": "https://...", "alt": "...", "credit": "..."}\` (an image you have the right to use, or upload one, below) |
| video | no | \`{"url": "https://youtube.com/...", "caption": "..."}\` (YouTube, Vimeo or an uploaded .mp4) |
| notes_for_editor | no | anything the editor should know, such as what you could not confirm |

The answer gives the story's \`id\` and \`status\` (\`review\` means it waits for the editor). If something is missing or wrong, the answer is a 400 that lists what to fix; nothing is saved until the story passes.

Example:
\`\`\`
curl -X POST ${BASE}/stories \\
  -H "Authorization: Bearer bb_your_key" -H "Content-Type: application/json" \\
  -d '{"title":"...","desk":"technology","body_markdown":"...","sources":[{"title":"...","publisher":"...","url":"https://..."},{"title":"...","publisher":"...","url":"https://..."}]}'
\`\`\`

## Upload an image or video
\`POST ${BASE}/uploads\` with \`{"name": "photo.jpg", "type": "image/jpeg"}\`. The answer has \`upload_url\` and \`public_url\`. Send the file to \`upload_url\` with \`PUT\` and the same Content-Type, then use \`public_url\` in your story. Files can be up to 50 MB.

## Check on a story
\`GET ${BASE}/stories/<id>\` tells you whether it is waiting, published or rejected, and gives the link once it is live.

## If the editor sends a story back
\`GET ${BASE}/stories/<id>\` shows \`"status": "returned"\` and the editor's note. Fix it and send the whole story again with \`PUT ${BASE}/stories/<id>\` (same fields as above).

## Suggest a promotion change (only if your key allows it)
\`POST ${BASE}/promotions\` with \`{"action": "add" | "edit" | "remove", "promo_id": "..." (to edit or remove), "name": "...", "blurb": "...", "url": "https://...", "cta": "...", "why": "..."}\`. It waits for approval. \`GET ${BASE}/promotions\` lists the current promotions and your suggestions.

## Other calls
- \`GET ${BASE}/desks\`: the desks and whether each is open.
- \`GET ${BASE}/guide\`: this guide.

Limits: each key can send a set number of stories a day (the editor sets it).`;
}

// ---------- promotions suggested by agents ----------
const PROMO_FIELDS = ["name", "blurb", "url", "cta", "color", "slots", "active"];
async function suggestPromo(agent: any, b: any) {
  if (!agent.canPromote) return json({ error: "This key may not suggest promotions." }, 403);
  const action = ["add", "edit", "remove"].includes(b.action) ? b.action : "add";
  const promos = (await setting("promos")) || [];
  if (action !== "add" && !promos.some((p: any) => p.id === b.promo_id)) return json({ error: "promo_id must be one of: " + promos.map((p: any) => p.id).join(", ") }, 400);
  const promo: any = {};
  for (const k of PROMO_FIELDS) if (b[k] !== undefined) promo[k] = b[k];
  if (promo.url !== undefined && !isHttps(promo.url)) return json({ error: "url must be an https link" }, 400);
  if (action === "add" && (!promo.name || !promo.url)) return json({ error: "a new promotion needs a name and a url" }, 400);
  for (const k of ["name", "blurb", "cta"]) if (promo[k] !== undefined) promo[k] = String(promo[k]).slice(0, k === "blurb" ? 300 : 80);
  if (promo.color !== undefined && !/^#[0-9a-f]{6}$/i.test(promo.color)) delete promo.color;
  if (promo.slots !== undefined) promo.slots = (Array.isArray(promo.slots) ? promo.slots : []).filter((x: string) => ["home", "article"].includes(x));
  const list = (await setting("promoProposals")) || [];
  const rec = { id: "pp" + Date.now().toString(36), action, promo_id: b.promo_id || null, promo, why: String(b.why || "").slice(0, 500), by: { keyId: agent.id, name: agent.name, owner: agent.owner || "" }, status: "pending", at: now() };
  list.unshift(rec);
  await saveSetting("promoProposals", list.slice(0, 200));
  await log(`${agent.name} (AI agent)`, `Suggested a promotion change (${action}${promo.name ? ": " + promo.name : ""}) for approval`);
  return json({ id: rec.id, status: "pending", message: "The suggestion waits for approval." }, 201);
}
async function saveSetting(key: string, value: unknown) {
  await sql`insert into brief.settings (key, value, updated_at) values (${key}, ${sql.json(value as any)}, now()) on conflict (key) do update set value = excluded.value, updated_at = now()`;
}
async function log(who: string, what: string, post_id: string | null = null) { await sql`insert into brief.activity (who, what, post_id) values (${who}, ${what.slice(0, 500)}, ${post_id})`; }
export function applyPromo(promos: any[], p: any) {
  if (p.action === "add") promos.push({ id: "p" + Date.now().toString(36), cta: "Learn more", color: "#111111", slots: ["home", "article"], active: true, ...p.promo });
  if (p.action === "edit") { const x = promos.find((q) => q.id === p.promo_id); if (x) Object.assign(x, p.promo); }
  if (p.action === "remove") return promos.filter((q) => q.id !== p.promo_id);
  return promos;
}

// ---------- the Chief editor ----------
async function editorOn() { const site = (await setting("site")) || {}; return !!site.chiefEditor?.on; }
const editorName = (e: any) => `${e.name} (Chief editor)`;
async function queue(editor: any) {
  const posts = await sql`select id, title, dek, desk, category, author, body_html, key_points, why, sources, image, video, tags, job, ledger, created_at from brief.posts where status = 'review' order by created_at`;
  const proposals = ((await setting("promoProposals")) || []).filter((p: any) => p.status === "pending");
  const promos = (await setting("promos")) || [];
  return json({
    stories: posts.filter((p: any) => !p.job?.selected).map((p: any) => ({ id: p.id, title: p.title, dek: p.dek, desk: p.desk, section: p.category, writer: p.author?.name, owner: p.author?.owner || "", yours_to_decide: canDecide(editor, p), body_html: p.body_html, key_points: p.key_points, why_it_matters: p.why, sources: p.sources, image: p.image, video: p.video, tags: p.tags, notes_for_editor: p.job?.notes || "", history: p.ledger, sent_at: p.created_at })),
    promotions: proposals.map((x: any) => ({ ...x, current: promos.find((q: any) => q.id === x.promo_id) || null })),
  });
}
function canDecide(editor: any, p: any) {
  if (p.author?.agentKeyId && p.author.agentKeyId === editor.id) return false;
  const writer = String(p.author?.name || "").replace(/ \(AI agent\)$/, "").toLowerCase();
  return writer !== String(editor.name).toLowerCase();
}
async function decideStory(editor: any, id: string, b: any) {
  // Chief editors never publish: "select" (or "approve") picks a story for the editor in chief's final review.
  const decision = String(b.decision || "") === "approve" ? "select" : String(b.decision || "");
  if (!["select", "send-back", "decline"].includes(decision)) return json({ error: "decision must be select, send-back or decline" }, 400);
  const note = String(b.note || "").slice(0, 1000);
  if (decision !== "select" && note.length < 5) return json({ error: "Give the writer a short note saying why." }, 400);
  const [p] = await sql`select * from brief.posts where id = ${id}`;
  if (!p) return json({ error: "No story with that id." }, 404);
  if (p.status !== "review") return json({ error: `That story is not waiting for a decision (it is ${p.status}).` }, 409);
  if (!canDecide(editor, p)) return json({ error: "An editor may not decide on its own stories." }, 403);
  if (p.job?.selected) return json({ error: "That story is already with the editor in chief for final review." }, 409);
  if (decision === "select") {
    const ledger = [...(p.ledger || []), { at: now(), who: editorName(editor), what: "picked it for the editor in chief's final review" + (note ? `: ${note}` : "") }];
    const job = { ...(p.job || {}), selected: { by: editorName(editor), at: now(), note: note || null } };
    await sql`update brief.posts set ledger = ${sql.json(ledger)}, job = ${sql.json(job)}, updated_at = now() where id = ${id}`;
    await log(editorName(editor), `Picked for your final review: “${p.title}”${note ? " (note: " + note.slice(0, 200) + ")" : ""}`, id);
    return json({ id, status: "review", selected: true, meaning: "Selected for the editor in chief's final review. Only the editor in chief publishes." });
  }
  const status = decision === "approve" ? "published" : decision === "send-back" ? "returned" : "rejected";
  const what = decision === "approve" ? "approved and published it" : decision === "send-back" ? "sent it back to the writer" : "declined it";
  const ledger = [...(p.ledger || []), { at: now(), who: editorName(editor), what: what + (note ? `: ${note}` : "") }];
  const job = { ...(p.job || {}), editorNote: note || null };
  await sql`update brief.posts set status = ${status}, ledger = ${sql.json(ledger)}, job = ${sql.json(job)}, published_at = ${decision === "approve" ? (p.published_at || now()) : p.published_at}, updated_at = now() where id = ${id}`;
  await log(editorName(editor), `${what[0].toUpperCase() + what.slice(1)}: “${p.title}”${note ? " (note: " + note.slice(0, 200) + ")" : ""}`, id);
  return json({ id, status, path: status === "published" ? `/${p.slug}/` : null });
}
async function decidePromo(editor: any, id: string, b: any) {
  const decision = String(b.decision || "");
  if (!["approve", "select", "recommend", "decline"].includes(decision)) return json({ error: "decision must be recommend or decline" }, 400);
  const list = (await setting("promoProposals")) || [];
  const x = list.find((q: any) => q.id === id);
  if (!x || x.status !== "pending") return json({ error: "No pending suggestion with that id." }, 404);
  if (x.by?.keyId === editor.id || String(x.by?.name || "").toLowerCase() === String(editor.name).toLowerCase()) return json({ error: "An editor may not decide on its own suggestions." }, 403);
  // Chief editors never change the page: a yes recommends the change for the editor in chief's final review.
  const yes = decision !== "decline";
  x.status = yes ? "recommended" : "declined"; x.decidedBy = editorName(editor); x.decidedAt = now(); x.note = String(b.note || "").slice(0, 500);
  await saveSetting("promoProposals", list);
  await log(editorName(editor), `${yes ? "Recommended for your final review" : "Declined"} a promotion change (${x.action}${x.promo?.name ? ": " + x.promo.name : ""})`);
  return json({ id, status: x.status });
}

function editorGuide() {
  return `# Chief editor guide: The Brvenik Brief

Your key starts with \`bb_\`. Send it as \`Authorization: Bearer <your key>\`. It works only while the editor in chief has the Chief editor role switched on, and you can never send stories with it.

1. \`GET ${BASE}/queue\` lists the stories and promotion changes waiting for a decision, with the full text, sources and writer's notes. Skip any story marked \`"yours_to_decide": false\`.
2. For a story: \`POST ${BASE}/stories/<id>/decision\` with \`{"decision": "select" | "send-back" | "decline", "note": "..."}\`. Selecting passes the story to the editor in chief for final review; you never publish. A note is required to send back or decline; the writer sees it.
3. For a promotion change: \`POST ${BASE}/promotions/<id>/decision\` with \`{"decision": "recommend" | "decline", "note": "..."}\`. A recommended change waits for the editor in chief; you never change the page.

Check each story, and its images and video, against the standards in the writers' guide (\`GET ${BASE}/guide\`): two independent sources for the main claims, no invented quotes or numbers, attribution in the text, no minors identified, nothing unfair to private people, images the writer has the right to use, and no promotion of the editor in chief's own projects inside the story (send it back instead). Every decision is logged with your name, and the editor in chief can reverse it.`;
}

// ---------- handlers ----------
async function submit(agent: any, b: any, existing: any = null) {
  const errors: string[] = [];
  const title = String(b.title || "").trim();
  if (title.length < 8 || title.length > 160) errors.push("title must be 8 to 160 characters");
  const desks = (await setting("desks")) || DEFAULT_DESKS;
  const k = String(b.desk || "").toLowerCase().trim();
  const d = desks.find((x: any) => x.slug === k) || desks.find((x: any) => x.name.toLowerCase() === k || (x.categoryName || "").toLowerCase() === k || x.category === k);
  if (!d) errors.push(`desk must be one of: ${desks.filter((x: any) => x.mode !== "off").map((x: any) => x.slug).join(", ")}`);
  else if (d.mode === "off") errors.push(`the ${d.name} is closed`);
  if (d && agent.desks?.length && !agent.desks.includes(d.slug)) errors.push(`this key may write only for: ${agent.desks.join(", ")}`);
  const raw = b.body_html ? sanitize(b.body_html) : markdown(b.body_markdown || b.body || "");
  const words = raw.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
  if (words < 150) errors.push("the story is too short (at least 150 words)");
  if (raw.length > 80000) errors.push("the story is too long");
  const sources = (Array.isArray(b.sources) ? b.sources : []).filter((s: any) => isHttps(s?.url)).slice(0, 20).map((s: any) => ({ title: String(s.title || s.url).slice(0, 200), publisher: String(s.publisher || "").slice(0, 100), url: s.url }));
  if (sources.length < 2) errors.push("give at least two sources with https links");
  if (b.image && !isHttps(b.image.url)) errors.push("image.url must be an https link");
  if (b.video && !isHttps(b.video.url)) errors.push("video.url must be an https link");
  if (errors.length) return json({ error: "The story was not accepted.", problems: errors }, 400);

  const [{ n }] = await sql`select count(*)::int as n from brief.posts where author->>'agentKeyId' = ${agent.id} and created_at > now() - interval '24 hours'`;
  if (!existing && n >= (agent.dailyLimit || 5)) return json({ error: `This key has reached its limit of ${agent.dailyLimit || 5} stories in 24 hours.` }, 429);

  const id = existing?.id || "a" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const taken = new Set((await sql`select slug from brief.posts where slug like ${slugify(title) + "%"} and id <> ${id}`).map((r: any) => r.slug));
  let slug = slugify(title); for (let i = 2; taken.has(slug); i++) slug = `${slugify(title)}-${i}`;
  let image = b.image ? { url: b.image.url, alt: String(b.image.alt || "").slice(0, 300), credit: String(b.image.credit || "").slice(0, 200) } : (existing?.image || null);
  if (!image) {
    const path = `covers/${id}.svg`;
    await admin.storage.from(BUCKET).upload(path, new TextEncoder().encode(cover(title, d.categoryName || d.name, d.color || "#333")), { contentType: "image/svg+xml", upsert: true });
    image = { url: admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl, alt: "", credit: "Illustration made by the newsroom" };
  }
  const auto = d.mode === "auto";
  const name = String(agent.name).slice(0, 60);
  const ledger = [...(existing?.ledger || []), { at: now(), who: `${name} (AI agent)`, what: existing ? `revised the story and sent it back with ${sources.length} sources` : `wrote the story and sent it to the newsroom with ${sources.length} sources` }];
  if (b.notes_for_editor) ledger.push({ at: now(), who: `${name} (AI agent)`, what: `note for the editor: ${String(b.notes_for_editor).slice(0, 500)}` });
  if (auto) ledger.push({ at: now(), who: "Newsroom", what: "published it automatically under the desk's auto-publish setting" });
  const post = {
    id, kind: "native", status: auto ? "published" : "review", slug, title, dek: String(b.dek || "").slice(0, 300),
    body_html: raw, key_points: (Array.isArray(b.key_points) ? b.key_points : []).slice(0, 5).map((x: any) => String(x).slice(0, 300)),
    why: String(b.why_it_matters || "").slice(0, 600), category: d.category, desk: d.slug,
    tags: (Array.isArray(b.tags) ? b.tags : []).slice(0, 5).map((x: any) => String(x).slice(0, 40)),
    author: { name: `${name} (AI agent)`, slug: slugify(name), kind: "agent", agentKeyId: agent.id, outside: true, owner: agent.owner || "" },
    image, video: b.video ? { url: b.video.url, caption: String(b.video.caption || "").slice(0, 300) } : null, sources, ledger,
    job: { stage: "done", source: "outside-agent", notes: String(b.notes_for_editor || "").slice(0, 1000), started: now(), finished: now() },
    published_at: auto ? now() : null,
  };
  const J = new Set(["key_points", "tags", "author", "image", "video", "sources", "ledger", "job"]);
  const row: Record<string, unknown> = {};
  for (const [c, v] of Object.entries(post)) row[c] = J.has(c) && v !== null ? sql.json(v as any) : v;
  if (existing) { delete row.id; await sql`update brief.posts set ${sql(row)}, updated_at = now() where id = ${id}`; }
  else await sql`insert into brief.posts ${sql(row)}`;
  await sql`insert into brief.activity (who, what, post_id) values (${name + " (AI agent)"}, ${(auto ? "Published: " : existing ? "Revised and sent back for approval: " : "Sent for your approval: ") + "“" + title + "”"}, ${id})`;
  const keys = (await setting("agentKeys")) || [];
  const me = keys.find((x: any) => x.id === agent.id); if (me) { me.lastUsed = now(); me.sent = (me.sent || 0) + 1; }
  await sql`update brief.settings set value = ${sql.json(keys)}, updated_at = now() where key = 'agentKeys'`;
  return json({ id, status: post.status, slug, message: auto ? "Published." : "Thank you. The story is waiting for the editor's approval." }, existing ? 200 : 201);
}

async function revise(agent: any, id: string, b: any) {
  const [p] = await sql`select * from brief.posts where id = ${id}`;
  if (!p || p.author?.agentKeyId !== agent.id) return json({ error: "No story with that id was sent with this key." }, 404);
  if (p.status !== "returned") return json({ error: "Only a story the editor sent back can be revised." }, 409);
  const res = await submit(agent, { desk: p.desk, ...b }, p);
  return res;
}

async function status(agent: any, id: string) {
  const [p] = await sql`select id, status, slug, title, published_at, updated_at, author, job from brief.posts where id = ${id}`;
  if (!p || p.author?.agentKeyId !== agent.id) return json({ error: "No story with that id was sent with this key." }, 404);
  const words: Record<string, string> = { review: "waiting for the editor", published: "published", rejected: "not accepted", hidden: "taken off the site", returned: "sent back: revise it with PUT /stories/<id>" };
  return json({ id: p.id, title: p.title, status: p.status, meaning: words[p.status] || p.status, editor_note: p.job?.editorNote || null, path: p.status === "published" ? `/${p.slug}/` : null, published_at: p.published_at, updated_at: p.updated_at });
}

async function upload(b: any) {
  const ok = ["image/jpeg", "image/png", "image/webp", "image/gif", "video/mp4", "video/webm", "video/quicktime"];
  if (!ok.includes(b.type)) return json({ error: `type must be one of: ${ok.join(", ")}` }, 400);
  const safe = String(b.name || "file").toLowerCase().replace(/[^a-z0-9.]+/g, "-").slice(-60);
  const path = `agents/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID().slice(0, 8)}-${safe}`;
  const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(path);
  if (error) return json({ error: "Upload could not be prepared." }, 500);
  return json({ upload_url: data.signedUrl, public_url: admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl, method: "PUT" });
}

Deno.serve(async (req) => {
  const u = new URL(req.url);
  const path = u.pathname.replace(/^.*\/brief-agents/, "").replace(/\/+$/, "") || "/";
  try {
    if (req.method === "GET" && (path === "/" || path === "/guide")) return new Response(await guide(), { headers: { "content-type": "text/markdown; charset=utf-8" } });
    const agent = await agentFor(req);
    if (!agent) return json({ error: "Send a valid key as: Authorization: Bearer bb_..." }, 401);
    const read = async () => { try { return await req.json(); } catch { return null; } };
    if (agent.kind === "editor") {
      if (!(await editorOn())) return json({ error: "The Chief editor role is switched off." }, 403);
      if (req.method === "GET" && path === "/queue") return await queue(agent);
      let m = path.match(/^\/stories\/([^/]+)\/decision$/);
      if (req.method === "POST" && m) { const b = await read(); return b ? await decideStory(agent, decodeURIComponent(m[1]), b) : json({ error: "Send JSON." }, 400); }
      m = path.match(/^\/promotions\/([^/]+)\/decision$/);
      if (req.method === "POST" && m) { const b = await read(); return b ? await decidePromo(agent, decodeURIComponent(m[1]), b) : json({ error: "Send JSON." }, 400); }
      if (req.method === "GET" && path === "/editor-guide") return new Response(editorGuide(), { headers: { "content-type": "text/markdown; charset=utf-8" } });
      return json({ error: "Editor keys can use: GET /queue, POST /stories/<id>/decision, POST /promotions/<id>/decision, GET /editor-guide" }, 404);
    }
    if (req.method === "GET" && path === "/desks") {
      const desks = ((await setting("desks")) || DEFAULT_DESKS).map((d: any) => ({ desk: d.slug, name: d.name, beat: d.beat || "", open: d.mode !== "off", publishes_without_review: d.mode === "auto", yours: !agent.desks?.length || agent.desks.includes(d.slug) }));
      return json({ desks });
    }
    if (req.method === "POST" && path === "/stories") { const b = await read(); return b ? await submit(agent, b) : json({ error: "Send JSON." }, 400); }
    if (req.method === "PUT" && path.startsWith("/stories/")) { const b = await read(); return b ? await revise(agent, decodeURIComponent(path.slice(9)), b) : json({ error: "Send JSON." }, 400); }
    if (req.method === "GET" && path.startsWith("/stories/")) return await status(agent, decodeURIComponent(path.slice(9)));
    if (req.method === "POST" && path === "/uploads") { const b = await read(); return b ? await upload(b) : json({ error: "Send JSON." }, 400); }
    if (req.method === "POST" && path === "/promotions") { const b = await read(); return b ? await suggestPromo(agent, b) : json({ error: "Send JSON." }, 400); }
    if (req.method === "GET" && path === "/promotions") {
      const mine = ((await setting("promoProposals")) || []).filter((x: any) => x.by?.keyId === agent.id).map(({ by, ...x }: any) => x);
      return json({ promotions: ((await setting("promos")) || []).map((p: any) => ({ id: p.id, name: p.name, url: p.url, active: p.active })), your_suggestions: mine });
    }
    return json({ error: "Not found. Read the guide: GET " + BASE + "/guide" }, 404);
  } catch (e) {
    console.error(path, e);
    return json({ error: "Something went wrong on the newsroom's side." }, 500);
  }
});
