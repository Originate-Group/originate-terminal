import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { WebglAddon } from '@xterm/addon-webgl'
import { SerializeAddon } from '@xterm/addon-serialize'
import { useAppStore, restoredScrollbacks } from '@/stores/app-store'
import { terminalFontStack, loadTerminalFont } from '@/lib/terminal-fonts'
import type { TerminalFontId } from '@/lib/terminal-fonts'
import '@xterm/xterm/css/xterm.css'

interface CachedTerminal {
  terminal: Terminal
  fitAddon: FitAddon
  serializeAddon: SerializeAddon
  spawned: boolean
  webgl?: WebglAddon
}

// Module-level cache: terminals persist across tab switches, keyed by pane id
const terminalCache = new Map<string, CachedTerminal>()

// Chrome caps live WebGL contexts per page (~16); beyond that the oldest are
// silently killed and those terminals render nothing. So only VISIBLE panes
// hold a WebGL context — hidden ones drop back to the DOM renderer.
function attachWebgl(cached: CachedTerminal): void {
  if (cached.webgl) return
  try {
    const addon = new WebglAddon()
    addon.onContextLoss(() => detachWebgl(cached))
    cached.terminal.loadAddon(addon)
    cached.webgl = addon
  } catch {
    // DOM renderer is fine
  }
}

function detachWebgl(cached: CachedTerminal): void {
  if (!cached.webgl) return
  cached.webgl.dispose()
  cached.webgl = undefined
}

function getOrCreateTerminal(paneId: string): CachedTerminal {
  const existing = terminalCache.get(paneId)
  if (existing) return existing

  const { fontSize, lineHeight, terminalFont } = useAppStore.getState()

  const terminal = new Terminal({
    fontFamily: terminalFontStack(terminalFont),
    fontSize,
    lineHeight,
    cursorBlink: true,
    cursorStyle: 'bar',
    allowProposedApi: true,
    theme: {
      background: '#0e0e10',
      foreground: '#e4e4e7',
      cursor: '#c6eb52',
      cursorAccent: '#0e0e10',
      selectionBackground: '#c6eb5233',
      black: '#09090b',
      red: '#ef4444',
      green: '#c6eb52',
      yellow: '#eab308',
      blue: '#3b82f6',
      magenta: '#a855f7',
      cyan: '#06b6d4',
      white: '#e4e4e7',
      brightBlack: '#52525b',
      brightRed: '#f87171',
      brightGreen: '#d4f076',
      brightYellow: '#facc15',
      brightBlue: '#60a5fa',
      brightMagenta: '#c084fc',
      brightCyan: '#22d3ee',
      brightWhite: '#fafafa'
    }
  })

  const fitAddon = new FitAddon()
  terminal.loadAddon(fitAddon)
  // Links open in the tab's in-app browser; Cmd/Ctrl+click for the system browser
  terminal.loadAddon(new WebLinksAddon((event, url) => {
    if (event.metaKey || event.ctrlKey) {
      window.api.openExternal(url)
      return
    }
    const state = useAppStore.getState()
    const tab = state.findTabByPaneId(paneId)
    if (tab) {
      state.addBrowserTab(tab.id, url)
    } else {
      window.api.openExternal(url)
    }
  }))

  const serializeAddon = new SerializeAddon()
  terminal.loadAddon(serializeAddon)

  const entry: CachedTerminal = { terminal, fitAddon, serializeAddon, spawned: false }
  terminalCache.set(paneId, entry)
  return entry
}

// Refit only visible terminals; hidden ones refit when shown
function refitIfVisible(paneId: string, cached: CachedTerminal): void {
  const el = cached.terminal.element
  if (el && el.offsetWidth > 0 && el.offsetHeight > 0) {
    cached.fitAddon.fit()
    const dims = cached.fitAddon.proposeDimensions()
    if (dims) {
      window.api.ptyResize(paneId, dims.cols, dims.rows)
    }
  }
}

// Apply display-setting changes to every live terminal without restart.
// Called by the store's setFontSize/setLineHeight.
export function applyDisplaySettings(fontSize: number, lineHeight: number): void {
  for (const [paneId, cached] of terminalCache) {
    cached.terminal.options.fontSize = fontSize
    cached.terminal.options.lineHeight = lineHeight
    refitIfVisible(paneId, cached)
  }
}

// Called by the store's setTerminalFont. Waits for the font file so xterm
// doesn't measure and cache the fallback font.
export async function applyTerminalFont(id: TerminalFontId): Promise<void> {
  await loadTerminalFont(id)
  // A newer pick may have landed while this one loaded
  if (useAppStore.getState().terminalFont !== id) return
  const fontFamily = terminalFontStack(id)
  for (const [paneId, cached] of terminalCache) {
    cached.terminal.options.fontFamily = fontFamily
    refitIfVisible(paneId, cached)
  }
}

export function disposeTerminal(paneId: string): void {
  const cached = terminalCache.get(paneId)
  if (cached) {
    detachWebgl(cached)
    cached.terminal.dispose()
    terminalCache.delete(paneId)
  }
}

export function getScrollback(paneId: string): string {
  const cached = terminalCache.get(paneId)
  if (!cached) return ''
  return cached.serializeAddon.serialize({ scrollback: 1000 })
}

export function getTerminalDimensions(paneId: string): { cols: number; rows: number } {
  const cached = terminalCache.get(paneId)
  if (!cached) return { cols: 80, rows: 24 }
  return { cols: cached.terminal.cols, rows: cached.terminal.rows }
}

interface TerminalPanelProps {
  paneId: string
  cwd: string
  isVisible: boolean
  /** Focused pane within the visible tab (receives keyboard focus + WebGL) */
  isFocused: boolean
  /** Whether the tab shows multiple panes (adds the focus ring treatment) */
  showFocusRing: boolean
  onFocusRequest: () => void
  /** When set (split view), shows a hover close button for this pane */
  onCloseRequest?: () => void
  /** Extra grid-placement styles from the pane layout */
  style?: React.CSSProperties
}

export function TerminalPanel({
  paneId,
  cwd,
  isVisible,
  isFocused,
  showFocusRing,
  onFocusRequest,
  onCloseRequest,
  style
}: TerminalPanelProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const attachedRef = useRef(false)

  // Open terminal in DOM on first mount
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const cached = getOrCreateTerminal(paneId)
    const { terminal, fitAddon } = cached

    // Attach to DOM once per component instance. If the terminal was already
    // opened elsewhere (pane moved between tabs via merge/pop-out), re-parent
    // the existing element instead of calling open() twice.
    if (!attachedRef.current) {
      if (terminal.element) {
        container.appendChild(terminal.element)
        // Renderer state is stale after a DOM move; rebuild WebGL on the
        // visibility effect below
        detachWebgl(cached)
      } else {
        terminal.open(container)

        // Restore scrollback from previous session
        const savedScrollback = restoredScrollbacks.get(paneId)
        if (savedScrollback) {
          terminal.resize(savedScrollback.cols, savedScrollback.rows)
          terminal.write(savedScrollback.data)
          restoredScrollbacks.delete(paneId) // Consume once
        }
      }
      attachedRef.current = true

      // Initial fit
      requestAnimationFrame(() => {
        fitAddon.fit()
      })
    }

    // Spawn pty if not yet spawned
    if (!cached.spawned) {
      cached.spawned = true
      window.api.ptySpawn(paneId, cwd).then(() => {
        // Send initial resize after spawn
        const dims = fitAddon.proposeDimensions()
        if (dims) {
          window.api.ptyResize(paneId, dims.cols, dims.rows)
        }
      })
    }

    // Wire input: keystrokes → pty
    const dataDisposable = terminal.onData((data) => {
      window.api.ptyWrite(paneId, data)
    })

    // Wire output: pty → terminal (runs even when hidden)
    const cleanupData = window.api.onPtyData((id, data) => {
      if (id === paneId) {
        terminal.write(data)
      }
    })

    // ResizeObserver for fit (also fires when panes are added/removed)
    const resizeObserver = new ResizeObserver(() => {
      if (container.offsetWidth > 0 && container.offsetHeight > 0) {
        fitAddon.fit()
        const dims = fitAddon.proposeDimensions()
        if (dims) {
          window.api.ptyResize(paneId, dims.cols, dims.rows)
        }
      }
    })
    resizeObserver.observe(container)

    return () => {
      dataDisposable.dispose()
      cleanupData()
      resizeObserver.disconnect()
    }
  }, [paneId, cwd])

  // Visibility: WebGL context + re-fit
  useEffect(() => {
    const cached = terminalCache.get(paneId)
    if (!cached) return

    if (!isVisible) {
      detachWebgl(cached)
      return
    }

    attachWebgl(cached)
    requestAnimationFrame(() => {
      cached.fitAddon.fit()
      const dims = cached.fitAddon.proposeDimensions()
      if (dims) {
        window.api.ptyResize(paneId, dims.cols, dims.rows)
      }
    })
  }, [isVisible, paneId])

  // Keyboard focus follows the focused pane
  useEffect(() => {
    if (!isVisible || !isFocused) return
    const cached = terminalCache.get(paneId)
    if (!cached) return
    requestAnimationFrame(() => {
      cached.terminal.focus()
    })
  }, [isVisible, isFocused, paneId])

  return (
    <div
      ref={containerRef}
      className="group/pane relative flex-1 min-h-0 min-w-0 overflow-hidden"
      style={{
        display: isVisible ? 'block' : 'none',
        backgroundColor: '#0e0e10',
        ...(showFocusRing
          ? {
              boxShadow: isFocused
                ? 'inset 0 0 0 1px #c6eb5266'
                : 'inset 0 0 0 1px #27272a',
            }
          : {}),
        ...style
      }}
      onMouseDownCapture={() => {
        if (!isFocused) onFocusRequest()
      }}
    >
      {onCloseRequest && (
        <button
          className="absolute top-1.5 right-1.5 z-10 flex items-center justify-center size-5 rounded-sm bg-muted/80 text-muted-foreground opacity-0 group-hover/pane:opacity-100 hover:text-destructive hover:bg-muted transition-opacity"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            onCloseRequest()
          }}
          title="Close pane (Cmd+W)"
        >
          <X className="size-3" />
        </button>
      )}
    </div>
  )
}
