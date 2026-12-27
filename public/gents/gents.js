// <a-gents src="https://your-relay"></a-gents>
// Whatever the relay sends is shown as text and numbers, never run or parsed as HTML.
import { beneath, big, brand, crowd, heat, measure, money, nameOf, short, totals } from './heat.js'

const HERE = new URL('.', import.meta.url).origin
const ROLL_MS = 45_000
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`
const date = (day, options) => new Date(day).toLocaleDateString('en', { timeZone: 'UTC', ...options })
const period = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' })
const make = (tag, props) => Object.assign(document.createElement(tag), props)

function ago(ms) {
  const m = Math.round(ms / 60_000)
  if (m < 1) return 'just now'
  if (m < 60) return `${plural(m, 'minute')} ago`
  if (m < 36 * 60) return `${plural(Math.round(m / 60), 'hour')} ago`
  return `${plural(Math.round(m / 1440), 'day')} ago`
}

// Everything is sized in ems of the page's own text, and the number is a real heading in the
// page itself, so it takes whatever style the page gives its headings.
const css = `
:host { --accent:light-dark(#0071e3,#2997ff); --soft:color-mix(in oklab,currentColor 66%,transparent); --empty:color-mix(in oklab,currentColor 12%,transparent);
  --cell:.72em; --gap:.18em; --radius:28%; --align:start;
  display:block; text-align:var(--align); font-variant-numeric:tabular-nums; }
* { box-sizing:border-box; margin:0; }
.top { display:flex; justify-content:space-between; align-items:flex-start; gap:.3em 1em; }
.top.wide { justify-content:var(--align); }
.brand { --name:max(.95em,13px); display:block; flex:none; }
.brand svg { height:calc(var(--name) * ${brand.height / 1000}); vertical-align:calc(var(--name) * ${(brand.base - brand.height) / 1000}); overflow:visible; fill:currentColor; }
.now { display:flex; align-items:center; justify-content:var(--align); flex-wrap:wrap; gap:.3em .6em; }
.dots { display:flex; justify-content:var(--align); flex-wrap:wrap; gap:.3em; }
.dots i { width:.6em; height:.6em; border-radius:50%; background:var(--dot,var(--accent)); animation:breathe var(--t) ease-in-out infinite, arrive .5s cubic-bezier(.2,1.6,.4,1); }
.dots.idle i { background:none; border:1.5px solid var(--soft); animation:none; opacity:.6; }
@keyframes breathe { 50% { opacity:.35; } }
@keyframes arrive { from { transform:scale(0); } }
::slotted(h2) { margin:0 !important; padding:0 !important; border:0 !important; white-space:nowrap; }
.soft { color:var(--soft); }
.chart { display:grid; justify-content:var(--align); }
.map { display:grid; grid-auto-flow:column; grid-template-rows:repeat(7,var(--cell)); grid-auto-columns:var(--cell); gap:var(--gap); margin-top:1em; touch-action:pan-y; cursor:default; }
.map i { border-radius:var(--radius); background:var(--empty); transition:background .3s; }
.map .l1 { background:var(--level-1,color-mix(in oklab,var(--accent) 26%,var(--empty))); }
.map .l2 { background:var(--level-2,color-mix(in oklab,var(--accent) 50%,var(--empty))); }
.map .l3 { background:var(--level-3,color-mix(in oklab,var(--accent) 75%,var(--empty))); }
.map .l4 { background:var(--level-4,var(--accent)); }
.map .on { outline:2px solid currentColor; outline-offset:1px; }
.months { position:relative; height:1.2em; margin-top:.35em; line-height:1.2; }
.months span { position:absolute; }
.months small { font-size:.8em; }
.tools { display:flex; justify-content:var(--align); flex-wrap:wrap; gap:0 1.4em; margin-top:.5em; }
button { all:unset; cursor:pointer; padding:.3em 0; transition:opacity .2s; }
button b { font-weight:500; }
.tools.picked button:not([aria-pressed=true]) { opacity:.45; }
.brand a { position:relative; color:inherit; border-radius:4px; white-space:nowrap; }
.brand a::after { content:""; position:absolute; inset:-.6em -.5em; } /* easier to tap */
.brand .star { width:var(--name); height:var(--name); margin-left:.3em; vertical-align:calc(var(--name) * -.2); fill:transparent; stroke:currentColor; stroke-width:2; stroke-linejoin:round; transition:fill .2s; }
.brand a:hover .star, .brand a:focus-visible .star { fill:currentColor; }
button:focus-visible, .brand a:focus-visible, .map:focus-visible { outline:2px solid var(--accent); outline-offset:4px; border-radius:4px; }
.off { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); }
@media (prefers-reduced-motion:reduce) { * { animation:none !important; transition:none !important; } }
`

const html = `<style>${css}</style>
<section aria-label="AI usage">
  <div class="top">
    <p class="now" part="agents"><span class="dots" aria-hidden="true"></span><span id="agents"></span></p>
    <span class="brand"><a href="https://github.com/ShriKaranHanda/gents" target="_blank" rel="noopener" title="Star gents on GitHub" aria-label="Star gents on GitHub"><svg viewBox="0 0 ${brand.width} ${brand.height}" aria-hidden="true"><path d="${brand.d}"/></svg><svg class="star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.3-5.6-3.1-5.6 3.1L7.6 14 3 9.6l6.3-.8z"/></svg></a></span>
  </div>
  <slot></slot>
  <p class="soft" id="caption" part="caption"></p>
  <div class="chart">
    <div class="map" part="map" tabindex="0" role="img"></div>
    <div class="months soft" part="months" aria-hidden="true"></div>
  </div>
  <div class="tools" part="tools" role="group" aria-label="Show one tool"></div>
  <span class="off" id="say" aria-live="polite"></span>
</section>`

class Gents extends HTMLElement {
  #state; #shows; #skew = 0; #sums; #used; #worth; #map; #tool; #picked = null; #weeks; #fitted; #offline = false
  #stops = []; #rolls = new Map(); #tick

  static observedAttributes = ['weeks', 'week-start', 'show', 'cost', 'cents']
  attributeChangedCallback() { if (this.#state) this.#render() }

  connectedCallback() {
    const root = this.shadowRoot ?? this.attachShadow({ mode: 'open' })
    root.innerHTML = html
    this.$ = s => root.querySelector(s)
    // It looks like a heading but changes all the time, so it isn't announced as one.
    this.total = this.querySelector('h2') ?? this.appendChild(make('h2', { role: 'presentation' }))
    this.#weeks = null
    const map = this.$('.map')
    const point = e => {
      const i = [...map.children].indexOf(root.elementFromPoint(e.clientX, e.clientY))
      if (i >= 0) this.#pick(i)
    }
    map.addEventListener('pointermove', point)
    map.addEventListener('pointerdown', point)
    map.addEventListener('pointerleave', () => this.#pick(null))
    map.addEventListener('blur', () => this.#pick(null))
    map.addEventListener('keydown', e => {
      const step = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[e.key]
      if (!step || !this.#map) return
      e.preventDefault()
      const last = this.#map.cells.length - 1
      this.#pick(Math.min(last, Math.max(0, this.#picked == null ? last : this.#picked + step)))
      this.$('#say').textContent = `${this.total.textContent} ${this.$('#caption').textContent}`
    })
    const resized = new ResizeObserver(() => this.#state && this.#render())
    document.fonts?.ready.then(() => { this.#fitted = null; if (this.#state) this.#render() })
    resized.observe(this)
    const clock = setInterval(() => this.#state && this.#now(), 15_000)
    this.#stops = [
      () => resized.disconnect(),
      () => clearInterval(clock),
      () => { clearTimeout(this.#tick); this.#tick = null },
    ]
    if (!this.#state && this.dataset.snapshot) {
      const snapshot = JSON.parse(this.dataset.snapshot)
      this.update({ ...snapshot, agents: [], now: Date.now() }, true)
    } else if (this.#state) {
      this.#render()
    } else {
      this.$('#agents').textContent = 'Loading agent activity…'
    }
    if (this.getAttribute('src') !== 'none') this.#connect()
  }

  disconnectedCallback() { for (const stop of this.#stops) stop() }

  #connect() {
    const base = new URL(this.getAttribute('src') || HERE, location.href) // src, when the script is hosted elsewhere
    const url = new URL('/live', base)
    url.protocol = url.protocol.replace('http', 'ws')
    let ws, retry, deadline, poll, request, tries = 0, stopped = false

    // A proxy may leave the handshake pending forever. Refresh independently
    // until the first live frame, then let the socket take over.
    const refresh = async () => {
      const controller = request = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 5000)
      try {
        const response = await fetch(new URL('/state', base), { signal: controller.signal })
        if (!response.ok) throw new Error('Relay unavailable')
        const state = await response.json()
        if (request === controller && !stopped && state.at >= (this.#state?.at ?? 0)) {
          this.update(state, true)
        }
      } catch {
        if (!stopped && !this.#state) this.$('#agents').textContent = 'Agent activity unavailable · retrying'
      } finally {
        clearTimeout(timeout)
        if (request === controller && !stopped) {
          request = null
          poll = setTimeout(refresh, 10_000)
        }
      }
    }

    const reconnect = () => {
      if (stopped) return
      clearTimeout(deadline)
      if (!this.#offline && this.#state) {
        this.#offline = true
        this.#now()
      }
      if (!request && !poll) poll = setTimeout(refresh, 1000)
      retry = setTimeout(start, Math.min(60_000, 1000 * 2 ** tries++) * (.7 + Math.random() * .6))
    }
    const start = () => {
      try { ws = new WebSocket(url) } catch { reconnect(); return }
      deadline = setTimeout(() => ws.close(), 8000)
      ws.onmessage = e => {
        if (stopped) return
        clearTimeout(deadline)
        clearTimeout(poll)
        poll = null
        request?.abort()
        request = null
        tries = 0
        this.update(JSON.parse(e.data))
      }
      ws.onclose = reconnect
    }
    poll = setTimeout(refresh, this.#state ? 1500 : 0)
    start()
    this.#stops.push(() => {
      stopped = true
      clearTimeout(retry)
      clearTimeout(deadline)
      clearTimeout(poll)
      request?.abort()
      ws?.close()
    })
  }

  /** Takes a whole state, or a later one holding only the days that changed. */
  update(state, offline = false) {
    const firstLive = !this.#state || this.#offline
    this.#offline = offline
    this.#skew = state.now - Date.now()
    const old = state.part ? this.#state : null
    this.#state = { ...state, days: { ...old?.days, ...state.days }, cost: { ...old?.cost, ...state.cost } }
    this.#render(firstLive)
  }

  get #seen() { return this.getAttribute('cost') === 'off' ? { ...this.#state, cost: {} } : this.#state }

  #live() { return !this.#state.delay && !this.#offline }

  #render(firstLive = false) {
    const dollars = this.#shows?.dollars
    this.#shows = measure(this.#seen, this.getAttribute('show'))
    const previous = dollars === this.#shows.dollars ? this.#sums?.tools : undefined
    if (!previous) this.#rolls.clear()
    this.#used = totals(this.#state)
    this.#worth = totals({ days: this.#seen.cost ?? {} })
    this.#sums = totals(this.#shows)
    this.#roll(previous, firstLive)
    // The name sits in the corner, or at the very end when everything is centred.
    const top = this.$('.top'), corner = /^(|start|left)$/.test(getComputedStyle(this).getPropertyValue('--align').trim())
    top.classList.toggle('wide', !corner)
    const place = corner ? top : this.$('section'), name = this.$('.brand')
    if (name.parentNode !== place) place.append(name)
    this.#now()
    this.#tools()
    this.#days()
    this.#headline()
  }

  #now() {
    const s = this.#state, live = this.#live(), agents = live ? s.agents : []
    const dots = this.$('.dots')
    dots.classList.toggle('idle', !agents.length)
    const last = !live && s.agents.length ? { n: s.agents.length, at: s.at } : s.last
    const n = Math.min(agents.length || last?.n || 1, s.most ?? 20)
    while (dots.children.length > n) dots.lastChild.remove()
    while (dots.children.length < n) dots.append(make('i', {}))
    // Each dot breathes at its agent's pace: 3.6 seconds when slow, 1.2 when racing.
    agents.slice(0, n).forEach((a, i) => {
      const t = `${(3.6 - 2.4 * Math.min(1, Math.max(0, (Math.log10(a.pace + 1) - 3.5) / 3))).toFixed(1)}s`
      if (dots.children[i].style.getPropertyValue('--t') !== t) dots.children[i].style.setProperty('--t', t)
    })
    this.$('#agents').textContent = this.#offline ? `Updated ${ago(Date.now() - s.at)}`
      : agents.length ? `${crowd(agents.length, s.most)} working now`
      : last ? `${crowd(last.n)}, ${ago(Date.now() + this.#skew - last.at)}` : 'No agents working now'
  }

  #say(n) { return this.#shows.dollars ? money(n) : short(Math.round(n)) }

  // Roll each tool independently. A report from one agent shouldn't restart
  // another tool's animation, and the total must never pass the latest report.
  #roll(previous, firstLive) {
    const { agents, today, days } = this.#state
    const now = performance.now()
    const rolls = new Map()
    if (this.#live() && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const [tool, to] of Object.entries(this.#sums.tools)) {
        const running = this.#rolls.get(tool)
        if (running?.to === to) {
          rolls.set(tool, running)
          continue
        }
        let from = running?.value ?? previous?.[tool] ?? to
        if (firstLive && days[today]?.[tool]) {
          // Skip stale history on startup. Only animate the last 45 seconds
          // of activity, estimated from the current tokens per minute.
          const pace = agents.reduce((n, a) => n + (a.tool === tool ? a.pace : 0), 0)
          const fraction = Math.min(1, pace * ROLL_MS / 60_000 / days[today][tool])
          from = Math.max(previous?.[tool] ?? 0, to - fraction * (this.#shows.days[today]?.[tool] ?? 0))
        }
        if (from < to) rolls.set(tool, { from, to, value: from, start: now })
      }
    }
    this.#rolls = rolls
    if (rolls.size && this.isConnected) this.#tick ??= setTimeout(() => this.#count(), 50)
  }

  #count() {
    const now = performance.now()
    for (const [tool, roll] of this.#rolls) {
      const k = (now - roll.start) / ROLL_MS
      if (k >= 1) this.#rolls.delete(tool)
      else roll.value = roll.from + (roll.to - roll.from) * k
    }
    if (this.#picked == null) this.#number()
    for (const b of this.$('.tools').children) {
      const label = this.#say(this.#amount(b.dataset.tool))
      if (b.lastChild.textContent !== label) b.lastChild.textContent = label
    }
    this.#tick = this.#rolls.size ? setTimeout(() => this.#count(), 50) : null
  }

  #amount(tool) { return this.#rolls.get(tool)?.value ?? this.#sums.tools[tool] }

  #number(cell) {
    const value = cell ? cell.n : this.#tool ? this.#amount(this.#tool)
      : Object.keys(this.#sums.tools).reduce((sum, tool) => sum + this.#amount(tool), 0)
    this.total.textContent = big(value, { dollars: this.#shows.dollars, cents: this.getAttribute('cents') === 'on' })
    if (!cell && !this.#tool) this.#fit()
  }

  // One headline for whatever you're looking at: everything, one tool, or one day.
  #headline() {
    const c = this.#map.cells[this.#picked], tool = this.#tool, state = this.#seen
    const caption = this.$('#caption')
    if (c?.simulated) {
      this.total.textContent = date(c.day, { month: 'short', day: 'numeric', year: 'numeric' })
      caption.textContent = 'Before tracking began'
      caption.title = ''
      return
    }
    this.#number(c)
    const one = by => Object.entries(by?.[c.day] ?? {}).reduce((a, [t, x]) => a + (!tool || t === tool ? x : 0), 0)
    const pick = (by, sums) => (c ? one(by) : tool ? sums.tools[tool] : sums.all) ?? 0
    const start = tool ? this.#used.first[tool] : this.#used.since
    const range = c ? period.format(new Date(c.day)) : start ? period.formatRange(new Date(start), new Date(state.today)) : ''
    const cost = pick(state.cost, this.#worth)
    caption.textContent = beneath({ dollars: this.#shows.dollars, tokens: pick(state.days, this.#used), cost,
      who: tool && nameOf(tool), when: c ? ` on ${range}` : range ? ` · ${range}` : '' })
    caption.title = cost ? `${range} · Estimated at API rates for priced usage only. Actual charges may differ.` : range
  }

  // A page with huge headings on a narrow screen: shrink the number until it fits.
  #fit() {
    const h = this.total, size = `${h.textContent.length}/${this.clientWidth}`
    if (size === this.#fitted) return
    this.#fitted = size
    h.style.fontSize = ''
    if (h.scrollWidth > h.clientWidth) h.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(h).fontSize) * h.clientWidth / h.scrollWidth)}px`
  }

  #tools() {
    const tools = Object.entries(this.#sums.tools).sort((a, b) => b[1] - a[1])
    const row = this.$('.tools')
    row.hidden = tools.length < 2
    if (row.hidden || !this.#sums.tools[this.#tool]) this.#tool = undefined
    if (row.children.length !== tools.length) {
      row.replaceChildren(...tools.map(() => {
        const b = make('button', { onclick: () => { this.#tool = this.#tool === b.dataset.tool ? undefined : b.dataset.tool; this.#render() } })
        b.append(make('b', {}), ' ', make('span', { className: 'soft' }))
        return b
      }))
    }
    tools.forEach(([tool], i) => {
      const b = row.children[i]
      b.dataset.tool = tool
      b.setAttribute('aria-pressed', String(tool === this.#tool))
      b.firstChild.textContent = nameOf(tool)
      b.lastChild.textContent = this.#say(this.#amount(tool))
    })
    row.classList.toggle('picked', !!this.#tool)
  }

  #days() {
    // Squares keep to the size of the text, so the width decides how many weeks fit.
    const box = this.$('.map'), style = getComputedStyle(box)
    const cell = parseFloat(style.gridAutoColumns), gap = parseFloat(style.columnGap)
    const fit = Math.max(4, Math.floor((this.$('section').clientWidth + gap) / (cell + gap)))
    const weeks = Math.min(fit, Math.max(1, Math.trunc(this.getAttribute('weeks')) || 53))
    const map = this.#map = heat(this.#shows, { tool: this.#tool, weeks, sunday: this.getAttribute('week-start') === 'sunday' })
    const id = map.cells[0].day + map.cells.length
    if (this.#weeks !== id) {
      this.#weeks = id
      this.#picked = null
      box.replaceChildren(...map.cells.map(() => make('i', {})))
      this.$('.months').replaceChildren(...map.months.map(m => {
        const span = make('span', {})
        span.append(make('small', { textContent: m.name }))
        span.style.left = `calc(${m.week} * (var(--cell) + var(--gap)))`
        return span
      }))
    }
    map.cells.forEach((c, i) => { box.children[i].className = `l${c.level}${i === this.#picked ? ' on' : ''}` })
    const best = map.cells.reduce((a, b) => (b.n > a.n ? b : a))
    box.setAttribute('aria-label', `${this.#shows.dollars ? 'Cost' : 'Tokens'} per day. ${plural(map.cells.filter(c => c.n).length, 'active day')}, the biggest ${date(best.day, { month: 'long', day: 'numeric' })} with ${this.#say(best.n)}. Use the arrow keys to read each day.`)
  }

  #pick(i) {
    if (!this.#map || i === this.#picked) return
    // Hold the caption's height, so nothing moves under the pointer when the words change.
    const caption = this.$('#caption')
    if (this.#picked == null) caption.style.minHeight = `${caption.offsetHeight}px`
    if (i == null) caption.style.minHeight = ''
    const cells = this.$('.map').children
    cells[this.#picked]?.classList.remove('on')
    this.#picked = i
    cells[i]?.classList.add('on')
    this.#headline()
  }
}

customElements.get('a-gents') ?? customElements.define('a-gents', Gents)
