// Voice and typed commands for the newsroom: Claude reads the request, calls
// newsroom actions as tools, and answers in a sentence or two.
import { ai, MODEL, hasAI } from './claude.mjs';
import * as A from './actions.mjs';
import { withDefaults } from './defaults.mjs';

const obj = (props, req = Object.keys(props)) => ({ type: 'object', additionalProperties: false, properties: props, required: req });
const S_ = { type: 'string' };
const TOOLS = [
  { name: 'assign_story', description: 'Assign a story to an AI desk. The desk researches, writes and checks it, then files it for review (or publishes, if that desk is set to auto).', input_schema: obj({ desk: S_, topic: S_, notes: S_ }, ['desk', 'topic']) },
  { name: 'set_story_status', description: 'Publish, send back to review, reject, or take a story off the site.', input_schema: obj({ story_id: S_, status: { type: 'string', enum: ['published', 'review', 'rejected', 'hidden'] } }) },
  { name: 'edit_story', description: 'Change a story headline, summary, category desk, or whether it is featured at the top of the home page.', input_schema: obj({ story_id: S_, headline: S_, summary: S_, desk: S_, featured: { type: 'boolean' } }, ['story_id']) },
  { name: 'set_desk_mode', description: 'Set a desk to off, review (editor approves each story) or auto (publishes on its own when the fact check passes).', input_schema: obj({ desk: S_, mode: { type: 'string', enum: ['off', 'review', 'auto'] } }) },
  { name: 'open_desk', description: 'Open a new desk with its own beat and category.', input_schema: obj({ name: S_, beat: S_, mode: { type: 'string', enum: ['off', 'review', 'auto'] } }, ['name', 'beat']) },
  { name: 'set_breaking_banner', description: 'Show or hide the breaking news banner across the site.', input_schema: obj({ on: { type: 'boolean' }, text: S_, link: S_ }, ['on']) },
  { name: 'set_promotion', description: 'Turn a promotion on or off, or change its text or link.', input_schema: obj({ promo_id: S_, active: { type: 'boolean' }, blurb: S_, link: S_ }, ['promo_id']) },
  { name: 'set_daily_agent_limit', description: 'Set the most stories the agents may write in 24 hours.', input_schema: obj({ limit: { type: 'integer' } }) },
];

async function run(db, name, x, editor, jobs) {
  switch (name) {
    case 'assign_story': { const p = await A.createAssignment(db, { desk: x.desk, topic: x.topic, notes: x.notes || '', editor }); jobs.push(p.id); return `Assigned. Story id ${p.id}; it will appear in the queue when written.`; }
    case 'set_story_status': { const p = await A.setStatus(db, { id: x.story_id, status: x.status, editor }); return `Done: “${p.title}” is now ${p.status}.`; }
    case 'edit_story': {
      const post = { id: x.story_id };
      if (x.headline) post.title = x.headline; if (x.summary) post.dek = x.summary; if (x.desk) post.desk = x.desk; if (typeof x.featured === 'boolean') post.featured = x.featured;
      if (x.desk) { const S = await A.settings(db); const d = (await import('./agent.mjs')).findDesk(S.desks, x.desk); if (d) post.category = d.category; }
      const p = await A.savePost(db, { post, editor }); return `Saved “${p.title}”.`;
    }
    case 'open_desk': { const d = await A.addDesk(db, { name: x.name, beat: x.beat, mode: x.mode || 'review', editor }); return `Opened the ${d.name} (${d.mode}).`; }
    case 'set_desk_mode': { const d = await A.setDeskMode(db, { desk: x.desk, mode: x.mode, editor }); return `${d.name} is now ${d.mode}.`; }
    case 'set_breaking_banner': { const S = await A.settings(db); S.site.breaking = { on: x.on, text: x.text ?? S.site.breaking.text, url: x.link ?? S.site.breaking.url }; await A.saveSetting(db, { key: 'site', value: S.site, editor }); return x.on ? 'Banner is on.' : 'Banner is off.'; }
    case 'set_promotion': {
      const S = await A.settings(db); const k = x.promo_id.toLowerCase();
      const p = S.promos.find((q) => q.id === k) || S.promos.find((q) => q.name.toLowerCase().includes(k));
      if (!p) return `No promotion matches “${x.promo_id}”.`;
      if (typeof x.active === 'boolean') p.active = x.active; if (x.blurb) p.blurb = x.blurb; if (x.link && /^https:\/\//.test(x.link)) p.url = x.link;
      await A.saveSetting(db, { key: 'promos', value: S.promos, editor }); return `${p.name} promotion ${p.active ? 'is on' : 'is off'}.`;
    }
    case 'set_daily_agent_limit': { const S = await A.settings(db); S.site.agentDailyLimit = Math.max(0, Math.min(50, x.limit)); await A.saveSetting(db, { key: 'site', value: S.site, editor }); return `Daily limit is ${S.site.agentDailyLimit}.`; }
    default: return 'Unknown tool';
  }
}

export async function command(db, { text, editor = 'Editor' }) {
  if (!hasAI()) throw new Error('No Claude key is set for this project.');
  const snap = await db.call('snapshot', {});
  const S = withDefaults(snap.settings);
  const stories = snap.posts.slice(0, 60).map((p) => `${p.id} | ${p.status} | ${p.desk || p.category} | ${p.featured ? 'featured | ' : ''}${p.title}`).join('\n');
  const system = `You run the newsroom controls of the Brvenik Brief for the editor, ${editor}. Act on the request with the tools, then reply in one or two short spoken-style sentences saying what you did. If the request is unclear or would affect many stories, ask one short question instead of guessing. Never publish or reject more stories than the editor named.
Desks (slug | name | mode): ${S.desks.map((d) => `${d.slug} | ${d.name} | ${d.mode}`).join('; ')}
Promotions (id | name | on): ${S.promos.map((p) => `${p.id} | ${p.name} | ${p.active}`).join('; ')}
Breaking banner: ${S.site.breaking.on ? 'on: ' + S.site.breaking.text : 'off'}. Daily agent limit: ${S.site.agentDailyLimit}.
Stories (id | status | desk | title), newest first:
${stories}`;
  const tools = TOOLS;
  const messages = [{ role: 'user', content: String(text).slice(0, 2000) }];
  const jobs = []; const did = [];
  for (let i = 0; i < 6; i++) {
    const res = await ai().beta.messages.create({ model: MODEL, max_tokens: 4000, system, tools, messages, output_config: { effort: 'low' }, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
    messages.push({ role: 'assistant', content: res.content });
    if (res.stop_reason !== 'tool_use') {
      const reply = res.content.filter((b) => b.type === 'text').map((b) => b.text).join(' ').trim();
      return { reply: reply || (did.length ? did.join(' ') : 'Done.'), jobs, did };
    }
    const results = [];
    for (const b of res.content) {
      if (b.type !== 'tool_use') continue;
      let out;
      try { out = await run(db, b.name, b.input, editor, jobs); did.push(out); }
      catch (e) { out = 'Error: ' + (e?.message || e); results.push({ type: 'tool_result', tool_use_id: b.id, content: out, is_error: true }); continue; }
      results.push({ type: 'tool_result', tool_use_id: b.id, content: String(out) });
    }
    messages.push({ role: 'user', content: results });
  }
  return { reply: did.join(' ') || 'I could not finish that.', jobs, did };
}
