// Adapted from ShriKaranHanda/gents at 84a61c3. Deploy separately with Wrangler from relay/.
// Listens to your agents, keeps the numbers, and pushes them to everyone looking.
import { DurableObject } from 'cloudflare:workers'
import { card } from './card.js'
import { clean, cleanPrices } from './days.js'
import { Activity, direct } from './activity.js'
import { cloudKey } from './key.js'
import { read } from './events.js'

const open = { 'access-control-allow-origin': '*' }

const FRESH = 5_000
let cached // each Cloudflare machine asks for the numbers about once every five seconds

async function picture(call) {
  if (!cached || Date.now() - cached.at > FRESH) cached = { state: await call('state'), at: Date.now() }
  return cached.state
}

export default {
  async fetch(req, env, ctx) {
    const { pathname, searchParams } = new URL(req.url)
    const call = async (method, ...args) => {
      try {
        return await env.SITE.getByName('main')[method](...args)
      } catch (error) {
        // Cloudflare can refuse even a storage-free object invocation for the
        // rest of the quota window. Keep both ingestion and reads available.
        if (!String(error).includes('Exceeded allowed rows')) throw error
        return direct(env, method, args, ctx)
      }
    }

    // Writing, or reading more than the public may, takes the key.
    const [, source, what] = pathname.match(/^\/from\/([a-z0-9-]{1,40})(?:\/(v1\/logs|history))?$/) ?? []
    if (source || pathname === '/sources' || pathname === '/delay' || pathname === '/prices') {
      const given = req.headers.get('authorization') ?? ''
      const owner = env.KEY && await same(given, `Bearer ${env.KEY}`)
      // Cloud agents get a lesser key, made from yours. All it can do is report as "cloud".
      const cloud = !owner && env.KEY && source === 'cloud' && what === 'v1/logs' && req.method === 'POST' && await same(given, `Bearer ${await cloudKey(env.KEY)}`)
      if (!owner && !cloud) return new Response('Wrong key', { status: 401 })
      if (pathname === '/sources') return Response.json(await call('sources'))
      if (source && req.method === 'DELETE') return Response.json(await call('forget', source, searchParams.get('day')))
      if (req.method !== 'POST') return new Response('Not found', { status: 404 })
      let body
      try { body = await req.json() } catch { return new Response('JSON only', { status: 400 }) }
      if (pathname === '/delay') await call('delay', body.minutes)
      else if (pathname === '/prices') await call('prices', cleanPrices(body.prices))
      else if (what === 'history') await call('history', source, clean(body.days), body.zone)
      else if (what) {
        const events = read(body)
        if (events.length) await call('hear', source, events)
      }
      return Response.json({})
    }

    if (!['/live', '/state', '/card.svg'].includes(pathname)) return new Response('Not found', { status: 404 })
    const { success } = await env.READS.limit({ key: req.headers.get('cf-connecting-ip') ?? '' })
    if (!success) return new Response('Slow down', { status: 429, headers: { ...open, 'retry-after': '60' } })
    if (pathname === '/live') {
      if (req.headers.get('upgrade') !== 'websocket') return new Response('WebSocket only', { status: 426 })
      return call('fetch', req)
    }
    if (pathname === '/state') return Response.json(await picture(call), { headers: { ...open, 'cache-control': 'public, max-age=10' } })
    return new Response(card(await picture(call), searchParams.get('accent'), searchParams.get('show'), searchParams.get('cents')), { headers: { ...open, 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=300' } })
  },
}

async function same(a, b) {
  const [x, y] = await Promise.all([a, b].map(s => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))))
  return crypto.subtle.timingSafeEqual(x, y)
}

// One object serializes both machines' updates. Push them immediately, but
// checkpoint at most once per ten seconds instead of writing for every event.
export class Site extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.activity = new Activity(env, ctx)
    ctx.blockConcurrencyWhile(() => this.activity.load())
  }

  state() { return this.activity.state() }
  sources() { return this.activity.sources() }
  forget(source, day) { return this.activity.forget(source, day) }
  history(source, days, zone) { return this.activity.history(source, days, zone) }
  prices(prices) { return this.activity.prices(prices) }
  delay(minutes) { return this.activity.delay(minutes) }
  hear(source, events) { return this.activity.hear(source, events) }
  fetch() { return this.activity.fetch() }
  webSocketMessage() {}
  webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code) } catch { /* already closed */ } }
}
