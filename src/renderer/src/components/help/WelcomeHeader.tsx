import { useState } from 'react'
import { Sparkles, X } from 'lucide-react'

export function WelcomeHeader() {
  const [dismissed, setDismissed] = useState(() => {
    return localStorage.getItem('welcome-dismissed') === 'true'
  })

  if (dismissed) return null

  const handleDismiss = () => {
    localStorage.setItem('welcome-dismissed', 'true')
    setDismissed(true)
  }

  return (
    <div className="px-4 py-4 border-b border-sidebar-border">
      <div className="flex items-start gap-3">
        <Sparkles className="size-5 text-accent shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-medium text-foreground font-display">
            Welcome to Originate Terminal
          </h3>
          <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
            Run Claude Code and other AI CLIs across all your projects, with tabs, split panes and a browser beside each terminal.
          </p>
        </div>
        <button
          onClick={handleDismiss}
          className="text-muted-foreground hover:text-foreground transition-colors shrink-0"
          title="Dismiss"
        >
          <X className="size-3.5" />
        </button>
      </div>
      <button
        onClick={handleDismiss}
        className="mt-3 ml-8 text-xs font-medium text-accent hover:text-accent/80 transition-colors"
      >
        Got it
      </button>
    </div>
  )
}
