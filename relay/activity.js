import { add, combine, larger, price, sum } from './days.js'
import { follow, pace } from './events.js'

const MOST = 21 // past 20 the page says "20+", so that's all it's told

// Reuse the widget's partial update format. A deletion needs a full snapshot
// because the widget merges partial reports by date.
export function changes(previous, state) {
  if (!previous || Object.keys(previous.days).some(day => !(day in state.days))) return state
  const days = {}, cost = {}
  for (const day in state.days) {
    if (JSON.stringify(state.days[day]) === JSON.stringify(previous.days[day]) &&
        JSON.stringify(state.cost[day]) === JSON.stringify(previous.cost[day])) continue
    days[day] = state.days[day]
    cost[day] = state.cost[day] ?? {}
  }
  return { ...state, part: true, days, cost }
}

const updates = 'http://gents/updates'

// A notification has no payload. Read committed data even if notifications
// arrive out of order or the stream combines several writes into one chunk.
async function subscribe(env, server, send) {
  const controller = new AbortController()
  const stop = () => controller.abort()
  server.addEventListener('close', stop)
  const date = new Date().getUTCDate()
  let timeout = setTimeout(stop, 3000)
  try {
    const response = await env.NOTIFY.fetch(updates, { signal: controller.signal })
    if (!response.ok) throw new Error('Notification service unavailable')
    for await (const chunk of response.body) {
      clearTimeout(timeout)
      if (server.readyState !== WebSocket.OPEN) return
      // Reconnect to the primary push service after the quota resets.
      if (date !== new Date().getUTCDate()) return server.close(1000, 'Reconnect')
      timeout = setTimeout(stop, 40_000)
      if (chunk.length) await send()
    }
  } finally {
    clearTimeout(timeout)
    server.removeEventListener('close', stop)
    stop()
  }
}

// Without the single writer, compare-and-swap the checkpoint to prevent
// concurrent uploads from overwriting one another.
export async function direct(env, method, args, ctx) {
  if (method === 'fetch') {
    const [client, server] = Object.values(new WebSocketPair())
    server.accept()
    let previous, timer, polls = 0
    const send = async () => {
      const state = await direct(env, 'state', [])
      if (server.readyState !== WebSocket.OPEN) return
      server.send(JSON.stringify(changes(previous, state)))
      previous = state
    }
    // Retry the stream every ten seconds while falling back to polling.
    const listen = () => subscribe(env, server, send).then(poll, poll)
    const poll = async () => {
      if (server.readyState !== WebSocket.OPEN) return
      try { await send() } catch { return server.close(1011, 'Reconnect') }
      timer = setTimeout(++polls % 5 === 0 ? listen : poll, 2000)
    }
    server.addEventListener('close', () => clearTimeout(timer))
    await send()
    listen()
    return new Response(null, { status: 101, webSocket: client })
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    const site = new Activity(env)
    await site.load(method === 'state')
    const result = await site[method](...args)
    if (method === 'state' || method === 'sources') return result
    const update = await env.DB.prepare('UPDATE checkpoint SET data = ? WHERE id = 1 AND data = ?')
      .bind(site.serialize(), site.previous).run()
    if (update.meta.changes) {
      if (env.NOTIFY) ctx.waitUntil(env.NOTIFY.fetch(updates, { method: 'POST' }))
      return result
    }
  }
  throw new Error('Concurrent updates to usage checkpoint')
}

export class Activity {
  constructor(env, ctx) {
    this.env = env
    this.ctx = ctx
  }

  async load(readOnly = false) {
    // The retry window is the largest part of the checkpoint. Only writers need it.
    const sql = readOnly
      ? "SELECT json_remove(data, '$.seen', '$.prices') AS data FROM checkpoint WHERE id = 1"
      : 'SELECT data FROM checkpoint WHERE id = 1'
    const row = await this.env.DB.prepare(sql).first()
    this.previous = row.data
    this.data = JSON.parse(row.data)
    this.agents = new Map(this.data.agents)
    this.seen = new Set(this.data.seen)
    this.scheduleExpiry()
  }

  serialize() {
    return JSON.stringify({ ...this.data, agents: [...this.agents], seen: [...this.seen] })
  }

  queueSave() {
    if (!this.ctx) return
    this.pending ??= setTimeout(() => {
      this.pending = null
      this.ctx.waitUntil(this.save().catch(() => this.queueSave()))
    }, 10_000)
  }

  async save() {
    if (!this.ctx) return
    clearTimeout(this.pending)
    this.pending = null
    const data = this.serialize()
    // Serialize saves even when an explicit import arrives during a checkpoint.
    await this.ctx.blockConcurrencyWhile(async () => {
      await this.env.DB.prepare('INSERT INTO checkpoint VALUES(1, ?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind(data).run()
    })
  }

  day(at) {
    return new Date(at).toLocaleDateString('en-CA', { timeZone: this.data.zone })
  }

  rows() {
    return Object.entries(this.data.usage).flatMap(([source, days]) =>
      Object.entries(days).flatMap(([day, tools]) =>
        Object.entries(tools).map(([tool, n]) => ({ source, day, tool, n }))))
  }

  async hear(source, events) {
    const now = Date.now(), changed = new Set()
    for (const e of events) {
      if (now - e.at > 86_400_000 || e.at - now > 300_000) continue
      if (e.tokens) {
        if (this.seen.has(e.id)) continue
        this.seen.add(e.id)
        // Bound the retry window so the checkpoint stays small.
        if (this.seen.size > 2048) this.seen.delete(this.seen.values().next().value)
        const day = this.day(e.at)
        const days = this.data.usage[source] ??= {}
        const tools = days[day] ??= {}
        tools[e.tool] = add(tools[e.tool], e.tokens.length > 4 ? e.tokens : this.priced(e))
        changed.add(day)
        this.days = null
      }
      const id = source + '/' + e.agent
      this.agents.set(id, follow(this.agents.get(id), e))
    }
    this.queueSave()
    await this.tell([...changed])
  }

  async prices(prices) {
    if (Object.keys(prices).length) this.data.prices = prices
    await this.save()
  }

  priced({ tool, tokens, model, fast }) {
    let cost = price(tokens, model, fast, this.data.prices)
    if (cost == null) {
      const known = this.rows().filter(r => r.tool === tool && r.n[4])
      const volume = known.reduce((s, r) => s + sum(r.n), 0)
      if (volume) cost = Math.round(sum(tokens) * known.reduce((s, r) => s + r.n[4], 0) / volume)
    }
    return cost == null ? tokens : [...tokens, cost]
  }

  async history(source, days, zone) {
    if (zone) {
      new Intl.DateTimeFormat('en', { timeZone: zone })
      this.data.zone = zone
    }
    const existing = this.data.usage[source] ??= {}
    for (const [day, tools] of Object.entries(days)) {
      const saved = existing[day] ??= {}
      for (const [tool, n] of Object.entries(tools)) saved[tool] = larger(saved[tool], n)
    }
    this.days = null
    await this.save()
    await this.tell(null)
  }

  sources() {
    const out = {}
    for (const { source, day, tool, n } of this.rows()) {
      const s = out[source] ??= { tokens: 0, days: 0, biggest: { tokens: 0 } }
      const tokens = sum(n)
      s.tokens += tokens
      s.days++
      if (tokens > s.biggest.tokens) s.biggest = { day, tool, tokens }
    }
    return out
  }

  async forget(source, day) {
    const gone = this.rows().filter(r => r.source === source && (!day || r.day === day))
    if (day) delete this.data.usage[source]?.[day]
    else {
      delete this.data.usage[source]
      for (const id of this.agents.keys()) if (id.startsWith(source + '/')) this.agents.delete(id)
    }
    this.days = null
    await this.delay(this.data.delay ?? 0)
    return gone.map(r => ({ day: r.day, tool: r.tool, tokens: sum(r.n) }))
  }

  async delay(minutes) {
    this.data.delay = Math.min(1440, Math.max(0, Math.trunc(minutes) || 0))
    await this.env.DB.prepare('DELETE FROM past').run()
    this.lastSnapshot = 0
    await this.save()
    await this.tell(null)
  }

  async state(now = Date.now()) {
    const delay = this.data.delay
    if (!delay) return this.present(now)
    const row = await this.env.DB.prepare('SELECT state FROM past WHERE at <= ? ORDER BY at DESC LIMIT 1').bind(now - delay * 60_000).first()
    if (row) return { ...JSON.parse(row.state), now, delay }
    const s = this.present(now), { [s.today]: _, ...days } = s.days, { [s.today]: __, ...cost } = s.cost
    return { ...s, delay, agents: [], last: null, days, cost }
  }

  present(now) {
    const agents = [...this.agents.values()].filter(a => a.until > now)
      .sort((a, b) => a.tool.localeCompare(b.tool) || a.helper - b.helper)
      .slice(0, MOST).map(a => ({ tool: a.tool, helper: a.helper, pace: pace(a, now) }))
    this.days ??= combine(this.rows())
    return { v: 5, now, at: now, today: this.day(now), agents, last: this.data.last ?? null, ...this.days }
  }

  // Only connected viewers need an update when an agent goes idle.
  scheduleExpiry() {
    clearTimeout(this.expiry)
    const now = Date.now()
    let next = Infinity
    for (const [id, agent] of this.agents) {
      if (agent.until <= now) this.agents.delete(id)
      else next = Math.min(next, agent.until)
    }
    if (this.ctx?.getWebSockets().length) {
      if (this.data.delay) next = Math.min(next, now + 60_000)
      if (Number.isFinite(next)) this.expiry = setTimeout(() => this.tell([]), next - now + 100)
    }
  }

  async tell(changed) {
    this.scheduleExpiry()
    const now = Date.now(), last = this.data.last
    if (this.agents.size) this.data.last = { n: Math.max(last && now - last.at < 1_800_000 ? last.n : 0, Math.min(this.agents.size, MOST)), at: now }
    if (this.data.delay) {
      if (now - (this.lastSnapshot ?? 0) >= 60_000) {
        this.lastSnapshot = now
        const db = this.env.DB
        await db.batch([
          db.prepare('INSERT INTO past VALUES (?, ?)').bind(now, JSON.stringify(this.present(now))),
          db.prepare('DELETE FROM past WHERE at < (SELECT max(at) FROM past WHERE at <= ?)').bind(now - this.data.delay * 60_000)
        ])
      }
      changed = null
    }
    const sockets = this.ctx?.getWebSockets() ?? []
    if (!sockets.length) return
    const s = await this.state(now)
    const only = all => Object.fromEntries(changed.map(d => [d, all[d]]))
    const message = JSON.stringify(changed ? { ...s, part: true, days: only(s.days), cost: only(s.cost) } : s)
    for (const ws of sockets) { try { ws.send(message) } catch { /* disconnected */ } }
  }

  async fetch() {
    if (this.ctx.getWebSockets().length >= 5000) return new Response('Full', { status: 503 })
    const state = await this.state()
    const [client, server] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(server)
    server.send(JSON.stringify(state))
    this.scheduleExpiry()
    return new Response(null, { status: 101, webSocket: client })
  }
}
