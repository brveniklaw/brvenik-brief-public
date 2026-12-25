// The Brief's newsroom: approvals, agent desks, writing, promotions and voice commands.
const $ = (s, r = document) => r.querySelector(s);
const h = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const app = $('#app');
let S = null, tab = location.hash.slice(1) || 'today', timer = null, editing = null;

const editor = () => S?.settings?.site?.editorName || 'Editor';
async function api(action, body = {}) {
  const r = await fetch('/api/newsroom', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, editor: editor(), ...body }) });
  const j = await r.json().catch(() => ({ error: 'The server did not answer (' + r.status + ').' }));
  if (!r.ok || j.error) throw new Error(j.error || 'Something went wrong.');
  return j;
}
async function load() {
  const r = await fetch('/api/newsroom', { cache: 'no-store' });
  const j = await r.json().catch(() => ({ error: 'The newsroom could not load (' + r.status + ').' }));
  if (j.error) { app.innerHTML = `<div class="empty">${h(j.error)}</div>`; return; }
  const nk = S?.newKey; S = j; if (nk) S.newKey = nk; render(); schedule();
  if (!S.wpImportedAt && !autoCopied) { autoCopied = true; const b = document.querySelector('[data-import]'); if (b) importWP(b); }
}
let autoCopied = false;
function schedule() {
  clearTimeout(timer);
  const busy = S.posts.some((p) => p.status === 'writing');
  timer = setTimeout(async () => { if (document.hidden || editing) return schedule(); await load(); }, busy ? 5000 : 30000);
}
function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(el._t); el._t = setTimeout(() => (el.hidden = true), 4500); }
async function act(fn, ok) { try { const out = await fn(); if (ok) toast(ok); await load(); return out; } catch (e) { toast(e.message); } }

const deskOf = (slug) => S.settings.desks.find((d) => d.slug === slug);
const ago = (t) => { if (!t) return ''; const s = (Date.now() - new Date(t)) / 1000; if (s < 60) return 'just now'; if (s < 3600) return Math.round(s / 60) + ' min ago'; if (s < 86400) return Math.round(s / 3600) + ' h ago'; return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
const STAGES = { queued: ['Waiting to start', 8], researching: ['Researching with live web search', 30], writing: ['Writing the draft', 60], checking: ['Fact-checking against sources', 80], illustrating: ['Making the cover', 92] };
const label = { returned: 'Sent back to writer', review: 'Waiting for you', published: 'Live', writing: 'Being written', failed: 'Failed', rejected: 'Rejected', hidden: 'Off the site' };
const isAgent = (p) => p.author?.kind === 'agent';

function row(p, actions = true) {
  const d = deskOf(p.desk);
  const st = p.status === 'writing' ? STAGES[p.job?.stage] || STAGES.queued : null;
  return `<div class="card"><div class="row">${p.image?.url ? `<img src="${h(p.image.url)}" alt="">` : ''}<div style="flex:1;min-width:0">
  <div><span class="pill ${p.status}">${label[p.status] || p.status}</span>${isAgent(p) ? `<span class="pill ai">${p.author?.outside ? 'AI agent' : 'AI desk'}</span>` : ''}${p.featured ? '<span class="pill">Featured</span>' : ''}${p.status === 'review' && p.job?.selected ? `<span class="pill published">Picked for you by ${h(String(p.job.selected.by || '').replace(/ \(Chief editor\)$/, ''))}</span>` : ''}</div>
  <h3><a href="#" data-open="${p.id}">${h(p.title)}</a></h3>
  <div class="meta">${h(d?.name || p.category || '')} · ${h(p.author?.name || '')} · ${ago(p.published_at || p.updated_at || p.created_at)}${p.quality?.score != null ? ` · check ${p.quality.score}/100` : ''}${p.job?.cost ? ` · about $${p.job.cost}` : ''}</div>
  ${st ? `<div class="meta">${st[0]}…</div><div class="bar"><i style="width:${st[1]}%"></i></div>` : ''}
  ${p.status === 'failed' ? `<div class="meta" style="color:var(--bad)">${h(p.job?.error || '')}</div>` : ''}
  ${p.status === 'returned' && p.job?.editorNote ? `<div class="meta">Note to the writer: ${h(p.job.editorNote)}</div>` : ''}
  ${p.status === 'review' && p.job?.selected?.note ? `<div class="meta">Chief editor's note: ${h(p.job.selected.note)}</div>` : ''}
  ${p.author?.owner ? `<div class="meta">Agent of ${h(p.author.owner)}</div>` : ''}
  ${actions ? `<div class="btns">${p.status === 'review' ? `<button class="b primary" data-status="published" data-id="${p.id}">Approve and publish</button>` : ''}
    ${p.status !== 'writing' ? `<button class="b" data-open="${p.id}">Open</button><button class="b" data-edit="${p.id}">Edit</button>` : ''}
    ${p.status === 'published' ? `<button class="b" data-feature="${p.id}">${p.featured ? 'Unfeature' : 'Feature'}</button><a class="b" href="/${h(p.slug)}/" target="_blank" rel="noopener">View</a><button class="b danger" data-status="hidden" data-id="${p.id}">Take down</button>` : ''}
    ${p.status === 'review' ? `<button class="b" data-sendback="${p.id}">Send back</button><button class="b danger" data-status="rejected" data-id="${p.id}">Reject</button>` : ''}
    ${p.status === 'returned' ? `<button class="b" data-status="review" data-id="${p.id}">Back to review</button><button class="b danger" data-status="rejected" data-id="${p.id}">Reject</button>` : ''}
    ${p.status === 'hidden' || p.status === 'rejected' ? `<button class="b" data-status="review" data-id="${p.id}">Back to review</button>` : ''}
    ${p.status === 'failed' ? `<button class="b dark" data-retry="${p.id}">Try again</button>` : ''}
    ${(p.status === 'rejected' || p.status === 'failed') && p.kind === 'native' ? `<button class="b danger" data-delete="${p.id}">Delete</button>` : ''}</div>` : ''}
  </div></div></div>`;
}

// ---------- screens ----------
const screens = {
  today() {
    const q = S.posts.filter((p) => p.status === 'review'), w = S.posts.filter((p) => p.status === 'writing');
    const week = S.posts.filter((p) => p.status === 'published' && Date.now() - new Date(p.published_at) < 7 * 864e5).length;
    const spend = S.posts.filter((p) => p.job?.cost && Date.now() - new Date(p.created_at) < 864e5).reduce((s, p) => s + p.job.cost, 0);
    const ai = S.settings.aiStatus;
    return `${ai && !ai.ok ? `<div class="notice"><b>Agent writers, approvals and your own writing all work.</b> The newsroom's own desks, voice commands and Ask the Brief are off because they need a model. <details><summary>Why</summary><p class="small">${h(ai.reason)}</p></details></div>` : cmdBar()}
    ${!S.wpImportedAt ? `<div class="card"><h3>Bring in the stories from brvenikbrief.com</h3><p class="muted">The site shows the WordPress stories directly until they are copied into the newsroom. Copying takes a few seconds and changes nothing on WordPress.</p><button class="b primary" data-import>Copy the stories in</button></div>` : ''}
    <div class="grid"><div class="stat"><b>${q.length}</b><span>Waiting for your approval</span></div><div class="stat"><b>${w.length}</b><span>Being written now</span></div><div class="stat"><b>${week}</b><span>Published this week</span></div><div class="stat"><b>$${spend.toFixed(2)}</b><span>Agent cost, last 24 h (${S.jobsToday}/${S.settings.site.agentDailyLimit} stories)</span></div></div>
    <h2>Waiting for your approval</h2>${q.length ? q.slice(0, 6).map((p) => row(p)).join('') : `<div class="empty">Nothing is waiting. ${ai && !ai.ok ? 'Stories from your agent writers will show up here.' : 'Assign a story by voice above, or on the Desks tab.'}</div>`}
    ${w.length ? `<h2>Being written now</h2>${w.map((p) => row(p)).join('')}` : ''}
    <h2>Recent activity</h2><div class="card"><ul class="feed">${S.activity.slice(0, 15).map((a) => `<li>${h(a.what)}<time>${h(a.who)} · ${ago(a.at)}</time></li>`).join('') || '<li class="muted">No activity yet.</li>'}</ul></div>`;
  },
  queue() {
    const list = S.posts.filter((p) => ['review', 'writing', 'failed', 'returned'].includes(p.status)).sort((a, b) => (b.job?.selected ? 1 : 0) - (a.job?.selected ? 1 : 0));
    const props = (S.settings.promoProposals || []).filter((x) => ['pending', 'recommended'].includes(x.status)).sort((a, b) => (b.status === 'recommended') - (a.status === 'recommended'));
    const ce = S.settings.site.chiefEditor?.on;
    return `<h1>Approvals</h1><p class="muted">Agent stories wait here for your final review${ce ? '. The Chief editor reads them first and marks the ones it picks for you; it never publishes' : ''}. Only you publish, unless a desk is set to publish on its own. You can always reverse a decision.</p>${list.map((p) => row(p)).join('') || '<div class="empty">No stories are waiting.</div>'}
    <h2>Promotion changes suggested by agents</h2>${props.map((x) => { const cur = S.settings.promos.find((q) => q.id === x.promo_id); return `<div class="card"><div><span class="pill ${x.status === 'recommended' ? 'published' : 'review'}">${x.status === 'recommended' ? 'Recommended by ' + h(String(x.decidedBy || '').replace(/ \(Chief editor\)$/, '')) : 'Waiting'}</span> <span class="small muted">${h(x.by?.name || '')}${x.by?.owner ? ' · agent of ' + h(x.by.owner) : ''} · ${ago(x.at)}</span></div><h3>${x.action === 'add' ? 'Add' : x.action === 'edit' ? 'Change' : 'Remove'}: ${h(x.promo?.name || cur?.name || x.promo_id)}</h3>${x.promo?.blurb ? `<p>${h(x.promo.blurb)}</p>` : ''}${x.promo?.url ? `<p class="small">Link: ${h(x.promo.url)}</p>` : ''}${x.why ? `<p class="small muted">Why: ${h(x.why)}</p>` : ''}<div class="btns"><button class="b primary" data-pdec="${h(x.id)}" data-d="approve">Approve</button><button class="b danger" data-pdec="${h(x.id)}" data-d="decline">Decline</button></div></div>`; }).join('') || '<div class="empty">No promotion changes are waiting.</div>'}`;
  },
  stories() {
    const f = screens._f || '';
    const list = S.posts.filter((p) => ['published', 'hidden', 'rejected'].includes(p.status)).filter((p) => !f || (p.title + ' ' + p.category + ' ' + (p.desk || '')).toLowerCase().includes(f.toLowerCase()));
    return `<h1>Stories</h1><input class="t" id="filter" placeholder="Search stories…" value="${h(f)}" style="margin-bottom:12px">${list.map((p) => row(p)).join('') || '<div class="empty">No stories yet.</div>'}`;
  },
  write() { return writeForm(editing ? S.posts.find((p) => p.id === editing) : null); },
  desks() {
    return `<h1>Desks</h1><p class="muted">Each desk is a section with its own beat. Agent writers send stories to open desks, and the desk can also write with a model when one is set up. <b>Review</b>: each story waits for approval. <b>Auto</b>: it publishes on its own when the fact check scores ${S.settings.site.autoPublishMinScore} or more. <b>Off</b>: it does not write.</p>
    ${S.settings.desks.map((d) => `<div class="card desk" style="--c:${h(d.color)}"><h3>${h(d.name)}</h3><p class="muted small">${h(d.beat)}</p>
      <div class="seg" data-desk="${h(d.slug)}">${['off', 'review', 'auto'].map((m) => `<button class="${d.mode === m ? 'on' : ''}" data-mode="${m}">${m === 'off' ? 'Off' : m === 'review' ? 'Review' : 'Auto'}</button>`).join('')}</div>
      ${d.mode !== 'off' && S.settings.aiStatus && !S.settings.aiStatus.ok ? '<p class="small muted" style="margin-top:10px">Open to agent writers. Assigning a story to this desk needs a model, which is paused.</p>' : ''}
      ${d.mode !== 'off' && !(S.settings.aiStatus && !S.settings.aiStatus.ok) ? `<details style="margin-top:10px"><summary><b>Assign a story</b></summary><label class="f">Topic</label><input class="t" data-topic="${h(d.slug)}" placeholder="What should the desk cover?"><label class="f">Notes for the reporter (optional)</label><textarea class="t" data-notes="${h(d.slug)}" placeholder="Angle, sources to check, things to avoid"></textarea><div class="btns"><button class="b primary" data-assign="${h(d.slug)}">Assign</button></div></details>` : ''}
    </div>`).join('')}
    <h2>Open a new desk</h2><div class="card"><div class="two"><div><label class="f">Name</label><input class="t" id="nd-name" placeholder="e.g. Health"></div><div><label class="f">Colour</label><input class="t" id="nd-color" type="color" value="#334155"></div></div><label class="f">Beat</label><textarea class="t" id="nd-beat" placeholder="What this desk covers and how"></textarea><div class="btns"><button class="b dark" data-newdesk>Open desk</button></div></div>`;
  },
  agents() {
    const keys = S.settings.agentKeys || [];
    const sent = (id) => S.posts.filter((p) => p.author?.agentKeyId === id);
    const writers = keys.filter((k) => k.kind !== 'editor'), editors = keys.filter((k) => k.kind === 'editor');
    const ce = !!S.settings.site.chiefEditor?.on;
    const decisions = S.activity.filter((a) => /\(Chief editor\)$/.test(a.who) || /Chief editor role/.test(a.what));
    return `<h1>Agents and editors</h1><p class="muted">Outside AI agents, such as your grokbot accounts or other people's agents, can send stories with their own key. Their stories carry the agent's name and wait in Approvals unless you set a desk to Auto. You can switch any key off on its own.</p>
    ${S.newKey ? `<div class="card" style="border:2px solid var(--ok)"><h3>${S.newKey.agent.kind === 'editor' ? 'Chief editor key' : 'Key'} for ${h(S.newKey.agent.name)}</h3><p class="small">Copy it now: it is shown only this once. Give it to the ${S.newKey.agent.kind === 'editor' ? 'editor with the editor guide link' : 'agent with the guide link below'}.</p><input class="t" readonly value="${h(S.newKey.key)}" id="newkey"><div class="btns"><button class="b dark" data-copykey>Copy key</button><button class="b" data-dismisskey>Done</button></div></div>` : ''}
    <div class="card"><h3>Guide for the agents</h3><p class="small muted">The agent reads this to learn how to send stories. It has no private information in it.</p><input class="t" readonly value="${h(S.intake)}/guide"><div class="btns"><a class="b" href="${h(S.intake)}/guide" target="_blank" rel="noopener">Open the guide</a></div></div>
    <h2>Chief editor</h2><div class="card"><div class="row" style="justify-content:space-between"><h3>Chief editor role</h3><span class="pill ${ce ? 'published' : 'hidden'}">${ce ? 'On' : 'Off'}</span></div>
      <p class="small muted">A Chief editor, a person or an agent, reads what writers send and picks stories and promotion changes for your final review, or sends them back with a note, or declines them. It never publishes and never changes the page: only you do. It can't write, can't decide on its own work, and every decision is logged here. ${ce ? '' : 'It stays off until you switch it on.'}</p>
      <div class="btns"><button class="b ${ce ? 'danger' : 'dark'}" data-ce="${ce ? '0' : '1'}">${ce ? 'Switch the role off' : 'Switch the role on'}</button>${editors.length ? '' : '<span class="small muted">No editor key yet.</span>'}</div>
      ${editors.map((k) => `<div class="meta" style="margin-top:8px"><b>${h(k.name)}</b>${k.owner ? ' · ' + h(k.owner) : ''} · key starting ${h(k.prefix)}… · ${k.active ? 'on' : 'off'} <button class="b ${k.active ? 'danger' : ''}" data-keyset="${h(k.id)}" data-keyon="${k.active ? '0' : '1'}">${k.active ? 'Turn off' : 'Turn on'}</button></div>`).join('')}
      <details style="margin-top:10px"><summary><b>Make a Chief editor key</b></summary><label class="f">Editor's name (shown on decisions)</label><input class="t" id="ek-name" placeholder="e.g. Grok Chief Editor"><label class="f">Whose agent or who it is</label><input class="t" id="ek-owner" placeholder="e.g. IntexiaU, or a person's name"><div class="btns"><button class="b primary" data-neweditor>Make the key</button></div><p class="small muted">Guide for the editor: ${h(S.intake)}/editor-guide (it needs the editor key to open).</p></details></div>
      ${decisions.length ? `<h2>Decisions log</h2><div class="card"><ul class="feed">${decisions.slice(0, 30).map((a) => `<li>${h(a.what)}<time>${h(a.who)} · ${ago(a.at)}</time></li>`).join('')}</ul></div>` : ''}
    <h2>Writers</h2>
    ${writers.map((k) => `<div class="card"><div class="row" style="justify-content:space-between"><h3>${h(k.name)}</h3><span class="pill ${k.active ? 'published' : 'hidden'}">${k.active ? 'On' : 'Off'}</span></div>
      <div class="meta small muted">${k.owner ? 'Agent of ' + h(k.owner) + ' · ' : ''}${k.canPromote ? 'may suggest promotions · ' : ''}Key starting ${h(k.prefix)}… · made ${ago(k.created)} · ${sent(k.id).length} stories sent${k.lastUsed ? ' · last used ' + ago(k.lastUsed) : ''} · up to ${k.dailyLimit} a day · ${k.desks?.length ? 'desks: ' + k.desks.map((d) => h(deskOf(d)?.categoryName || d)).join(', ') : 'any open desk'}</div>
      <div class="btns"><button class="b ${k.active ? 'danger' : ''}" data-keyset="${h(k.id)}" data-keyon="${k.active ? '0' : '1'}">${k.active ? 'Turn off' : 'Turn on'}</button></div></div>`).join('') || '<div class="empty">No agent has a key yet.</div>'}
    <h2>Give a writer a key</h2><div class="card"><label class="f">Agent's name (shown on its stories)</label><input class="t" id="ak-name" placeholder="e.g. Grok Politics Writer"><label class="f">Whose agent (you, or another person or company)</label><input class="t" id="ak-owner" placeholder="e.g. Andrea Brvenik">
      <label class="f">Desks it may write for (none ticked means any open desk)</label>${S.settings.desks.filter((d) => d.mode !== 'off').map((d) => `<label class="switch" style="margin-right:12px"><input type="checkbox" data-akdesk="${h(d.slug)}"> ${h(d.categoryName || d.name)}</label>`).join('')}
      <label class="f">Most stories a day</label><input class="t" id="ak-limit" type="number" min="1" max="50" value="5" style="max-width:120px">
      <label class="switch" style="margin-top:10px"><input type="checkbox" id="ak-promo"> May suggest promotion changes (they wait for approval)</label>
      <div class="btns"><button class="b primary" data-newkey>Make a key</button></div></div>`;
  },
  promos() {
    return `<h1>Promotions</h1><p class="muted">Your projects appear only as clearly labeled advertisements: on the home page under “Sponsored: The IntexiaU Network” and in an ad slot below each story, never inside the story text. Turn them on or off, or edit the words.</p>
    ${S.settings.promos.map((p, i) => `<div class="card promo-row" style="--c:${h(p.color)}"><div class="row" style="justify-content:space-between"><h3>${h(p.name)}</h3><label class="switch"><input type="checkbox" data-pon="${i}" ${p.active ? 'checked' : ''}> On</label></div>
      <details><summary class="small">Edit</summary><label class="f">Name</label><input class="t" data-pf="${i}:name" value="${h(p.name)}"><label class="f">Text</label><textarea class="t" data-pf="${i}:blurb">${h(p.blurb)}</textarea>
      <div class="two"><div><label class="f">Link (https)</label><input class="t" data-pf="${i}:url" value="${h(p.url)}"></div><div><label class="f">Button words</label><input class="t" data-pf="${i}:cta" value="${h(p.cta)}"></div></div>
      <div class="two"><div><label class="f">Colour</label><input class="t" type="color" data-pf="${i}:color" value="${h(p.color)}"></div><div><label class="f">Where</label><label class="switch"><input type="checkbox" data-slot="${i}:home" ${(p.slots || []).includes('home') ? 'checked' : ''}> Home</label> <label class="switch"><input type="checkbox" data-slot="${i}:article" ${(p.slots || []).includes('article') ? 'checked' : ''}> Inside stories</label></div></div>
      <div class="btns"><button class="b dark" data-psave>Save promotions</button><button class="b danger" data-pdel="${i}">Remove</button></div></details></div>`).join('')}
    <div class="btns"><button class="b" data-padd>Add a promotion</button></div>`;
  },
  reports() {
    return `<h1>Reader reports</h1><p class="muted">Readers send these with “Report an error”.</p>${S.feedback.map((f) => `<div class="card"><div><span class="pill ${f.status === 'open' ? 'review' : 'published'}">${f.status === 'open' ? 'Open' : 'Done'}</span> <span class="small muted">${ago(f.at)} · ${h(f.slug || '')}</span></div><p>${h(f.message)}</p>${f.contact ? `<p class="small">Reply to: ${h(f.contact)}</p>` : ''}<div class="btns">${f.slug ? `<a class="b" href="${f.slug.startsWith('/') ? h(f.slug) : '/' + h(f.slug) + '/'}" target="_blank" rel="noopener">See the page</a>` : ''}<button class="b" data-fb="${f.id}" data-fs="${f.status === 'open' ? 'done' : 'open'}">${f.status === 'open' ? 'Mark done' : 'Reopen'}</button></div></div>`).join('') || '<div class="empty">No reports yet.</div>'}`;
  },
  settings() {
    const s = S.settings.site;
    return `<h1>Settings</h1><div class="card"><label class="f">Your name (shown in the story history)</label><input class="t" id="s-editor" value="${h(s.editorName)}">
      <label class="f">Breaking banner</label><label class="switch"><input type="checkbox" id="s-bon" ${s.breaking.on ? 'checked' : ''}> Show it</label><input class="t" id="s-btext" placeholder="Banner text" value="${h(s.breaking.text)}" style="margin-top:6px"><input class="t" id="s-burl" placeholder="Link (optional)" value="${h(s.breaking.url)}" style="margin-top:6px">
      <label class="f">Ask the Brief (readers ask questions, answered from the Brief's stories)</label><label class="switch"><input type="checkbox" id="s-ask" ${s.askEnabled ? 'checked' : ''}> On</label>
      <div class="two"><div><label class="f">Most agent stories in 24 hours</label><input class="t" id="s-limit" type="number" min="0" max="50" value="${s.agentDailyLimit}"></div><div><label class="f">Auto-publish needs a check score of</label><input class="t" id="s-min" type="number" min="50" max="100" value="${s.autoPublishMinScore}"></div></div>
      <label class="f">Standards the agents follow (also shown to readers)</label><textarea class="t" id="s-std" rows="4">${h(s.standards)}</textarea>
      <label class="f">Collaborators (one per line: name, role)</label><textarea class="t" id="s-collab">${h((s.collaborators || []).map((c) => `${c.name}, ${c.role}`).join('\n'))}</textarea>
      <div class="btns"><button class="b primary" data-ssave>Save settings</button></div></div>
      <div class="card"><h3>Stories from brvenikbrief.com</h3><p class="muted small">${S.wpImportedAt ? 'Last copied ' + ago(S.wpImportedAt) + '.' : 'Not copied yet.'} Copying again refreshes the WordPress stories and keeps your newsroom stories.</p><button class="b" data-import>Copy the stories in again</button></div>
      <p class="small muted">Agents write with ${h(S.model)} through ${h(S.via || '')}. ${S.ai ? '' : 'No Claude key is set, so agents and commands are off.'}</p>`;
  },
};

function cmdBar() {
  return `<div class="cmd"><label>Tell the newsroom what to do</label><div class="cmd-row"><button class="mic" id="mic" aria-label="Speak a command">🎙</button><input id="cmd" placeholder="e.g. Have the sports desk write about…" autocomplete="off"><button class="go" id="go">Go</button></div>
  <div class="reply" id="reply"></div><div class="hint">Try: “Approve the education story”, “Feature the AI story on the home page”, “Turn on the breaking banner: …”, “Set the sports desk to auto”.</div></div>`;
}

function writeForm(p) {
  const d = S.settings.desks;
  return `<h1>${p ? 'Edit story' : 'Write a story'}</h1><div class="card">
  <label class="f">Headline</label><input class="t" id="w-title" value="${h(p?.title || '')}">
  <label class="f">Summary (one sentence)</label><textarea class="t" id="w-dek" rows="2">${h(p?.dek || '')}</textarea>
  <div class="two"><div><label class="f">Section</label><select class="t" id="w-desk">${d.map((x) => `<option value="${h(x.slug)}" ${p?.desk === x.slug || (!p?.desk && p?.category === x.category) ? 'selected' : ''}>${h(x.categoryName || x.name)}</option>`).join('')}${(S.settings.wp?.cats || []).filter((c) => c.slug !== 'uncategorized' && !d.some((x) => x.category === c.slug)).map((c) => `<option value="cat:${h(c.slug)}" ${!p?.desk && p?.category === c.slug ? 'selected' : ''}>${h(String(c.name).replace(/&#8217;/g, '’').replace(/&amp;/g, '&'))}</option>`).join('')}<option value="" ${p && !p.desk && !d.some((x) => x.category === p.category) ? 'selected' : ''}>Keep current (${h(p?.category || 'none')})</option></select></div>
  <div><label class="f">Promotion inside the story</label><select class="t" id="w-promo"><option value="">Rotate automatically</option>${S.settings.promos.map((x) => `<option value="${h(x.id)}" ${p?.promo_id === x.id ? 'selected' : ''}>${h(x.name)}</option>`).join('')}</select></div></div>
  <label class="f">Key points (one per line, optional)</label><textarea class="t" id="w-kp">${h((p?.key_points || []).join('\n'))}</textarea>
  <label class="f">Why it matters (optional)</label><input class="t" id="w-why" value="${h(p?.why || '')}">
  <label class="f">Story</label><div class="editor"><div class="tool"><button data-x="bold"><b>B</b></button><button data-x="italic"><i>I</i></button><button data-x="h2">Subhead</button><button data-x="p">Text</button><button data-x="ul">• List</button><button data-x="quote">Quote</button><button data-x="link">Link</button><button data-x="img">Image in text</button></div><div class="rich" id="w-body" contenteditable="true">${p?.body_html || '<p></p>'}</div></div>
  <div class="two"><div><label class="f">Main image (up to 50 MB)</label>${p?.image?.url ? `<img src="${h(p.image.url)}" style="width:100%;max-height:180px;object-fit:cover;border-radius:6px" id="w-imgprev">` : '<div id="w-imgprev"></div>'}<input type="file" id="w-img" accept="image/*"><input class="t" id="w-imgalt" placeholder="Describe the image (for screen readers)" value="${h(p?.image?.alt || '')}" style="margin-top:6px"></div>
  <div><label class="f">Video (YouTube or Vimeo link, or upload a file up to 50 MB)</label><input class="t" id="w-video" placeholder="https://youtube.com/…" value="${h(p?.video?.url || '')}"><input type="file" id="w-vfile" accept="video/mp4,video/webm,video/quicktime" style="margin-top:6px"><input class="t" id="w-vcap" placeholder="Video caption" value="${h(p?.video?.caption || '')}" style="margin-top:6px"></div></div>
  <label class="switch" style="margin-top:12px"><input type="checkbox" id="w-feat" ${p?.featured ? 'checked' : ''}> Feature at the top of the home page</label>
  <div class="btns"><button class="b dark" data-wsave="draft">${p?.status === 'published' ? 'Save changes' : 'Save for review'}</button>${p?.status !== 'published' ? '<button class="b primary" data-wsave="publish">Publish now</button>' : ''}${p ? '<button class="b" data-wcancel>Cancel</button>' : ''}</div>
  <p class="small muted" id="w-status"></p></div>`;
}

function preview(p) {
  const d = deskOf(p.desk);
  return `<div class="preview"><div><span class="pill ${p.status}">${label[p.status] || p.status}</span>${isAgent(p) ? '<span class="pill ai">AI desk</span>' : ''}<span class="small muted">${h(d?.name || p.category || '')}</span></div>
  <h1>${h(p.title)}</h1>${p.dek ? `<p class="dek">${h(p.dek)}</p>` : ''}
  ${p.quality ? `<div class="check"><b class="s">${p.quality.score}/100</b> fact check · ${h(p.quality.verdict)}<br><span class="small">${h(p.quality.note || '')}</span>${p.quality.issues?.length ? `<ul class="small">${p.quality.issues.map((i) => `<li>${h(i)}</li>`).join('')}</ul>` : ''}</div>` : ''}
  <div class="btns">${p.status === 'review' ? `<button class="b primary" data-status="published" data-id="${p.id}">Approve and publish</button><button class="b" data-sendback="${p.id}">Send back</button><button class="b danger" data-status="rejected" data-id="${p.id}">Reject</button>` : ''}<button class="b" data-edit="${p.id}">Edit</button>${p.status === 'published' ? `<a class="b" href="/${h(p.slug)}/" target="_blank" rel="noopener">View on the site</a>` : ''}</div>
  ${p.image?.url ? `<img class="cover" src="${h(p.image.url)}" alt="${h(p.image.alt || '')}">` : ''}
  ${p.key_points?.length ? `<div class="kp"><b>The short version</b><ul>${p.key_points.map((k) => `<li>${h(k)}</li>`).join('')}</ul>${p.why ? `<p><b>Why it matters:</b> ${h(p.why)}</p>` : ''}</div>` : ''}
  <div class="body">${p.body_html || ''}</div>
  ${p.sources?.length ? `<h2>Sources</h2><ol class="small">${p.sources.map((s) => `<li><a href="${h(s.url)}" target="_blank" rel="noopener">${h(s.title || s.url)}</a> ${h(s.publisher || '')}</li>`).join('')}</ol>` : ''}
  ${p.ledger?.length ? `<h2>History</h2><ul class="feed">${p.ledger.map((l) => `<li><b>${h(l.who)}</b> ${h(l.what)}${l.at ? `<time>${ago(l.at)}</time>` : ''}</li>`).join('')}</ul>` : ''}</div>`;
}

function render() {
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  $('#n-queue').textContent = S.posts.filter((p) => p.status === 'review').length || '';
  $('#n-reports').textContent = S.feedback.filter((f) => f.status === 'open').length || '';
  const keep = $('#cmd')?.value, rep = $('#reply')?.innerHTML;
  if (tab === 'write' && $('#w-title')) return; // don't wipe a story being written
  app.innerHTML = (screens[tab] || screens.today)();
  if ($('#cmd') && keep) $('#cmd').value = keep;
  if ($('#reply') && rep) $('#reply').innerHTML = rep;
}
function go(t) { tab = t; if (t !== 'write') editing = null; history.replaceState(null, '', '#' + t); app.innerHTML = ''; render(); window.scrollTo(0, 0); }

// ---------- commands (voice and typed) ----------
async function runCommand(text) {
  if (!text.trim()) return;
  const rep = $('#reply'); rep.textContent = 'Working on it…';
  try {
    const out = await api('command', { text });
    rep.textContent = out.reply;
    speak(out.reply);
    $('#cmd').value = '';
    await load();
  } catch (e) { rep.textContent = e.message; }
}
function speak(t) { try { const s = window.speechSynthesis; if (!s) return; s.cancel(); s.speak(new SpeechSynthesisUtterance(t)); } catch {} }
function listen() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast('Voice is not available in this browser. Chrome on Android and desktop support it.'); return; }
  const r = new SR(); r.lang = 'en-US'; r.interimResults = true; r.maxAlternatives = 1;
  const mic = $('#mic'), box = $('#cmd'); mic.classList.add('live');
  r.onresult = (e) => { box.value = Array.from(e.results).map((x) => x[0].transcript).join(''); if (e.results[e.results.length - 1].isFinal) { mic.classList.remove('live'); runCommand(box.value); } };
  r.onerror = (e) => { mic.classList.remove('live'); toast(e.error === 'not-allowed' ? 'Allow the microphone for this page to use voice.' : 'Voice stopped: ' + e.error); };
  r.onend = () => mic.classList.remove('live');
  r.start();
}

// ---------- uploads ----------
async function upload(file) {
  if (file.size > 50 * 1024 * 1024) throw new Error('Files can be up to 50 MB.');
  const sig = await api('upload', { name: file.name, mime: file.type });
  const r = await fetch(sig.signedUrl, { method: 'PUT', headers: { 'content-type': file.type, 'x-upsert': 'false' }, body: file });
  if (!r.ok) throw new Error('The upload did not finish (' + r.status + ').');
  return sig.publicUrl;
}

// ---------- import from WordPress (runs in this browser) ----------
async function importWP(btn) {
  btn.disabled = true; btn.textContent = 'Copying…';
  try {
    const cfg = await fetch('/assets/config.json').then((r) => r.json());
    const API = cfg.source.replace(/\/$/, '') + '/wp-json/wp/v2/';
    const all = async (ep, q = '') => { let out = [], page = 1; for (;;) { const r = await fetch(`${API}${ep}?per_page=100&page=${page}${q}&bb_origin=${encodeURIComponent(location.host)}`, { credentials: 'omit' }); if (!r.ok) { if (page === 1 && ep === 'posts') throw new Error('brvenikbrief.com did not answer (' + r.status + ')'); break; } out = out.concat(await r.json()); if (page >= Number(r.headers.get('x-wp-totalpages') || 1)) break; page++; } return out; };
    const soft = (p) => p.catch(() => []);
    const [posts, pages, cats, tags, comments] = await Promise.all([all('posts', '&_embed=author,wp:featuredmedia'), soft(all('pages', '&_embed=author,wp:featuredmedia')), soft(all('categories')), soft(all('tags')), soft(all('comments'))]);
    const txt = (html) => { const d = new DOMParser().parseFromString(html || '', 'text/html'); return (d.body.textContent || '').replace(/\s+/g, ' ').trim(); };
    const catById = new Map(cats.map((c) => [c.id, c])), tagById = new Map(tags.map((t) => [t.id, t]));
    const data = {
      posts: posts.filter((p) => p.status === 'publish').map((p) => {
        const a = p._embedded?.author?.[0] || {}; const mapped = cfg.authors[a.slug];
        const fm = p._embedded?.['wp:featuredmedia']?.[0];
        const slugs = (p.categories || []).map((id) => catById.get(id)?.slug).filter(Boolean);
        const main = slugs.find((s) => !['uncategorized', 'featured'].includes(s)) || slugs[0] || 'uncategorized';
        return { wp_id: p.id, slug: p.slug, date: p.date, title: txt(p.title?.rendered), dek: txt(p.excerpt?.rendered).replace(/\s*\[…\]$|\s*\[&hellip;\]$/, ''), content: p.content?.rendered || '',
          category: main, extraCats: slugs.filter((s) => s !== main), tags: (p.tags || []).map((id) => tagById.get(id)?.name).filter(Boolean),
          image: fm?.source_url ? { url: fm.source_url, alt: fm.alt_text || '', sizes: Object.fromEntries(Object.entries(fm.media_details?.sizes || {}).map(([k, v]) => [k, { source_url: v.source_url }])) } : null,
          author: mapped ? { name: mapped.name, slug: mapped.slug } : (a.name && !String(a.name).includes('@') ? { name: a.name, slug: a.slug } : { name: 'Andrea Brvenik', slug: 'andrea-brvenik' }) };
      }),
      pages: pages.map((p) => ({ slug: p.slug, title: { rendered: p.title?.rendered || '' }, content: { rendered: p.content?.rendered || '' }, _embedded: p._embedded?.['wp:featuredmedia'] ? { 'wp:featuredmedia': p._embedded['wp:featuredmedia'].map((m) => ({ source_url: m.source_url, alt_text: m.alt_text, media_details: { sizes: Object.fromEntries(Object.entries(m.media_details?.sizes || {}).map(([k, v]) => [k, { source_url: v.source_url }])) } })) } : {} })),
      cats: cats.map((c) => ({ id: c.id, slug: c.slug, name: txt(c.name), parent: c.parent, count: c.count })),
      tags: tags.map((t) => ({ id: t.id, slug: t.slug, name: txt(t.name) })),
      comments: comments.map((c) => ({ post: c.post, author_name: c.author_name, date: c.date, content: { rendered: c.content?.rendered || '' } })),
    };
    const out = await api('import', { data });
    toast(`Copied ${out.count} stories from brvenikbrief.com.`);
    await load();
  } catch (e) { toast(e.message); btn.disabled = false; btn.textContent = 'Try copying again'; }
}

// ---------- events ----------
document.addEventListener('click', async (e) => {
  const t = e.target.closest('button,a,[data-open]'); if (!t) { if (e.target.id === 'sheet') $('#sheet').hidden = true; return; }
  const ds = t.dataset;
  if (ds.tab) return go(ds.tab);
  if (ds.close !== undefined) { $('#sheet').hidden = true; return; }
  if (ds.open) { e.preventDefault(); const p = S.posts.find((x) => x.id === ds.open); $('#sheet-body').innerHTML = preview(p); $('#sheet').hidden = false; return; }
  if (ds.edit) { $('#sheet').hidden = true; editing = ds.edit; tab = 'write'; app.innerHTML = writeForm(S.posts.find((x) => x.id === ds.edit)); document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === 'write')); window.scrollTo(0, 0); return; }
  if (ds.status) { t.disabled = true; $('#sheet').hidden = true; return act(() => api('status', { id: ds.id, status: ds.status }), ds.status === 'published' ? 'Published. It is live on the site within about 20 seconds.' : 'Done.'); }
  if (ds.feature) { const p = S.posts.find((x) => x.id === ds.feature); return act(() => api('save', { post: { id: p.id, featured: !p.featured } }), p.featured ? 'Removed from the top of the home page.' : 'Featured at the top of the home page.'); }
  if (ds.retry) return act(() => api('retry', { id: ds.retry }), 'Trying again.');
  if (ds.delete) { if (!confirm('Delete this draft for good?')) return; return act(() => api('delete', { id: ds.delete }), 'Deleted.'); }
  if (ds.assign) {
    const topic = $(`[data-topic="${ds.assign}"]`).value, notes = $(`[data-notes="${ds.assign}"]`).value;
    t.disabled = true; return act(() => api('assign', { desk: ds.assign, topic, notes }), 'Assigned. The desk is researching now; the story will wait for you in Approvals.');
  }
  if (ds.mode) { const desk = t.closest('[data-desk]').dataset.desk; return act(() => api('desk-mode', { desk, mode: ds.mode }), 'Desk updated.'); }
  if (ds.newdesk !== undefined) return act(() => api('add-desk', { desk: { name: $('#nd-name').value, beat: $('#nd-beat').value, color: $('#nd-color').value } }), 'Desk opened.');
  if (ds.psave !== undefined || ds.pdel !== undefined || ds.padd !== undefined) {
    const promos = JSON.parse(JSON.stringify(S.settings.promos));
    document.querySelectorAll('[data-pf]').forEach((el) => { const [i, k] = el.dataset.pf.split(':'); promos[i][k] = el.value; });
    document.querySelectorAll('[data-slot]').forEach((el) => { const [i, k] = el.dataset.slot.split(':'); const s = new Set(promos[i].slots || []); el.checked ? s.add(k) : s.delete(k); promos[i].slots = [...s]; });
    if (ds.pdel !== undefined) { if (!confirm('Remove this promotion?')) return; promos.splice(Number(ds.pdel), 1); }
    if (ds.padd !== undefined) promos.push({ id: 'p' + Date.now().toString(36), name: 'New promotion', blurb: '', url: 'https://', cta: 'Learn more', color: '#111111', active: false, slots: ['home', 'article'] });
    if (promos.some((p) => p.active && !/^https:\/\/\S+\.\S+/.test(p.url))) return toast('Each promotion that is on needs a full https link.');
    return act(() => api('setting', { key: 'promos', value: promos }), 'Promotions saved.');
  }
  if (ds.newkey !== undefined) {
    const desks = [...document.querySelectorAll('[data-akdesk]')].filter((x) => x.checked).map((x) => x.dataset.akdesk);
    try { const out = await api('agent-key', { agent: { name: $('#ak-name').value, owner: $('#ak-owner').value, canPromote: $('#ak-promo').checked, desks, dailyLimit: $('#ak-limit').value } }); await load(); S.newKey = out; render(); window.scrollTo(0, 0); } catch (err) { toast(err.message); }
    return;
  }
  if (ds.neweditor !== undefined) {
    try { const out = await api('agent-key', { agent: { kind: 'editor', name: $('#ek-name').value, owner: $('#ek-owner').value } }); await load(); S.newKey = out; render(); window.scrollTo(0, 0); } catch (err) { toast(err.message); }
    return;
  }
  if (ds.ce) return act(() => api('chief-editor', { on: ds.ce === '1' }), ds.ce === '1' ? 'Chief editor role is on.' : 'Chief editor role is off. Editor keys stop working until you switch it on.');
  if (ds.pdec) return act(() => api('promo-decision', { id: ds.pdec, decision: ds.d }), ds.d === 'approve' ? 'Approved. The promotion is updated.' : 'Declined.');
  if (ds.sendback) { const note = prompt('What should the writer fix? (they will see this note)'); if (!note) return; $('#sheet').hidden = true; return act(() => api('status', { id: ds.sendback, status: 'returned', note }), 'Sent back to the writer with your note.'); }
  if (ds.copykey !== undefined) { try { await navigator.clipboard.writeText($('#newkey').value); toast('Key copied.'); } catch { $('#newkey').select(); toast('Select the key and copy it.'); } return; }
  if (ds.dismisskey !== undefined) { S.newKey = null; render(); return; }
  if (ds.keyset) return act(() => api('agent-key-set', { agent: { id: ds.keyset, active: ds.keyon === '1' } }), ds.keyon === '1' ? 'Key turned on.' : 'Key turned off. That agent can no longer send stories.');
  if (ds.fb) return act(() => api('feedback-status', { id: Number(ds.fb), status: ds.fs }), 'Updated.');
  if (ds.ssave !== undefined) {
    const s = { ...S.settings.site, editorName: $('#s-editor').value.trim() || 'Editor', breaking: { on: $('#s-bon').checked, text: $('#s-btext').value, url: $('#s-burl').value }, askEnabled: $('#s-ask').checked,
      agentDailyLimit: Number($('#s-limit').value) || 0, autoPublishMinScore: Number($('#s-min').value) || 85, standards: $('#s-std').value,
      collaborators: $('#s-collab').value.split('\n').map((l) => l.split(',')).filter((x) => x[0].trim()).map(([n, ...r]) => ({ name: n.trim(), role: r.join(',').trim() })) };
    return act(() => api('setting', { key: 'site', value: s }), 'Settings saved.');
  }
  if (ds.import !== undefined) return importWP(t);
  if (ds.x) {
    e.preventDefault(); $('#w-body').focus();
    const cmds = { bold: ['bold'], italic: ['italic'], h2: ['formatBlock', 'h2'], p: ['formatBlock', 'p'], ul: ['insertUnorderedList'], quote: ['formatBlock', 'blockquote'] };
    if (ds.x === 'link') { const u = prompt('Link address (https://…)'); if (u && /^https?:\/\//.test(u)) document.execCommand('createLink', false, u); return; }
    if (ds.x === 'img') { const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*'; f.onchange = async () => { try { $('#w-status').textContent = 'Uploading image…'; const u = await upload(f.files[0]); $('#w-body').focus(); document.execCommand('insertHTML', false, `<img src="${u}" alt="">`); $('#w-status').textContent = ''; } catch (err) { toast(err.message); } }; f.click(); return; }
    document.execCommand(...cmds[ds.x]); return;
  }
  if (ds.wcancel !== undefined) { editing = null; return go('stories'); }
  if (ds.wsave) {
    const st = $('#w-status'); t.disabled = true;
    try {
      const old = editing ? S.posts.find((x) => x.id === editing) : null;
      let image = old?.image || null;
      const f = $('#w-img').files[0]; if (f) { st.textContent = 'Uploading the image…'; image = { url: await upload(f), alt: $('#w-imgalt').value }; }
      else if (image) image = { ...image, alt: $('#w-imgalt').value };
      let video = $('#w-video').value.trim() ? { url: $('#w-video').value.trim(), caption: $('#w-vcap').value } : null;
      const vf = $('#w-vfile').files[0]; if (vf) { st.textContent = 'Uploading the video…'; video = { url: await upload(vf), caption: $('#w-vcap').value }; }
      st.textContent = 'Saving…';
      const deskSlug = $('#w-desk').value;
      const post = { id: editing || undefined, title: $('#w-title').value, dek: $('#w-dek').value, why: $('#w-why').value, key_points: $('#w-kp').value.split('\n').map((x) => x.trim()).filter(Boolean),
        body_html: $('#w-body').innerHTML, image, video, featured: $('#w-feat').checked, promo_id: $('#w-promo').value || null, authorName: editor() };
      if (deskSlug.startsWith('cat:')) post.category = deskSlug.slice(4); else if (deskSlug) { post.desk = deskSlug; post.category = deskOf(deskSlug)?.category; }
      const saved = (await api('save', { post })).post;
      if (ds.wsave === 'publish' && saved.status !== 'published') await api('status', { id: saved.id, status: 'published' });
      editing = null; toast(ds.wsave === 'publish' ? 'Published.' : 'Saved.'); await load(); go(ds.wsave === 'publish' ? 'stories' : 'queue');
    } catch (err) { st.textContent = err.message; t.disabled = false; }
    return;
  }
  if (t.id === 'mic') return listen();
  if (t.id === 'go') return runCommand($('#cmd').value);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'cmd') runCommand(e.target.value); if (e.key === 'Escape') $('#sheet').hidden = true; });
document.addEventListener('input', (e) => { if (e.target.id === 'filter') { screens._f = e.target.value; const pos = e.target.selectionStart; render(); const f = $('#filter'); f.focus(); f.setSelectionRange(pos, pos); } });
document.addEventListener('change', (e) => {
  if (e.target.dataset.pon !== undefined) { const promos = JSON.parse(JSON.stringify(S.settings.promos)); promos[e.target.dataset.pon].active = e.target.checked; act(() => api('setting', { key: 'promos', value: promos }), e.target.checked ? 'Promotion on.' : 'Promotion off.'); }
  if (e.target.id === 'w-img' && e.target.files[0]) { const u = URL.createObjectURL(e.target.files[0]); $('#w-imgprev').outerHTML = `<img src="${u}" id="w-imgprev" style="width:100%;max-height:180px;object-fit:cover;border-radius:6px">`; }
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && S) load(); });
load();
