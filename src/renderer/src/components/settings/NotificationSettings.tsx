import { Volume2, Play, X, Type, Minus, Plus, FolderOpen } from 'lucide-react'
import { useAppStore } from '@/stores/app-store'
import { cn } from '@/lib/utils'
import { SOUND_OPTIONS, playNotificationSound } from '@/lib/notification-sound'
import type { SoundId } from '@/lib/notification-sound'
import { TERMINAL_FONT_OPTIONS, terminalFontStack } from '@/lib/terminal-fonts'


export function NotificationSettings() {
  const settingsOpen = useAppStore((s) => s.settingsOpen)
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen)
  const volume = useAppStore((s) => s.notificationVolume)
  const setVolume = useAppStore((s) => s.setNotificationVolume)
  const sound = useAppStore((s) => s.notificationSound)
  const setSound = useAppStore((s) => s.setNotificationSound)
  const fontSize = useAppStore((s) => s.fontSize)
  const setFontSize = useAppStore((s) => s.setFontSize)
  const lineHeight = useAppStore((s) => s.lineHeight)
  const setLineHeight = useAppStore((s) => s.setLineHeight)
  const terminalFont = useAppStore((s) => s.terminalFont)
  const setTerminalFont = useAppStore((s) => s.setTerminalFont)

  const defaultRoot = useAppStore((s) => s.defaultRoot)
  const setDefaultRoot = useAppStore((s) => s.setDefaultRoot)
  const uiScale = useAppStore((s) => s.uiScale)
  const setUiScale = useAppStore((s) => s.setUiScale)

  const preview = (soundId: SoundId) => {
    playNotificationSound(volume, soundId)
  }

  const browseDefaultRoot = async () => {
    const folder = await window.api.openFolderDialog(defaultRoot)
    if (folder) setDefaultRoot(folder)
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
        <div className="flex-1 overflow-y-auto">
          <div className="p-4 space-y-6">
            {/* Default code directory */}
            <div className="space-y-3">
              <label className="text-sm font-medium text-sidebar-foreground flex items-center gap-2">
                <FolderOpen className="size-4 text-muted-foreground" />
                Default code directory
              </label>
              <div className="flex items-center gap-2">
                <div
                  className="flex-1 min-w-0 px-3 py-2 rounded-md bg-muted/30 border border-sidebar-border text-xs font-mono text-muted-foreground truncate"
                  title={defaultRoot}
                >
                  {defaultRoot}
                </div>
                <button
                  onClick={browseDefaultRoot}
                  className="shrink-0 px-3 py-2 rounded-md bg-muted/30 text-sm text-sidebar-foreground hover:bg-muted/60 transition-colors"
                >
                  Browse
                </button>
              </div>
              <p className="text-xs text-muted-foreground">New tabs open the sidebar at this folder.</p>
            </div>

            {/* Terminal display */}
            <div className="space-y-3">
              <label className="text-sm font-medium text-sidebar-foreground flex items-center gap-2">
                <Type className="size-4 text-muted-foreground" />
                Terminal Display
              </label>
              <div className="flex items-center justify-between">
                <span className="text-sm text-sidebar-foreground">Interface scale</span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setUiScale(uiScale - 0.05)}
                    className="h-6 w-6 flex items-center justify-center rounded-md bg-muted/30 text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors"
                    title="Decrease interface scale"
                  >
                    <Minus className="size-3" />
                  </button>
                  <span className="text-sm text-muted-foreground font-mono w-10 text-center">
                    {Math.round(uiScale * 100)}%
                  </span>
                  <button
                    onClick={() => setUiScale(uiScale + 0.05)}
                    className="h-6 w-6 flex items-center justify-center rounded-md bg-muted/30 text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors"
                    title="Increase interface scale"
                  >
                    <Plus className="size-3" />
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-sidebar-foreground">Font size</span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setFontSize(fontSize - 1)}
                    className="h-6 w-6 flex items-center justify-center rounded-md bg-muted/30 text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors"
                    title="Decrease font size"
                  >
                    <Minus className="size-3" />
                  </button>
                  <span className="text-sm text-muted-foreground font-mono w-8 text-center">{fontSize}px</span>
                  <button
                    onClick={() => setFontSize(fontSize + 1)}
                    className="h-6 w-6 flex items-center justify-center rounded-md bg-muted/30 text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors"
                    title="Increase font size"
                  >
                    <Plus className="size-3" />
                  </button>
                </div>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-sidebar-foreground">Line height</span>
                  <span className="text-sm text-muted-foreground font-mono">{lineHeight.toFixed(1)}</span>
                </div>
                <input
                  type="range"
                  min={1.0}
                  max={2.0}
                  step={0.1}
                  value={lineHeight}
                  onChange={(e) => setLineHeight(Number(e.target.value))}
                  className="w-full h-1.5 bg-muted rounded-full appearance-none cursor-pointer accent-accent [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-accent [&::-webkit-slider-thumb]:cursor-pointer"
                />
              </div>
              <div className="space-y-2">
                <span className="text-sm text-sidebar-foreground">Font</span>
                <div className="grid gap-1.5">
                  {TERMINAL_FONT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => setTerminalFont(opt.id)}
                      className={cn(
                        "px-3 py-2 rounded-md text-left transition-colors",
                        terminalFont === opt.id
                          ? "bg-accent/15 text-accent border border-accent/30"
                          : "bg-muted/30 text-sidebar-foreground hover:bg-muted/60 border border-transparent"
                      )}
                    >
                      <div className="text-sm" style={{ fontFamily: terminalFontStack(opt.id) }}>
                        {opt.label}
                      </div>
                      <div className="text-xs text-muted-foreground" style={{ fontFamily: terminalFontStack(opt.id) }}>
                        0O 1lI rn m {'{}'} =&gt; ~/code $
                      </div>
                      <div className="text-xs text-muted-foreground">{opt.description}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>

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
        </div>
      </div>
    </>
  )
}
