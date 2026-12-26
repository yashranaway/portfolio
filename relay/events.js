import { sum } from './days.js'

// Claude Code and Codex both have OpenTelemetry built in. This reads the few events we need
// out of what they send and ignores the rest. Prompts and replies are never in it by default.
const value = v => v && Object.values(v)[0]
const int = n => Math.min(1e8, Math.max(0, Math.trunc(Number(n)) || 0)) // no single reply is bigger
const micros = usd => Math.min(1e10, Math.max(0, Math.round(Number(usd) * 1e6) || 0))

/** One OTLP/JSON request to [{ tool, agent, helper, at, kind, call?, id?, tokens?, model?, fast? }] */
export function read(body) {
  const out = []
  for (const r of body.resourceLogs ?? []) for (const s of r.scopeLogs ?? []) for (const record of s.logRecords ?? []) {
    const a = Object.fromEntries((record.attributes ?? []).map(x => [x.key, value(x.value)]))
    const at = Date.parse(a['event.timestamp'])
    const event = at && (a['session.id'] ? claude(a) : a['conversation.id'] ? codex(a) : null)
    if (event) out.push({ at, ...event })
  }
  return out
}

function claude(a) {
  const base = { tool: 'claude', agent: a['session.id'] + (a.agent_id ? '/' + a.agent_id : ''), helper: !!a.agent_id }
  switch (a['event.name']) {
    case 'user_prompt': return { ...base, kind: 'start' }
    case 'tool_decision': return { ...base, kind: a.decision === 'reject' ? 'said' : 'call', call: a.tool_use_id }
    case 'tool_result': return { ...base, kind: 'result', call: a.tool_use_id }
    case 'subagent_completed': return a.agent_id ? { ...base, kind: 'end' } : null
    case 'api_error': // it gave up, or a person has to step in
    case 'assistant_response': return { ...base, kind: 'said' }
    case 'api_request': return { ...base, kind: 'said', id: a.request_id ?? `${a['session.id']}:${a['event.timestamp']}:${a['event.sequence']}`,
      tokens: [...[a.input_tokens, a.output_tokens, a.cache_creation_tokens, a.cache_read_tokens].map(int), micros(a.cost_usd)] }
  }
  return null
}

function codex(a) {
  const base = { tool: 'codex', agent: a['conversation.id'], helper: false }
  switch (a['event.name']) {
    case 'codex.user_prompt': return { ...base, kind: 'start' }
    case 'codex.tool_decision': return { ...base, kind: /denied|abort|reject/i.test(a.decision) ? 'said' : 'call', call: a.call_id }
    case 'codex.tool_result': return { ...base, kind: 'result', call: a.call_id }
    case 'codex.api_request': return a['error.message'] ? { ...base, kind: 'said' } : null // it tries again within seconds, or gives up
    case 'codex.turn_cost': return { ...base, kind: 'end' }
    case 'codex.sse_event': {
      // A subagent is a conversation of its own, and its first sign of life is a reply beginning.
      if (a['event.kind'] === 'response.created') return { ...base, kind: 'reply' }
      if (a['event.kind'] !== 'response.completed' || a.input_token_count == null) return null
      // Codex counts cached tokens inside input. We keep the four apart.
      const [all, output, written, cached] = [a.input_token_count, a.output_token_count, a.cache_write_token_count, a.cached_token_count].map(int)
      return { ...base, kind: 'said', id: `${a['conversation.id']}:${a['event.timestamp']}`, tokens: [Math.max(0, all - cached - written), output, written, cached],
        model: String(a.model ?? '').slice(0, 60), fast: /^(fast|priority)$/i.test(a.service_tier) } // it doesn't say what it cost
    }
  }
  return null
}

const MINUTE = 60_000
const PACE = 2 * MINUTE

/** Follow one agent through an event. `until` is when we stop believing it's working. */
export function follow(agent, e) {
  const a = agent ?? { tool: e.tool, helper: e.helper, last: 0, until: 0, open: [], uses: [] }
  if (e.tokens) a.uses = [...a.uses.filter(([at]) => e.at - at < PACE), [e.at, sum(e.tokens)]]
  if (e.kind === 'call' && e.call) a.open = [...new Set([...a.open, e.call])]
  if (e.kind === 'result') a.open = a.open.filter(c => c !== e.call)
  if (e.kind === 'start' || e.kind === 'end') a.open = []
  a.last = Math.max(a.last, e.at)
  a.until = e.kind === 'end' ? a.last
    : a.open.length ? a.last + 30 * MINUTE // a tool is running, and may take a while
    : e.kind === 'said' ? a.last + 20_000 // done, unless it goes straight on
    : a.last + 5 * MINUTE // the model is thinking
  return a
}

export const pace = (a, now) => Math.round(a.uses.filter(([at]) => now - at < PACE).reduce((s, [, n]) => s + n, 0) / (PACE / MINUTE))
