// Shared by the widget and the README card.
const DAY = 86_400_000
const iso = t => new Date(t).toISOString().slice(0, 10)

export const names = {
  claude: 'Claude', codex: 'Codex', gemini: 'Gemini', antigravity: 'Antigravity', grok: 'Grok', opencode: 'OpenCode',
  copilot: 'Copilot', amp: 'Amp', droid: 'Droid', kimi: 'Kimi', qwen: 'Qwen', openclaw: 'OpenClaw', cline: 'Cline', goose: 'Goose', kilo: 'Kilo', pi: 'Pi',
}
/** The name as in the logo, drawn from Instrument Sans so no font has to load. 1000 units to the em, with the baseline at `base`. */
export const brand = { width: 2475, height: 888, base: 673, d: 'M261 888Q160 888 96 844Q31 800 19 725H139Q148 751 178 765Q209 780 258 780Q329 780 363 748Q397 717 397 653V543L406 545Q394 601 345 635Q296 668 225 668Q157 668 107 636Q56 604 28 547Q0 489 0 412Q0 334 29 276Q58 218 110 186Q163 153 233 153Q305 153 351 188Q398 222 409 283L401 284V163H524V652Q524 761 454 825Q383 888 261 888ZM266 568Q327 568 363 526Q400 485 400 410Q400 335 363 294Q326 253 265 253Q205 253 168 295Q131 336 131 411Q131 486 168 527Q205 568 266 568ZM842 683Q761 683 701 649Q640 615 606 555Q573 495 573 417Q573 339 606 279Q640 220 700 186Q760 153 840 153Q916 153 972 185Q1028 216 1059 273Q1090 330 1090 406Q1090 420 1089 432Q1088 444 1086 456H651V368H989L963 392Q963 320 930 284Q897 248 838 248Q774 248 737 292Q699 336 699 419Q699 501 737 545Q774 588 843 588Q883 588 913 573Q943 558 957 527H1076Q1051 599 992 641Q932 683 842 683ZM1139 673V163H1262V283H1265V673ZM1497 673V351Q1497 304 1473 280Q1449 256 1403 256Q1363 256 1332 274Q1300 292 1283 324Q1265 356 1265 398L1252 276Q1278 220 1328 186Q1378 153 1448 153Q1531 153 1578 200Q1624 247 1624 325V673ZM1935 683Q1841 683 1797 639Q1752 594 1752 505V47L1879 0V508Q1879 545 1899 563Q1919 581 1962 581Q1979 581 1993 578Q2006 576 2018 572V670Q2006 676 1984 680Q1962 683 1935 683ZM1654 262V163H2018V262ZM2262 683Q2156 683 2093 639Q2030 594 2024 515H2139Q2144 554 2176 574Q2208 594 2262 594Q2311 594 2336 579Q2360 563 2360 534Q2360 513 2346 499Q2332 486 2293 477L2211 458Q2127 440 2087 402Q2046 363 2046 305Q2046 234 2101 194Q2155 153 2251 153Q2346 153 2403 193Q2461 234 2467 305H2352Q2347 274 2321 258Q2294 242 2248 242Q2205 242 2183 256Q2161 269 2161 295Q2161 315 2178 329Q2195 342 2235 352L2323 372Q2398 389 2437 431Q2475 473 2475 530Q2475 603 2419 643Q2363 683 2262 683Z' }

export const nameOf = t => names[t] ?? t[0].toUpperCase() + t.slice(1)

/** 1 agent, 20 agents, 20+ agents. A demo can ask to count higher. */
export const crowd = (n, most = 20) => `${n > most ? `${most}+` : n} agent${n === 1 ? '' : 's'}`

export function short(n) {
  for (const [size, unit] of [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) {
    if (n >= size * 0.9995) return +(n / size).toFixed(n / size < 9.995 ? 2 : n / size < 99.95 ? 1 : 0) + unit
  }
  return String(n)
}

/** $1,234, and <$1 for a few cents */
export const money = n => (n > 0 && n < 1 ? '<$1' : '$' + Math.round(n).toLocaleString('en-US'))

/** The big number: $1,234, or $1,234.56 with cents, or 1,234,567 tokens */
export function big(n, { dollars, cents } = {}) {
  if (!dollars) return Math.round(n).toLocaleString('en-US')
  return cents ? '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : money(n)
}

/** The same state measured in what the page leads with: dollars, or tokens if it asks for them or the relay has no prices. */
export const measure = (s, show) => (show !== 'tokens' && Object.keys(s.cost ?? {}).length ? { ...s, days: s.cost, dollars: true } : s)

/** The small line under the number. It carries the other number: tokens under dollars, dollars under tokens. */
export function beneath({ dollars, tokens, cost, who, when = '', since = '' }) {
  if (dollars) return `worth of ${who ?? 'AI'}${when}, from ${short(tokens)} tokens`
  return `${who ? `${who} ` : ''}tokens${when || ` consumed${since}`}${cost ? ` · est. ${money(cost)} at API rates` : ''}`
}

/** Whole weeks ending today, Monday first unless told otherwise. Colour follows the square root of the day's count,
 *  so a huge day stands out and a small one still shows. */
export function heat({ days, today }, { tool, weeks: want, sunday } = {}) {
  const count = d => Object.entries(days[d] ?? {}).reduce((a, [t, n]) => a + (!tool || t === tool ? n : 0), 0)
  const end = Date.parse(today)
  const weekOf = t => t - ((new Date(t).getUTCDay() + (sunday ? 0 : 6)) % 7) * DAY
  const first = Math.min(end, ...Object.keys(days).map(Date.parse))
  const span = (weekOf(end) - weekOf(first)) / (7 * DAY) + 1
  const weeks = want ?? Math.min(53, Math.max(26, span))
  const start = weekOf(end) - (weeks - 1) * 7 * DAY
  const cells = []
  for (let t = start; t <= end; t += DAY) cells.push({ day: iso(t), n: count(iso(t)), week: Math.floor((t - start) / (7 * DAY)), row: ((t - start) / DAY) % 7 })
  const active = cells.map(c => c.n).filter(Boolean).sort((a, b) => a - b)
  const top = active[Math.floor(.98 * (active.length - 1))] // one freak day shouldn't dim the rest
  for (const c of cells) c.level = c.n ? 1 + [.14, .36, .68].filter(x => Math.sqrt(c.n / top) >= x).length : 0
  if (start < first) fillEarlierDays(cells, first, end)
  const months = []
  for (const c of cells) {
    if (c.day.endsWith('-01') || c === cells[0]) months.push({ week: c.week + (c.row > 0 && c !== cells[0] ? 1 : 0), name: new Date(c.day).toLocaleString('en', { month: 'short', timeZone: 'UTC' }) })
  }
  if (months[1]?.week - months[0]?.week < 3) months.shift()
  return { cells, weeks, months: months.filter(m => m.week < weeks - 1) }
}

// Sample the same weekday from completed days. Copy only the shade, so the
// relay, totals, cost estimates and active-day counts stay entirely real.
function fillEarlierDays(cells, first, end) {
  const offset = (first - Date.parse(cells[0].day)) / DAY
  // Keep the original 20-week sample stable as new reports arrive.
  const weeks = Math.min(20, Math.floor((end - first) / (7 * DAY)))
  if (!weeks) return
  for (let i = 0; i < offset; i++) {
    // Sample in short runs to preserve bursts of work and quiet stretches.
    const block = Math.floor((i - offset) / 3)
    const seed = Math.imul(block ^ (block >>> 3), 2654435761) >>> 0
    const week = Math.floor(seed / 2 ** 32 * weeks)
    const weekday = ((i - offset) % 7 + 7) % 7
    cells[i].level = cells[offset + week * 7 + weekday].level
    cells[i].simulated = true
  }
}

/** Tokens or dollars overall and per tool, and when each began. */
export function totals({ days }) {
  const out = { all: 0, tools: {}, first: {}, since: Object.keys(days).sort()[0] }
  for (const [day, byTool] of Object.entries(days)) {
    for (const [tool, n] of Object.entries(byTool)) {
      out.all += n
      out.tools[tool] = (out.tools[tool] ?? 0) + n
      if (!(out.first[tool] <= day)) out.first[tool] = day
    }
  }
  return out
}
