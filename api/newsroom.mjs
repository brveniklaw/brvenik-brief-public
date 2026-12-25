// The newsroom's server side: stories, approvals, desks, promotions, agents and commands.
// Only reachable on Vercel's protected addresses (team sign-in).
import { waitUntil } from '@vercel/functions';
import { dataClient } from '../lib/data.mjs';
import { json, newsroomAllowed } from '../lib/http.mjs';
import { withDefaults } from '../lib/defaults.mjs';
import { runAgent } from '../lib/agent.mjs';
import { command } from '../lib/command.mjs';
import { hasAI, MODEL, via } from '../lib/claude.mjs';
import * as A from '../lib/actions.mjs';

const INTAKE = 'https://mdgapmgouvyaeykadyoz.supabase.co/functions/v1/brief-agents';
const light = (p) => { const { raw, ...rest } = p; return rest; };

export async function GET(request) {
  if (!newsroomAllowed(request)) return json({ error: 'The newsroom is only open on the protected team address.' }, 403);
  const db = dataClient(request);
  const u = new URL(request.url);
  if (u.searchParams.get('copy') === 'wordpress') {
    // Copy the stories in on the server side (the data service reads WordPress itself).
    const out = await db.call('importWordpress', { source: 'https://brvenikbrief.com' });
    await db.call('log', { who: 'Newsroom', what: `Copied ${out.count} stories in from brvenikbrief.com` });
    return json(out);
  }
  // Preview-only test hooks (team sign-in protected), used to exercise agents and commands.
  if (process.env.VERCEL_ENV === 'preview' && u.searchParams.get('test') === 'assign') {
    const post = await A.createAssignment(db, { desk: u.searchParams.get('desk'), topic: u.searchParams.get('topic'), notes: u.searchParams.get('notes') || '', editor: 'Claude (testing)' });
    waitUntil(runAgent(db, post.id));
    return json({ post: light(post) });
  }
  if (process.env.VERCEL_ENV === 'preview' && u.searchParams.get('test') === 'upload') {
    const sig = await db.call('signUpload', { name: 'test.svg', mime: 'image/svg+xml' });
    const put = await fetch(sig.signedUrl, { method: 'PUT', headers: { 'content-type': 'image/svg+xml', 'x-upsert': 'false' }, body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>' });
    const file = await db.call('putFile', { path: 'covers/test.svg', mime: 'image/svg+xml', base64: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>').toString('base64') });
    const a = await fetch(sig.publicUrl), b2 = await fetch(file.publicUrl);
    return json({ signedPut: put.status, signedGet: a.status, putFileGet: b2.status, publicUrl: sig.publicUrl });
  }
  if (process.env.VERCEL_ENV === 'preview' && u.searchParams.get('test') === 'intake') {
    // End-to-end check of the agent intake with a throwaway key, removed afterwards.
    const { key, agent } = await A.createAgentKey(db, { name: 'Intake self-test', desks: ['technology'], dailyLimit: 2, editor: 'Claude (testing)' });
    const out = {};
    try {
      const body = 'This is a short self-test story sent through the agent intake to check that stories arrive in the approval queue. '.repeat(14);
      const sub = await fetch(INTAKE + '/stories', { method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: JSON.stringify({
        title: 'Intake self-test story, please ignore', desk: 'technology', body_markdown: '## Test\n\n' + body + '\n\n- one\n- two',
        sources: [{ title: 'Example one', publisher: 'Example', url: 'https://example.com/one' }, { title: 'Example two', publisher: 'Example', url: 'https://example.org/two' }], key_points: ['A', 'B'] }) });
      out.submit = { status: sub.status, body: await sub.json() };
      const bad = await fetch(INTAKE + '/stories', { method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: JSON.stringify({ title: 'x', desk: 'sports' }) });
      out.rejected = { status: bad.status, body: await bad.json() };
      if (out.submit.body.id) { const st = await fetch(INTAKE + '/stories/' + out.submit.body.id, { headers: { authorization: 'Bearer ' + key } }); out.status = await st.json(); }
      const dk = await fetch(INTAKE + '/desks', { headers: { authorization: 'Bearer ' + key } }); out.desks = (await dk.json()).desks?.length;
      const nokey = await fetch(INTAKE + '/desks'); out.noKey = nokey.status;
      const g = await fetch(INTAKE + '/guide'); out.guide = { status: g.status, start: (await g.text()).slice(0, 80) };
      if (out.submit.body.id) { const p = await db.call('getPost', { id: out.submit.body.id }); out.saved = { status: p.status, author: p.author, words: p.body_html.length, image: p.image?.url }; await db.call('deletePost', { id: p.id }); }
    } finally {
      const S = await A.settings(db);
      await db.call('setSetting', { key: 'agentKeys', value: S.agentKeys.filter((k) => k.id !== agent.id) });
    }
    return json(out);
  }
  if (process.env.VERCEL_ENV === 'preview' && u.searchParams.get('test') === 'editor') {
    // End-to-end check of writer + Chief editor keys with throwaway keys and story, removed afterwards.
    const before = await A.settings(db);
    const wasOn = !!before.site.chiefEditor?.on;
    const w = await A.createAgentKey(db, { name: 'Self-test Writer', owner: 'Test owner', canPromote: true, desks: ['technology'], dailyLimit: 3, editor: 'Claude (testing)' });
    const e = await A.createAgentKey(db, { kind: 'editor', name: 'Self-test Editor', owner: 'Test owner', editor: 'Claude (testing)' });
    const call = async (key, method, path, body) => { const r = await fetch(INTAKE + path, { method, headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => null) }; };
    const out = {}; let storyId = null, propId = null;
    try {
      await A.setChiefEditor(db, { on: false, editor: 'Claude (testing)' });
      out.editorWhileOff = (await call(e.key, 'GET', '/queue')).status;
      await A.setChiefEditor(db, { on: true, editor: 'Claude (testing)' });
      const story = { title: 'Editor self-test story, please ignore', desk: 'technology', body_markdown: 'A short self-test of the Chief editor flow. '.repeat(30), sources: [{ title: 'One', url: 'https://example.com/1' }, { title: 'Two', url: 'https://example.org/2' }] };
      const sub = await call(w.key, 'POST', '/stories', story); storyId = sub.body?.id; out.submit = sub.status;
      out.writerCannotDecide = (await call(w.key, 'POST', `/stories/${storyId}/decision`, { decision: 'approve' })).status;
      out.editorCannotWrite = (await call(e.key, 'POST', '/stories', story)).status;
      const q = await call(e.key, 'GET', '/queue'); out.queueHasStory = !!q.body?.stories?.some((s) => s.id === storyId);
      out.sendBackNeedsNote = (await call(e.key, 'POST', `/stories/${storyId}/decision`, { decision: 'send-back' })).status;
      out.sendBack = (await call(e.key, 'POST', `/stories/${storyId}/decision`, { decision: 'send-back', note: 'Add a third source, please.' })).body;
      out.writerSeesNote = (await call(w.key, 'GET', `/stories/${storyId}`)).body?.editor_note;
      out.revise = (await call(w.key, 'PUT', `/stories/${storyId}`, { ...story, sources: [...story.sources, { title: 'Three', url: 'https://example.net/3' }] })).body?.status;
      out.select = (await call(e.key, 'POST', `/stories/${storyId}/decision`, { decision: 'approve', note: 'Good.' })).body;
      const p = await db.call('getPost', { id: storyId }); out.statusAfterSelect = p.status; out.selectedBy = p.job?.selected?.by; out.ledger = (p.ledger || []).map((l) => `${l.who}: ${l.what}`);
      out.leftEditorQueue = !(await call(e.key, 'GET', '/queue')).body?.stories?.some((s) => s.id === storyId);
      out.selectAgain = (await call(e.key, 'POST', `/stories/${storyId}/decision`, { decision: 'select' })).status;
      const promosBefore = JSON.stringify((await A.settings(db)).promos);
      const prop = await call(w.key, 'POST', '/promotions', { action: 'edit', promo_id: 'institute', blurb: 'Self-test wording, never applied.', why: 'test' }); propId = prop.body?.id; out.promoSuggest = prop.status;
      out.promoRecommend = (await call(e.key, 'POST', `/promotions/${propId}/decision`, { decision: 'approve', note: 'test' })).body;
      out.promosUnchanged = JSON.stringify((await A.settings(db)).promos) === promosBefore;
      await A.setChiefEditor(db, { on: false, editor: 'Claude (testing)' });
      out.editorAfterOff = (await call(e.key, 'GET', '/queue')).status;
    } catch (err) { out.error = String(err?.message || err); }
    finally {
      if (storyId) await db.call('deletePost', { id: storyId });
      const S = await A.settings(db);
      await db.call('setSetting', { key: 'agentKeys', value: S.agentKeys.filter((k) => k.id !== w.agent.id && k.id !== e.agent.id) });
      await db.call('setSetting', { key: 'promoProposals', value: S.promoProposals.filter((x) => x.id !== propId) });
      if (wasOn !== !!S.site.chiefEditor?.on) await A.setChiefEditor(db, { on: wasOn, editor: 'Claude (testing)' });
    }
    return json(out);
  }
  if (process.env.VERCEL_ENV === 'preview' && u.searchParams.get('test') === 'retry') {
    const p = await db.call('getPost', { id: u.searchParams.get('id') });
    if (!p || p.status !== 'failed') return json({ error: 'not a failed story' }, 400);
    await db.call('patchPost', { id: p.id, fields: { status: 'writing', job: { ...p.job, stage: 'queued', error: null } } });
    waitUntil(runAgent(db, p.id));
    return json({ ok: true });
  }
  if (process.env.VERCEL_ENV === 'preview' && u.searchParams.get('test') === 'command') {
    const out = await command(db, { text: u.searchParams.get('text') || '', editor: 'Claude (testing)' });
    for (const id of out.jobs) waitUntil(runAgent(db, id));
    return json(out);
  }
  const [snap, activity, feedback, jobs] = await Promise.all([db.call('snapshot', {}), db.call('activity', { limit: 60 }), db.call('feedback'), db.call('countJobsToday')]);
  const settings = withDefaults(snap.settings); settings.agentKeys = settings.agentKeys.map(A.publicKey);
  return json({ intake: INTAKE, posts: snap.posts.map(light), settings, activity, feedback, jobsToday: jobs, ai: hasAI(), model: MODEL, via, wpImportedAt: snap.settings?.wp?.importedAt || null });
}

export async function POST(request) {
  if (!newsroomAllowed(request)) return json({ error: 'The newsroom is only open on the protected team address.' }, 403);
  let b; try { b = await request.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const db = dataClient(request);
  const editor = String(b.editor || 'Editor').slice(0, 80);
  try {
    switch (b.action) {
      case 'assign': {
        const post = await A.createAssignment(db, { desk: b.desk, topic: b.topic, notes: b.notes, editor, video: b.video || null });
        waitUntil(runAgent(db, post.id));
        return json({ post: light(post) });
      }
      case 'retry': {
        const p = await db.call('getPost', { id: b.id });
        if (!p || p.status !== 'failed') throw new Error('Only a story that failed can be retried.');
        await db.call('patchPost', { id: p.id, fields: { status: 'writing', job: { ...p.job, stage: 'queued', error: null } } });
        waitUntil(runAgent(db, p.id));
        return json({ ok: true });
      }
      case 'status': return json({ post: light(await A.setStatus(db, { id: b.id, status: b.status, note: b.note || '', editor })) });
      case 'chief-editor': return json({ chiefEditor: await A.setChiefEditor(db, { on: !!b.on, editor }) });
      case 'promo-decision': return json({ proposal: await A.decidePromo(db, { id: b.id, decision: b.decision, note: b.note || '', editor }) });
      case 'save': return json({ post: light(await A.savePost(db, { post: b.post, editor })) });
      case 'delete': await db.call('deletePost', { id: b.id }); await db.call('log', { who: editor, what: `Deleted a draft (${b.id})` }); return json({ ok: true });
      case 'setting': return json({ value: await A.saveSetting(db, { key: b.key, value: b.value, editor }) });
      case 'desk-mode': return json({ desk: await A.setDeskMode(db, { desk: b.desk, mode: b.mode, editor }) });
      case 'add-desk': return json({ desk: await A.addDesk(db, { ...b.desk, editor }) });
      case 'import': return json({ count: await A.importWordPress(db, { data: b.data, editor }) });
      case 'upload': return json(await db.call('signUpload', { name: b.name, mime: b.mime }));
      case 'agent-key': return json(await A.createAgentKey(db, { ...b.agent, editor }));
      case 'agent-key-set': return json({ agent: await A.setAgentKey(db, { ...b.agent, editor }) });
      case 'feedback-status': await db.call('setFeedback', { id: b.id, status: b.status }); return json({ ok: true });
      case 'command': {
        const out = await command(db, { text: b.text, editor });
        await db.call('setSetting', { key: 'aiStatus', value: { ok: true, at: new Date().toISOString() } });
        for (const id of out.jobs) waitUntil(runAgent(db, id));
        await db.call('log', { who: editor, what: `Command: “${String(b.text).slice(0, 200)}” → ${out.reply.slice(0, 200)}` });
        return json(out);
      }
      default: return json({ error: 'Unknown action' }, 400);
    }
  } catch (e) {
    console.error(b.action, e);
    if (e?.aiAccess) await db.call('setSetting', { key: 'aiStatus', value: { ok: false, reason: e.message, at: new Date().toISOString() } }).catch(() => {});
    return json({ error: String(e?.message || e) }, 400);
  }
}
