import * as pty from 'node-pty'
import { BrowserWindow, app, Notification } from 'electron'
import { execFile } from 'child_process'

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

// Known AI CLIs, detected from the shell's descendant processes. Order = priority
// when several run in one pane. Each pattern matches the binary name at a path
// or word boundary in the process command line ("/usr/local/bin/claude --resume",
// "node /x/codex", but not "vim claude-notes.md").
const AGENT_POLL_MS = 3000
const AGENT_PATTERNS: Array<{ id: string; re: RegExp }> = [
  { id: 'claude', re: /(^|[\s/])claude(\s|$)/ },
  { id: 'codex', re: /(^|[\s/])codex(\s|$)/ },
  { id: 'gemini', re: /(^|[\s/])gemini(\s|$)/ },
  { id: 'aider', re: /(^|[\s/])aider(\s|$)/ }
]

function getDefaultShell(): string {
  if (process.platform === 'win32') {
    return process.env.COMSPEC || 'powershell.exe'
  }
  return process.env.SHELL || '/bin/zsh'
}

export class PtyManager {
  private ptys = new Map<string, PtyInstance>()
  private win: BrowserWindow
  // Pane ids currently visible to the user (all panes of the active tab)
  private activeIds = new Set<string>()
  // Track which tabs had activity while in background (for prompt detection)
  private wasRunning = new Set<string>()
  // Idle timers for slow-path background tab completion detection
  private idleTimers = new Map<string, ReturnType<typeof setTimeout>>()
  // Cooldown: suppress repeated notifications for the same tab
  private cooldowns = new Map<string, number>()
  // Last detected AI CLI per pane (null = plain shell)
  private lastAgents = new Map<string, string | null>()
  private agentPollTimer: ReturnType<typeof setInterval> | null = null

  constructor(win: BrowserWindow) {
    this.win = win
    this.agentPollTimer = setInterval(() => this.pollAgents(), AGENT_POLL_MS)
  }

  private pollAgents(): void {
    if (this.ptys.size === 0 || this.win.isDestroyed()) return
    execFile(
      'ps',
      ['-axo', 'pid=,ppid=,command='],
      { maxBuffer: 16 * 1024 * 1024 },
      (err, stdout) => {
        if (err || this.win.isDestroyed()) return
        // Build parent → children map of every process
        const children = new Map<number, Array<{ pid: number; command: string }>>()
        for (const line of stdout.split('\n')) {
          const m = line.match(/^\s*(\d+)\s+(\d+)\s+(.*)$/)
          if (!m) continue
          const entry = { pid: Number(m[1]), command: m[3] }
          const ppid = Number(m[2])
          const arr = children.get(ppid)
          if (arr) arr.push(entry)
          else children.set(ppid, [entry])
        }
        for (const [paneId, instance] of this.ptys) {
          const agent = this.detectAgent(instance.proc.pid, children)
          if (this.lastAgents.get(paneId) !== agent) {
            this.lastAgents.set(paneId, agent)
            this.win.webContents.send('pty:agent', paneId, agent)
          }
        }
      }
    )
  }

  private detectAgent(
    shellPid: number,
    children: Map<number, Array<{ pid: number; command: string }>>
  ): string | null {
    const commands: string[] = []
    const queue = [shellPid]
    while (queue.length) {
      const pid = queue.shift()!
      for (const child of children.get(pid) ?? []) {
        commands.push(child.command)
        queue.push(child.pid)
      }
    }
    for (const { id, re } of AGENT_PATTERNS) {
      if (commands.some((c) => re.test(c))) return id
    }
    return null
  }

  setActivePanes(paneIds: string[]): void {
    this.activeIds = new Set(paneIds)
    for (const paneId of paneIds) {
      // Clear activity flag when user switches to this pane's tab
      this.wasRunning.delete(paneId)
      // Clear idle timer -- pane is no longer in background
      const timer = this.idleTimers.get(paneId)
      if (timer) {
        clearTimeout(timer)
        this.idleTimers.delete(paneId)
      }
      // Clear rolling buffer -- no longer need background detection for this pane
      const instance = this.ptys.get(paneId)
      if (instance) {
        instance.rollingBuffer = ''
      }
      // Clear cooldown when user visits the pane
      this.cooldowns.delete(paneId)
    }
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
      if (!this.activeIds.has(tabId)) {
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
          if (this.wasRunning.has(tabId) && !this.activeIds.has(tabId)) {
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
    this.lastAgents.delete(tabId)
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
    this.lastAgents.clear()
    if (this.agentPollTimer) {
      clearInterval(this.agentPollTimer)
      this.agentPollTimer = null
    }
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
