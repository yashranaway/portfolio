// The same picture as an image, for places that only take images, like a GitHub README.
import { beneath, big, brand, crowd, heat, measure, money, nameOf, short, totals } from '../public/gents/heat.js'

export function card(state, accent, show, cents) {
  const own = /^[0-9a-f]{6}$/i.test(accent) ? `.dot,.l1,.l2,.l3,.l4{fill:#${accent}!important}` : ''
  const s = { ...state, today: state.today ?? new Date(state.now).toISOString().slice(0, 10) }
  const shows = measure(s, show), map = heat(shows, { weeks: 53 }), sums = totals(shows), n = s.agents.length
  const now = n ? `${crowd(n)} working now` : s.last ? `${crowd(s.last.n)} last time` : 'No agents yet'
  const say = shows.dollars ? money : short
  const dots = Array.from({ length: Math.min(n || s.last?.n || 1, 20) }, (_, i) => `<circle cx="${6 + i * 17}" cy="12" r="5.5" class="${n ? 'dot' : 'none'}" style="animation-delay:-${i * .4}s"/>`)
  const cells = map.cells.map(c => `<rect x="${c.week * 13.4}" y="${120 + c.row * 13.4}" width="10.8" height="10.8" rx="3" class="l${c.level}"/>`).join('')
  const tools = Object.entries(sums.tools).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([t, x]) => `<tspan class="ink">${nameOf(t)}</tspan> ${say(x)}`).join('   ')
  const title = big(sums.all, { dollars: shows.dollars, cents: cents === 'on' }), caption = beneath({ dollars: shows.dollars, tokens: totals(s).all, cost: totals({ days: s.cost ?? {} }).all })
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 708 248" width="708" height="248" role="img" aria-label="${now}. ${title} ${caption}.">
<style>text{font:15px -apple-system,system-ui,sans-serif;fill:#6e6e73}.ink{fill:#1d1d1f}.big{font-size:48px;font-weight:600;letter-spacing:-2px}.dot,.l1,.l2,.l3,.l4{fill:#0071e3}.none{fill:none;stroke:#8e8e93}.l0{fill:#8e8e93;opacity:.14}.l1{opacity:.24}.l2{opacity:.5}.l3{opacity:.75}
.dot{animation:b 2.4s ease-in-out infinite}@keyframes b{50%{opacity:.35}}@media(prefers-reduced-motion:reduce){.dot{animation:none}}@media(prefers-color-scheme:dark){text{fill:#98989d}.ink{fill:#f5f5f7}.dot,.l1,.l2,.l3,.l4{fill:#2997ff}}${own}</style>
${dots.join('')}<text x="${dots.length * 17 + 6}" y="17" class="ink">${now}</text><text x="-2" y="78" class="ink big">${title}</text><text y="100">${caption}</text>${cells}
<path class="ink" transform="translate(${708 - brand.width * .0155} ${17 - brand.base * .0155}) scale(.0155)" d="${brand.d}"/>
<text y="242" xml:space="preserve">${tools}</text></svg>`
}
