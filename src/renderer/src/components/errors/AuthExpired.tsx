import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useAppStore } from '@/stores/app-store'

export function AuthExpired() {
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

  const handleDismiss = () => {
    // Allow the user to dismiss and use the app in limited mode
    setCliStatus({ available: false, error: undefined })
  }

  return (
    <Dialog open onOpenChange={(open) => !open && handleDismiss()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-display text-lg font-bold">
            Authentication Expired
          </DialogTitle>
          <DialogDescription>
            Your Claude Code authentication has expired. Please re-authenticate to continue.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          <div className="flex gap-3 items-start">
            <span className="shrink-0 w-5 h-5 rounded-full bg-accent text-accent-foreground text-xs font-bold flex items-center justify-center">
              1
            </span>
            <p className="text-sm text-foreground">Open a terminal</p>
          </div>
          <div className="flex gap-3 items-start">
            <span className="shrink-0 w-5 h-5 rounded-full bg-accent text-accent-foreground text-xs font-bold flex items-center justify-center">
              2
            </span>
            <div className="text-sm text-foreground">
              Run:{' '}
              <code className="font-mono bg-muted px-2 py-0.5 rounded text-sm text-accent">
                claude auth
              </code>
            </div>
          </div>
          <div className="flex gap-3 items-start">
            <span className="shrink-0 w-5 h-5 rounded-full bg-accent text-accent-foreground text-xs font-bold flex items-center justify-center">
              3
            </span>
            <p className="text-sm text-foreground">Follow the prompts to re-authenticate</p>
          </div>
          <div className="flex gap-3 items-start">
            <span className="shrink-0 w-5 h-5 rounded-full bg-accent text-accent-foreground text-xs font-bold flex items-center justify-center">
              4
            </span>
            <p className="text-sm text-foreground">
              Come back here and click &quot;Check Again&quot;
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={handleDismiss}>
            Dismiss
          </Button>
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
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
