// One place for Claude calls. Uses the project's ANTHROPIC_API_KEY.
import Anthropic from '@anthropic-ai/sdk';

export const MODEL = process.env.BRIEF_MODEL || 'claude-opus-5-6';
let client;
export const hasAI = () => !!process.env.ANTHROPIC_API_KEY;
export function ai() {
  if (!client) client = new Anthropic({ maxRetries: 2, timeout: 240_000 });
  return client;
}

// Messages call with server-side refusal fallback; resumes paused server-tool turns.
export async function ask({ system, messages, tools, effort = 'medium', max_tokens = 16000, format }) {
  const params = {
    model: MODEL, max_tokens, system, messages: [...messages],
    output_config: { effort, ...(format ? { format: { type: 'json_schema', schema: format } } : {}) },
    betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    ...(tools ? { tools } : {}),
  };
  let res, container, usage = { input: 0, output: 0, searches: 0 };
  for (let i = 0; i < 6; i++) {
    res = await ai().beta.messages.create({ ...params, ...(container ? { container } : {}) });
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
  for (let i = 0; i < 2; i++) {
    const { res, usage } = await ask(opts);
    if (res.stop_reason === 'refusal') throw new Error('The model declined this request.');
    if (res.stop_reason === 'end_turn') {
      try { return { data: JSON.parse(textOf(res)), usage }; } catch { /* retry */ }
    }
  }
  throw new Error('The model did not return a usable answer.');
}

// Rough cost in US dollars for Opus 5.6 ($4 in / $20 out per million tokens, $10 per thousand searches).
export const cost = (u) => Math.round(((u.input * 4 + u.output * 20) / 1e6 + (u.searches || 0) * 0.01) * 100) / 100;
