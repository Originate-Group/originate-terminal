import { useState } from 'react'
import { FolderOpen } from 'lucide-react'
import { useAppStore, hasChosenDefaultRoot } from '@/stores/app-store'

// First-run gate: shown on load until a default code directory is chosen
export function FirstRunSetup() {
  const setDefaultRoot = useAppStore((s) => s.setDefaultRoot)
  const [visible, setVisible] = useState(() => !hasChosenDefaultRoot())

  const choose = async () => {
    const folder = await window.api.openFolderDialog()
    if (folder) {
      setDefaultRoot(folder)
      setVisible(false)
    }
  }

  if (!visible) return null

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70" style={{ top: '2.5rem' }}>
      <div className="w-[420px] rounded-lg bg-sidebar border border-sidebar-border p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-md bg-accent/15 flex items-center justify-center">
            <FolderOpen className="size-5 text-accent" />
          </div>
          <div>
            <h2 className="text-sm font-medium text-sidebar-foreground font-display">
              Choose your code folder
            </h2>
            <p className="text-xs text-muted-foreground">
              The sidebar will open here in every new tab.
            </p>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Pick the folder where your projects live. You can change this any time in Settings.
        </p>
        <button
          onClick={choose}
          className="w-full px-3 py-2 rounded-md bg-accent text-accent-foreground text-sm font-medium hover:bg-accent/90 transition-colors"
        >
          Choose folder
        </button>
      </div>
    </div>
  )
}
