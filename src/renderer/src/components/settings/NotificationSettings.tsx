import { Volume2, Play } from 'lucide-react'
import { useAppStore } from '@/stores/app-store'
import { SOUND_OPTIONS, playNotificationSound } from '@/lib/notification-sound'
import type { SoundId } from '@/lib/notification-sound'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'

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
    <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display">Notification Settings</DialogTitle>
        </DialogHeader>

        <div className="space-y-6 pt-2">
          {/* Volume slider */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium flex items-center gap-2">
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
            <label className="text-sm font-medium">Notification Sound</label>
            <div className="grid gap-1.5 max-h-64 overflow-y-auto pr-1">
              {SOUND_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => setSound(opt.id)}
                  className={`flex items-center gap-3 px-3 py-2 rounded-md text-left transition-colors ${
                    sound === opt.id
                      ? 'bg-accent/15 text-accent border border-accent/30'
                      : 'bg-muted/30 text-foreground hover:bg-muted/60 border border-transparent'
                  }`}
                >
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium">{opt.label}</div>
                    <div className="text-xs text-muted-foreground">{opt.description}</div>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="shrink-0 h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                    onClick={(e) => {
                      e.stopPropagation()
                      preview(opt.id)
                    }}
                  >
                    <Play className="size-3.5" />
                  </Button>
                </button>
              ))}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
