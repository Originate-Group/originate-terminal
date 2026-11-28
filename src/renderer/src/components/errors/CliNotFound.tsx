import { useState } from 'react'
import { Terminal, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAppStore } from '@/stores/app-store'

export function CliNotFound() {
  const [checking, setChecking] = useState(false)
  const setCliStatus = useAppStore((s) => s.setCliStatus)

  const handleCheckAgain = async () => {
    setChecking(true)
    try {
      const status = await window.api.checkCliAvailable()
      setCliStatus(status)
    } finally {
      setChecking(false)
    }
  }

  return (
    <div className="flex-1 flex items-center justify-center p-8">
      <div className="max-w-lg text-center space-y-6">
        {/* Icon */}
        <div className="mx-auto w-16 h-16 rounded-2xl bg-muted flex items-center justify-center">
          <Terminal className="size-8 text-accent" />
        </div>

        {/* Heading */}
        <div className="space-y-2">
          <h1 className="font-display text-2xl font-bold text-foreground">
            Claude Code CLI Not Found
          </h1>
          <p className="text-muted-foreground text-sm">
            Looks like Claude Code isn&apos;t installed or isn&apos;t on your PATH.
            Here&apos;s how to fix that:
          </p>
        </div>

        {/* Remediation steps */}
        <div className="bg-card rounded-lg border border-border p-6 text-left space-y-4">
          <div className="flex gap-3">
            <span className="shrink-0 w-6 h-6 rounded-full bg-accent text-accent-foreground text-xs font-bold flex items-center justify-center">
              1
            </span>
            <div className="text-sm text-foreground">
              <p>Install Claude Code:</p>
              <code className="font-mono bg-muted px-2 py-0.5 rounded text-sm text-accent mt-1 inline-block">
                curl -fsSL https://claude.ai/install.sh | bash
              </code>
            </div>
          </div>

          <div className="flex gap-3">
            <span className="shrink-0 w-6 h-6 rounded-full bg-accent text-accent-foreground text-xs font-bold flex items-center justify-center">
              2
            </span>
            <div className="text-sm text-foreground">
              <p>Make sure it&apos;s on your PATH:</p>
              <code className="font-mono bg-muted px-2 py-0.5 rounded text-sm text-accent mt-1 inline-block">
                which claude
              </code>
              <span className="text-muted-foreground text-xs ml-2">should return a path</span>
            </div>
          </div>

          <div className="flex gap-3">
            <span className="shrink-0 w-6 h-6 rounded-full bg-accent text-accent-foreground text-xs font-bold flex items-center justify-center">
              3
            </span>
            <div className="text-sm text-foreground">
              <p>Restart the app after installing</p>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-center gap-2">
          <Button
            className="bg-accent text-accent-foreground hover:bg-accent/90"
            onClick={handleCheckAgain}
            disabled={checking}
          >
            {checking ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Checking...
              </>
            ) : (
              'Check Again'
            )}
          </Button>
          {/* Codex, Gemini CLI, Aider or a plain shell work without Claude Code */}
          <Button variant="outline" onClick={() => setCliStatus({ available: false })}>
            Continue Without It
          </Button>
        </div>
      </div>
    </div>
  )
}
