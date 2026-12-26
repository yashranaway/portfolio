// Private loopback service behind the portfolio's Cloudflare VPC binding.
// It only signals that D1 changed. It never receives usage or credentials.
import { createServer } from 'node:http'

const listeners = new Set()
function wake() {
  for (const res of listeners) {
    if (!res.write('data: refresh\n\n')) res.destroy()
  }
}

createServer((req, res) => {
  if (req.url !== '/updates') return res.writeHead(404).end()
  if (req.method === 'POST') {
    wake()
    return res.writeHead(204).end()
  }
  if (req.method !== 'GET') return res.writeHead(405).end()
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' })
  listeners.add(res)
  res.on('close', () => listeners.delete(res))
  res.write('data: connected\n\n')
}).listen(37841, '127.0.0.1')

// Recover a missed signal and drop expired agents during quiet periods.
setInterval(wake, 30_000)
