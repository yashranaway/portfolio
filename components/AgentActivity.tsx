import Script from "next/script"
import { createElement } from "react"

// Self-hosted from github.com/ShriKaranHanda/gents at 84a61c3.
// The relay URL is public. Only the reporting machines need the write key.
const relay = "https://gents.thestacc.workers.dev"

export default function AgentActivity() {
  return (
    <>
      <Script type="module" src="/gents/gents.js" />
      <div className="activity-card @container text-sm text-zinc-900 dark:text-zinc-100">
        {createElement("a-gents", { src: relay, show: "tokens", "week-start": "sunday" })}
      </div>
    </>
  )
}
