import Script from "next/script"
import { createElement, memo } from "react"
import { relay, type AgentSnapshot } from "@/lib/agent-usage"
import { heat, nameOf, short, totals } from "@/public/gents/heat"

// The named slot is visible in the initial HTML. The widget's shadow root
// replaces it with an interactive view of the same data on upgrade.
function InitialActivity({ snapshot }: { snapshot: AgentSnapshot }) {
  const { all, tools } = totals(snapshot)
  const { cells } = heat(snapshot, { weeks: 53, sunday: true })
  return (
    <div slot="initial">
      <span>Agent activity</span>
      <strong className="block text-xl sm:text-2xl font-medium tracking-tight tabular-nums">
        {all.toLocaleString("en-US")}
      </strong>
      <span className="text-muted-foreground text-xs">tokens recorded</span>
      <div className="agent-grid" aria-hidden="true">
        {cells.map(cell => <i key={cell.day} className={`level-${cell.level}`} />)}
      </div>
      <div className="mt-7 flex flex-wrap gap-x-5">
        {Object.entries(tools as Record<string, number>).sort((a, b) => b[1] - a[1]).map(([key, count]) => (
          <span key={key}>{nameOf(key)} <span className="text-muted-foreground">{short(count)}</span></span>
        ))}
      </div>
    </div>
  )
}

export default memo(function AgentActivity({ snapshot }: { snapshot: AgentSnapshot | null }) {
  return (
    <>
      <link rel="modulepreload" href="/gents/heat.js" />
      <Script type="module" src="/gents/gents.js" />
      <div className="activity-card @container text-sm text-zinc-900 dark:text-zinc-100">
        {createElement("a-gents", {
          src: relay, show: "tokens", "week-start": "sunday",
          "data-snapshot": snapshot ? JSON.stringify(snapshot) : undefined,
        }, snapshot ? <InitialActivity snapshot={snapshot} /> : <span slot="initial">Agent activity</span>)}
      </div>
    </>
  )
})
