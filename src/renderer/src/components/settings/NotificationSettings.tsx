import { Volume2, Play, X } from 'lucide-react'
import { useAppStore } from '@/stores/app-store'
import { cn } from '@/lib/utils'
import { SOUND_OPTIONS, playNotificationSound } from '@/lib/notification-sound'
import type { SoundId } from '@/lib/notification-sound'
import { ScrollArea } from '@/components/ui/scroll-area'

export function NotificationSettings() {
  const settingsOpen = useAppStore((s) => s.settingsOpen)
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen)
  const volume = useAppStore((s) => s.notificationVolume)
  const setVolume = useAppStore((s) => s.setNotificationVolume)
  const sound = useAppStore((s) => s.notificationSound)
  const setSound = useAppStore((s) => s.setNotificationSound)

  const preview = (soundId: SoundId) => {
    playNotificationSound(volume, soundId)
  }

  return (
    <>
      {/* Backdrop */}
      <div
        className={cn(
          "fixed inset-0 z-40 bg-black/50 transition-opacity duration-200",
          settingsOpen ? "opacity-100" : "opacity-0 pointer-events-none"
        )}
        style={{ top: '2.5rem' }}
        onClick={() => setSettingsOpen(false)}
      />
      {/* Panel */}
      <div
        className={cn(
          "fixed top-10 right-0 bottom-0 w-[360px] z-50",
          "bg-sidebar border-l border-sidebar-border",
          "flex flex-col",
          "transition-transform duration-200 ease-out",
          settingsOpen ? "translate-x-0" : "translate-x-full"
        )}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-sidebar-border shrink-0">
          <span className="text-sm font-medium text-sidebar-foreground font-display">Settings</span>
          <button
            onClick={() => setSettingsOpen(false)}
            className="text-muted-foreground hover:text-sidebar-foreground transition-colors"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Body */}
        <ScrollArea className="flex-1">
          <div className="p-4 space-y-6">
            {/* Volume slider */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium text-sidebar-foreground flex items-center gap-2">
                  <Volume2 className="size-4 text-muted-foreground" />
                  Volume
                </label>
                <span className="text-sm text-muted-foreground font-mono">{volume}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                className="w-full h-1.5 bg-muted rounded-full appearance-none cursor-pointer accent-accent [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-accent [&::-webkit-slider-thumb]:cursor-pointer"
              />
            </div>

            {/* Sound selection */}
            <div className="space-y-3">
              <label className="text-sm font-medium text-sidebar-foreground">Notification Sound</label>
              <div className="grid gap-1.5">
                {SOUND_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => setSound(opt.id)}
                    className={cn(
                      "flex items-center gap-3 px-3 py-2 rounded-md text-left transition-colors",
                      sound === opt.id
                        ? "bg-accent/15 text-accent border border-accent/30"
                        : "bg-muted/30 text-sidebar-foreground hover:bg-muted/60 border border-transparent"
                    )}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium">{opt.label}</div>
                      <div className="text-xs text-muted-foreground">{opt.description}</div>
                    </div>
                    <div
                      className="shrink-0 h-7 w-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
                      onClick={(e) => {
                        e.stopPropagation()
                        preview(opt.id)
                      }}
                    >
                      <Play className="size-3.5" />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </ScrollArea>
      </div>
    </>
  )
}
