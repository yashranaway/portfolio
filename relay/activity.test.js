import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { Activity, direct } from './activity.js'

function database(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'))
  return {
    DB: {
      prepare(sql) {
        const statement = db.prepare(sql)
        return {
          first: () => statement.get(),
          bind: (...args) => ({ run: () => ({ meta: statement.run(...args) }) }),
        }
      },
    },
  }
}

const event = id => ({
  id, agent: 'private-session', at: Date.now(), kind: 'said', tool: 'claude',
  tokens: [10, 20, 30, 40, 500_000],
})

test('simultaneous fallback uploads survive contention and retries', async t => {
  const env = database(t)
  await Promise.all(['a', 'b'].map(source => direct(env, 'hear', [source, [event(source)]])))
  await direct(env, 'hear', ['a', [event('a')]])
  const state = await direct(env, 'state', [])
  assert.equal(state.days[state.today].claude, 200)
  assert.equal(state.cost[state.today].claude, 1)
  assert.equal(state.agents.length, 2)
  assert(!JSON.stringify(state).includes('private-session'))
})

test('pushes immediately but batches writes and recovers after a restart', async t => {
  const env = database(t)
  const frames = []
  const ctx = {
    blockConcurrencyWhile: fn => fn(),
    getWebSockets: () => [{ send: frame => frames.push(JSON.parse(frame)) }],
  }
  const site = new Activity(env, ctx)
  t.after(() => { clearTimeout(site.pending); clearTimeout(site.expiry) })
  await site.load()
  await site.hear('a', [event('1')])
  const pending = site.pending
  await site.hear('a', [event('2')])
  assert.equal(site.pending, pending)
  assert.equal(frames.length, 2)
  assert.equal(frames[1].days[frames[1].today].claude, 200)
  assert.deepEqual((await direct(env, 'state', [])).days, {})
  await site.save()
  const restored = new Activity(env)
  await restored.load()
  await restored.hear('a', [event('2')])
  assert.equal(restored.sources().a.tokens, 200)
})
