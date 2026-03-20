import * as pty from 'node-pty'
import { BrowserWindow, app, Notification } from 'electron'

interface PtyInstance {
  proc: pty.IPty
  buffer: string
  timer: ReturnType<typeof setTimeout> | null
  rollingBuffer: string
  spawnedAt: number
}

const BATCH_INTERVAL = 16 // ~1 frame at 60fps
const ROLLING_BUFFER_MAX = 500
const IDLE_TIMEOUT_MS = 3000 // No data for 3s without prompt hint = assume done
const PROMPT_SETTLE_MS = 1500 // Prompt detected + 1.5s of silence = confirmed done
const SPAWN_GRACE_MS = 2000 // Ignore notifications for 2s after spawn (shell init)
const COOLDOWN_MS = 10000 // After notifying, suppress same tab for 10s

// Comprehensive ANSI escape sequence regex (from ansi-regex v6.2.2)
// eslint-disable-next-line no-control-regex
const ANSI_RE = /[\u001B\u009B][[\]()#;?]*(?:(?:(?:(?:;[-a-zA-Z\d/#&.:=?%@~_])*|[a-zA-Z\d]+(?:;[-a-zA-Z\d/#&.:=?%@~_]*)*)?\u0007)|(?:(?:\d{1,4}(?:;\d{0,4})*)?[\dA-PR-TZcf-nq-uy=><~]))/g

// Shell prompt detection: common prompt endings (tested against ANSI-stripped text)
const PROMPT_RE = /[$#%>❯➜→➤»›]\s*$/

function getDefaultShell(): string {
  if (process.platform === 'win32') {
    return process.env.COMSPEC || 'powershell.exe'
  }
  return process.env.SHELL || '/bin/zsh'
}

export class PtyManager {
  private ptys = new Map<string, PtyInstance>()
  private win: BrowserWindow
  private activeTabId: string | null = null
  // Track which tabs had activity while in background (for prompt detection)
  private wasRunning = new Set<string>()
  // Idle timers for slow-path background tab completion detection
  private idleTimers = new Map<string, ReturnType<typeof setTimeout>>()
  // Cooldown: suppress repeated notifications for the same tab
  private cooldowns = new Map<string, number>()

  constructor(win: BrowserWindow) {
    this.win = win
  }

  setActiveTab(tabId: string): void {
    this.activeTabId = tabId
    // Clear activity flag when user switches to this tab
    this.wasRunning.delete(tabId)
    // Clear idle timer -- tab is no longer in background
    const timer = this.idleTimers.get(tabId)
    if (timer) {
      clearTimeout(timer)
      this.idleTimers.delete(tabId)
    }
    // Clear rolling buffer -- no longer need background detection for this tab
    const instance = this.ptys.get(tabId)
    if (instance) {
      instance.rollingBuffer = ''
    }
    // Clear cooldown when user visits the tab
    this.cooldowns.delete(tabId)
  }

  spawn(tabId: string, cwd: string): void {
    if (this.ptys.has(tabId)) return

    const shell = getDefaultShell()

    // Build env without CLAUDECODE to prevent nesting issues
    const env = { ...process.env } as Record<string, string>
    delete env['CLAUDECODE']

    const proc = pty.spawn(shell, [], {
      name: 'xterm-256color',
      cols: 80,
      rows: 24,
      cwd,
      env
    })

    const instance: PtyInstance = {
      proc,
      buffer: '',
      timer: null,
      rollingBuffer: '',
      spawnedAt: Date.now()
    }
    this.ptys.set(tabId, instance)

    proc.onData((data: string) => {
      instance.buffer += data

      // Background tab detection
      if (tabId !== this.activeTabId) {
        this.wasRunning.add(tabId)

        // Skip detection during spawn grace period (shell init produces prompt)
        if (Date.now() - instance.spawnedAt < SPAWN_GRACE_MS) {
          // Still batch data for rendering, just skip notification logic
          if (!instance.timer) {
            instance.timer = setTimeout(() => this.flush(tabId), BATCH_INTERVAL)
          }
          return
        }

        // Skip if in cooldown (recently notified)
        const cooldownUntil = this.cooldowns.get(tabId)
        if (cooldownUntil && Date.now() < cooldownUntil) {
          if (!instance.timer) {
            instance.timer = setTimeout(() => this.flush(tabId), BATCH_INTERVAL)
          }
          return
        }

        // --- Background tab completion detection ---
        // Both paths use a timer — new data always resets it.
        // Prompt match → shorter settle (1.5s). No match → longer idle (3s).
        // This prevents false positives during multi-step Claude operations
        // where brief pauses between steps would previously trigger notifications.

        // Update rolling buffer: strip ANSI, append, trim to last 500 chars
        const clean = data.replace(ANSI_RE, '')
        instance.rollingBuffer += clean
        if (instance.rollingBuffer.length > ROLLING_BUFFER_MAX) {
          instance.rollingBuffer = instance.rollingBuffer.slice(
            instance.rollingBuffer.length - ROLLING_BUFFER_MAX
          )
        }

        const delay =
          this.wasRunning.has(tabId) && PROMPT_RE.test(instance.rollingBuffer)
            ? PROMPT_SETTLE_MS
            : IDLE_TIMEOUT_MS

        const existingTimer = this.idleTimers.get(tabId)
        if (existingTimer) clearTimeout(existingTimer)

        const idleTimer = setTimeout(() => {
          if (this.wasRunning.has(tabId) && tabId !== this.activeTabId) {
            console.log(
              '[pty-notify] activity detected for tab',
              tabId,
              delay === PROMPT_SETTLE_MS ? '(prompt settle)' : '(idle timeout)'
            )
            this.notifyActivity(tabId)
          }
          this.idleTimers.delete(tabId)
        }, delay)
        this.idleTimers.set(tabId, idleTimer)
      }

      if (!instance.timer) {
        instance.timer = setTimeout(() => {
          this.flush(tabId)
        }, BATCH_INTERVAL)
      }
    })

    proc.onExit(({ exitCode }) => {
      // Flush remaining buffer
      this.flush(tabId)
      this.ptys.delete(tabId)
      if (!this.win.isDestroyed()) {
        this.win.webContents.send('pty:exit', tabId, exitCode)
      }
    })
  }

  write(tabId: string, data: string): void {
    this.ptys.get(tabId)?.proc.write(data)
  }

  resize(tabId: string, cols: number, rows: number): void {
    const instance = this.ptys.get(tabId)
    if (instance && cols > 0 && rows > 0) {
      instance.proc.resize(cols, rows)
    }
  }

  kill(tabId: string): void {
    const instance = this.ptys.get(tabId)
    if (instance) {
      instance.proc.kill()
      if (instance.timer) clearTimeout(instance.timer)
      this.ptys.delete(tabId)
    }
    // Clean up idle timer
    const idleTimer = this.idleTimers.get(tabId)
    if (idleTimer) {
      clearTimeout(idleTimer)
      this.idleTimers.delete(tabId)
    }
    this.cooldowns.delete(tabId)
  }

  destroyAll(): void {
    for (const [tabId, instance] of this.ptys) {
      instance.proc.kill()
      if (instance.timer) clearTimeout(instance.timer)
      this.ptys.delete(tabId)
    }
    // Clean up all idle timers
    for (const [, timer] of this.idleTimers) {
      clearTimeout(timer)
    }
    this.idleTimers.clear()
    this.cooldowns.clear()
  }

  private notifyActivity(tabId: string): void {
    this.wasRunning.delete(tabId)
    // Clear idle timer
    const timer = this.idleTimers.get(tabId)
    if (timer) {
      clearTimeout(timer)
      this.idleTimers.delete(tabId)
    }
    // Clear rolling buffer
    const instance = this.ptys.get(tabId)
    if (instance) instance.rollingBuffer = ''

    // Set cooldown to prevent repeated notifications
    this.cooldowns.set(tabId, Date.now() + COOLDOWN_MS)

    console.log('[pty-notify] sending pty:activity for tab', tabId)

    if (!this.win.isDestroyed()) {
      this.win.webContents.send('pty:activity', tabId)
      if (Notification.isSupported()) {
        new Notification({
          title: 'Task Complete',
          body: 'Claude finished in a background tab'
        }).show()
      }
      app.dock?.bounce('informational')
    }
  }

  private flush(tabId: string): void {
    const instance = this.ptys.get(tabId)
    if (!instance || !instance.buffer) return

    const data = instance.buffer
    instance.buffer = ''
    instance.timer = null

    if (!this.win.isDestroyed()) {
      this.win.webContents.send('pty:data', tabId, data)
    }
  }
}
