import { useEffect, useRef } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { WebglAddon } from '@xterm/addon-webgl'
import { SerializeAddon } from '@xterm/addon-serialize'
import { useAppStore, restoredScrollbacks } from '@/stores/app-store'
import '@xterm/xterm/css/xterm.css'

interface CachedTerminal {
  terminal: Terminal
  fitAddon: FitAddon
  serializeAddon: SerializeAddon
  spawned: boolean
}

// Module-level cache: terminals persist across tab switches
const terminalCache = new Map<string, CachedTerminal>()

function getOrCreateTerminal(tabId: string): CachedTerminal {
  const existing = terminalCache.get(tabId)
  if (existing) return existing

  const terminal = new Terminal({
    fontFamily: '"JetBrains Mono", "Fira Code", "Cascadia Code", Menlo, monospace',
    fontSize: 13,
    lineHeight: 1.3,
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
  terminal.loadAddon(new WebLinksAddon((_event, url) => {
    window.api.openExternal(url)
  }))

  const serializeAddon = new SerializeAddon()
  terminal.loadAddon(serializeAddon)

  const entry: CachedTerminal = { terminal, fitAddon, serializeAddon, spawned: false }
  terminalCache.set(tabId, entry)
  return entry
}

export function disposeTerminal(tabId: string): void {
  const cached = terminalCache.get(tabId)
  if (cached) {
    cached.terminal.dispose()
    terminalCache.delete(tabId)
  }
}

export function getScrollback(tabId: string): string {
  const cached = terminalCache.get(tabId)
  if (!cached) return ''
  return cached.serializeAddon.serialize({ scrollback: 1000 })
}

export function getTerminalDimensions(tabId: string): { cols: number; rows: number } {
  const cached = terminalCache.get(tabId)
  if (!cached) return { cols: 80, rows: 24 }
  return { cols: cached.terminal.cols, rows: cached.terminal.rows }
}

interface TerminalPanelProps {
  tabId: string
  cwd: string
  isVisible: boolean
}

export function TerminalPanel({ tabId, cwd, isVisible }: TerminalPanelProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const attachedRef = useRef(false)

  // Open terminal in DOM on first visible mount
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const cached = getOrCreateTerminal(tabId)
    const { terminal, fitAddon } = cached

    // Only open into DOM once
    if (!attachedRef.current) {
      terminal.open(container)
      attachedRef.current = true

      // Restore scrollback from previous session
      const savedScrollback = restoredScrollbacks.get(tabId)
      if (savedScrollback) {
        terminal.resize(savedScrollback.cols, savedScrollback.rows)
        terminal.write(savedScrollback.data)
        restoredScrollbacks.delete(tabId) // Consume once
      }

      // Try WebGL renderer (falls back silently)
      try {
        terminal.loadAddon(new WebglAddon())
      } catch {
        // Canvas renderer is fine
      }

      // Initial fit
      requestAnimationFrame(() => {
        fitAddon.fit()
      })
    }

    // Spawn pty if not yet spawned
    if (!cached.spawned) {
      cached.spawned = true
      window.api.ptySpawn(tabId, cwd).then(() => {
        // Send initial resize after spawn
        const dims = fitAddon.proposeDimensions()
        if (dims) {
          window.api.ptyResize(tabId, dims.cols, dims.rows)
        }
        // Send any queued command (e.g. from skill button that triggered folder pick)
        const pending = useAppStore.getState().clearTabPendingCommand(tabId)
        if (pending) {
          // Small delay to let shell prompt render
          setTimeout(() => {
            window.api.ptyWrite(tabId, `${pending}\r`)
          }, 300)
        }
      })
    }

    // Wire input: keystrokes → pty
    const dataDisposable = terminal.onData((data) => {
      window.api.ptyWrite(tabId, data)
    })

    // Wire output: pty → terminal (runs even when hidden)
    const cleanupData = window.api.onPtyData((id, data) => {
      if (id === tabId) {
        terminal.write(data)
      }
    })

    // ResizeObserver for fit
    const resizeObserver = new ResizeObserver(() => {
      if (isVisible && container.offsetWidth > 0 && container.offsetHeight > 0) {
        fitAddon.fit()
        const dims = fitAddon.proposeDimensions()
        if (dims) {
          window.api.ptyResize(tabId, dims.cols, dims.rows)
        }
      }
    })
    resizeObserver.observe(container)

    return () => {
      dataDisposable.dispose()
      cleanupData()
      resizeObserver.disconnect()
    }
  }, [tabId, cwd])

  // Re-fit when visibility changes
  useEffect(() => {
    if (!isVisible) return
    const cached = terminalCache.get(tabId)
    if (!cached) return

    requestAnimationFrame(() => {
      cached.fitAddon.fit()
      const dims = cached.fitAddon.proposeDimensions()
      if (dims) {
        window.api.ptyResize(tabId, dims.cols, dims.rows)
      }
      cached.terminal.focus()
    })
  }, [isVisible, tabId])

  return (
    <div
      ref={containerRef}
      className="flex-1 min-h-0 overflow-hidden"
      style={{
        display: isVisible ? 'block' : 'none',
        backgroundColor: '#0e0e10'
      }}
    />
  )
}
