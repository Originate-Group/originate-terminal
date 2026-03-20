import { Settings, Info } from 'lucide-react'
import { useAppStore } from '@/stores/app-store'
import { cn } from '@/lib/utils'
import originateLogo from '@/assets/originate-logo.png'

export function Titlebar() {
  const settingsOpen = useAppStore((s) => s.settingsOpen)
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen)
  const helpPanelOpen = useAppStore((s) => s.helpPanelOpen)
  const setHelpPanelOpen = useAppStore((s) => s.setHelpPanelOpen)

  return (
    <div
      className="relative flex items-center h-10 bg-background border-b border-border select-none"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
    >
      {/* Left: spacer for macOS traffic lights */}
      {window.api.platform === 'darwin' && <div className="w-20 shrink-0" />}

      {/* Center: Originate logo (absolutely positioned for true center) */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <img src={originateLogo} alt="Originate" className="h-3.5 opacity-80" />
      </div>

      {/* Right: help + settings buttons */}
      <div className="ml-auto pr-3 flex items-center gap-1" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
        <button
          onClick={() => {
            if (!helpPanelOpen) setSettingsOpen(false)
            setHelpPanelOpen(!helpPanelOpen)
          }}
          className={cn(
            "p-1.5 rounded-md transition-colors",
            helpPanelOpen
              ? "text-accent-foreground bg-accent"
              : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
          )}
          title="Help & Resources"
        >
          <Info className="size-3.5" />
        </button>
        <button
          onClick={() => {
            if (!settingsOpen) setHelpPanelOpen(false)
            setSettingsOpen(!settingsOpen)
          }}
          className={cn(
            "p-1.5 rounded-md transition-colors",
            settingsOpen
              ? "text-accent-foreground bg-accent"
              : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
          )}
          title={`Settings (${window.api.platform === 'darwin' ? 'Cmd' : 'Ctrl'}+,)`}
        >
          <Settings className="size-3.5" />
        </button>
      </div>
    </div>
  )
}
