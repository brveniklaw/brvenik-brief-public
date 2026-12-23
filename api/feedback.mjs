// Readers' error reports, read by the editor in the newsroom.
import { dataClient } from '../lib/data.mjs';
import { json, limited } from '../lib/http.mjs';

export async function POST(request) {
  if (limited(request, 'fb', 5, 3600_000)) return json({ error: 'Too many reports from this address. Please try again later.' }, 429);
  let b; try { b = await request.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const message = String(b.message || '').trim();
  if (message.length < 5) return json({ error: 'Please say what looks wrong.' }, 400);
  await dataClient(request).call('addFeedback', { slug: String(b.slug || ''), kind: 'correction', message, contact: b.contact || null });
  return json({ ok: true });
}
