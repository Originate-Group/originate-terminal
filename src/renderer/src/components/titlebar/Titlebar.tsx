import { Settings } from 'lucide-react'
import { useAppStore } from '@/stores/app-store'
import originateLogo from '@/assets/originate-logo.png'

export function Titlebar() {
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen)

  return (
    <div
      className="relative flex items-center h-10 bg-background border-b border-border select-none"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
    >
      {/* Left: spacer for macOS traffic lights */}
      <div className="w-20 shrink-0" />

      {/* Center: Originate logo (absolutely positioned for true center) */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <img src={originateLogo} alt="Originate" className="h-3.5 opacity-80" />
      </div>

      {/* Right: settings button */}
      <div className="ml-auto pr-3 flex items-center" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
        <button
          onClick={() => setSettingsOpen(true)}
          className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
          title="Settings (Cmd+,)"
        >
          <Settings className="size-3.5" />
        </button>
      </div>
    </div>
  )
}
