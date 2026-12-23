// One place for Claude calls. By default they go through Vercel AI Gateway,
// signed with this deployment's Vercel OIDC token (the team's monthly AI Gateway
// credit pays). Set BRIEF_AI=direct to use ANTHROPIC_API_KEY instead.
import Anthropic from '@anthropic-ai/sdk';

const DIRECT = process.env.BRIEF_AI === 'direct';
export const MODEL = process.env.BRIEF_MODEL || (DIRECT ? 'claude-opus-5-6' : 'anthropic/claude-opus-5.6');
export const hasAI = () => true;
export const via = DIRECT ? 'Anthropic API' : 'Vercel AI Gateway';

export function ai(token) {
  if (DIRECT) return new Anthropic({ maxRetries: 2, timeout: 240_000 });
  return new Anthropic({ apiKey: token || process.env.VERCEL_OIDC_TOKEN, baseURL: 'https://ai-gateway.vercel.sh', maxRetries: 2, timeout: 240_000 });
}

function friendly(e) {
  const s = e?.status;
  console.error('AI call failed', s, e?.message);
  if (s === 402) return new Error('The AI Gateway credit for this month is used up, so agents are paused until it renews.');
  if (s === 401 || s === 403) return new Error('The AI service did not accept this deployment\'s sign-in (' + String(e?.message || '').slice(0, 200) + ').');
  if (s === 429) return new Error('The AI service is busy. Please try again in a minute.');
  return e;
}

export async function create(token, params) {
  const body = { ...params };
  if (DIRECT) { body.betas = ['server-side-fallback-2026-07-01']; body.fallbacks = 'default'; }
  try { return DIRECT ? await ai(token).beta.messages.create(body) : await ai(token).messages.create(body); }
  catch (e) { throw friendly(e); }
}

// Messages call; resumes paused server-tool turns.
export async function ask({ token, system, messages, tools, effort = 'medium', max_tokens = 16000, format }) {
  const params = {
    model: MODEL, max_tokens, system, messages: [...messages],
    output_config: { effort, ...(format ? { format: { type: 'json_schema', schema: format } } : {}) },
    ...(tools ? { tools } : {}),
  };
  let res, container, usage = { input: 0, output: 0, searches: 0 };
  for (let i = 0; i < 6; i++) {
    res = await create(token, { ...params, ...(container ? { container } : {}) });
    usage.input += res.usage?.input_tokens || 0;
    usage.output += res.usage?.output_tokens || 0;
    usage.searches += res.usage?.server_tool_use?.web_search_requests || 0;
    if (res.container?.id) container = res.container.id;
    if (res.stop_reason !== 'pause_turn') break;
    params.messages.push({ role: 'assistant', content: res.content });
  }
  return { res, usage };
}

export const textOf = (res) => res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');

export async function askJSON(opts) {
  let last = '';
  for (let i = 0; i < 2; i++) {
    const { res, usage } = await ask(opts);
    if (res.stop_reason === 'refusal') throw new Error('The model declined this request.');
    last = res.stop_reason;
    if (res.stop_reason === 'end_turn') {
      const t = textOf(res).trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
      try { return { data: JSON.parse(t), usage }; } catch { last = 'unreadable answer'; }
    }
  }
  throw new Error('The model did not return a usable answer (' + last + ').');
}

// Rough cost in US dollars for Opus 5.6 ($4 in / $20 out per million tokens, $10 per thousand searches).
export const cost = (u) => Math.round(((u.input * 4 + u.output * 20) / 1e6 + (u.searches || 0) * 0.01) * 100) / 100;
