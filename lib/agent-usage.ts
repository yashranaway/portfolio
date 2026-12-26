export const relay = "https://gents.thestacc.workers.dev"

type DailyUsage = Record<string, Record<string, number>>

export interface AgentSnapshot {
  today: string
  at: number
  days: DailyUsage
  cost: DailyUsage
}

// Only cache historical totals with the page. A cached agent count would
// incorrectly describe old sessions as working now.
export async function getAgentSnapshot(): Promise<AgentSnapshot | null> {
  try {
    const response = await fetch(`${relay}/state`, {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(3000),
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const { today, at, days, cost } = await response.json()
    if (!Number.isFinite(Date.parse(today)) || !Number.isFinite(at) || !days) return null
    return { today, at, days, cost: cost ?? {} }
  } catch (error) {
    console.warn("Agent history unavailable during render", error)
    return null
  }
}
