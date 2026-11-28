import * as pty from 'node-pty'
import { BrowserWindow, app, Notification } from 'electron'
import { execFile } from 'child_process'
import { mkdirSync, writeFileSync, chmodSync, unlinkSync, statSync } from 'fs'
import { createServer, type Server } from 'net'
import { homedir } from 'os'
import { join } from 'path'

interface PtyInstance {
  proc: pty.IPty
  buffer: string
  timer: ReturnType<typeof setTimeout> | null
  rollingBuffer: string
  spawnedAt: number
  /** Partial in-app-browser OSC sequence held back across data chunks */
  oscCarry: string
}

// In-app browser escape sequence, emitted by the bundled `appopen` shell
// command: ESC ] 51337 ; OriginateOpen ; <url> BEL
const OSC_OPEN_MARKER = '\x1b]51337;OriginateOpen;'
// eslint-disable-next-line no-control-regex
const OSC_OPEN_RE = /\x1b\]51337;OriginateOpen;([^\x07]*)\x07/g

// Write the `appopen` helper into userData/bin so app-spawned shells can open
// URLs and files in the tab's in-app browser. Returns the bin dir, or null.
function ensureAppOpenBin(): string | null {
  if (process.platform === 'win32') return null
  try {
    const binDir = join(app.getPath('userData'), 'bin')
    mkdirSync(binDir, { recursive: true })
    const scriptPath = join(binDir, 'appopen')
    writeFileSync(
      scriptPath,
      `#!/bin/sh
# Originate Terminal: open URLs or files in this tab's in-app browser panel.
# Usage: appopen <url-or-file> [...]. Also wired as $BROWSER in app shells.
# Primary transport is the app's unix socket (works even when a tool captures
# stdout, e.g. AI CLIs running shell commands); falls back to an escape
# sequence on the tty for plain interactive use.
if [ $# -eq 0 ]; then
  echo "usage: appopen <url-or-file> [...]" >&2
  exit 1
fi
for arg in "$@"; do
  case "$arg" in
    http://*|https://*|file://*|about:*) target="$arg" ;;
    /*) target="file://$arg" ;;
    *) target="file://$(pwd)/$arg" ;;
  esac
  sent=""
  if [ -n "$ORIGINATE_TERMINAL_SOCKET" ] && [ -S "$ORIGINATE_TERMINAL_SOCKET" ] && command -v nc >/dev/null 2>&1; then
    if printf 'open\\n%s\\n%s\\n' "\${ORIGINATE_PANE_ID:-}" "$target" | nc -U -w 2 "$ORIGINATE_TERMINAL_SOCKET" >/dev/null 2>&1; then
      sent=1
    fi
  fi
  if [ -z "$sent" ]; then
    if { : > /dev/tty; } 2>/dev/null; then
      printf '\\033]51337;OriginateOpen;%s\\007' "$target" > /dev/tty
    else
      printf '\\033]51337;OriginateOpen;%s\\007' "$target"
    fi
  fi
done
`
    )
    chmodSync(scriptPath, 0o755)

    // Shim `open` so browser-bound calls (localhost URLs, html/pdf docs) land
    // in the in-app browser; everything else falls through to the real open.
    if (process.platform === 'darwin') {
      const openPath = join(binDir, 'open')
      writeFileSync(
        openPath,
        `#!/bin/sh
# Originate Terminal shim: route browser-bound \`open\` calls to the in-app
# browser panel. Apps, folders and flagged invocations use the real open.
if [ $# -eq 1 ]; then
  case "$1" in
    http://*|https://*|*.html|*.htm|*.pdf|*.svg|*.md)
      exec "$(dirname "$0")/appopen" "$1" ;;
  esac
fi
exec /usr/bin/open "$@"
`
      )
      chmodSync(openPath, 0o755)
    }
    return binDir
  } catch (err) {
    console.error('[pty] Failed to install appopen helper:', err)
    return null
  }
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

const AGENT_NAMES: Record<string, string> = {
  claude: 'Claude Code',
  codex: 'Codex',
  gemini: 'Gemini CLI',
  aider: 'Aider'
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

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

  // Directory holding the appopen/open helpers, installed once per app run
  private static appOpenBinDir: string | null | undefined
  // Unix socket the appopen helper talks to (survives stdout capture by tools)
  private openServer: Server | null = null
  private openSocketPath: string | null = null

  constructor(win: BrowserWindow) {
    this.win = win
    this.agentPollTimer = setInterval(() => this.pollAgents(), AGENT_POLL_MS)
    if (PtyManager.appOpenBinDir === undefined) {
      PtyManager.appOpenBinDir = ensureAppOpenBin()
    }
    if (PtyManager.appOpenBinDir) this.startOpenServer()
  }

  private startOpenServer(): void {
    const sockPath = join(app.getPath('userData'), 'appopen.sock')
    try {
      unlinkSync(sockPath)
    } catch {
      // No stale socket
    }
    const server = createServer((socket) => {
      let buf = ''
      socket.on('data', (chunk) => {
        buf += chunk.toString('utf8')
        if (buf.length > 8192) socket.destroy()
      })
      socket.on('end', () => {
        socket.end()
        const [command, paneId, url] = buf.split('\n')
        if (command !== 'open' || !url) return
        try {
          const protocol = new URL(url).protocol
          if (!['https:', 'http:', 'file:', 'about:'].includes(protocol)) return
        } catch {
          return
        }
        if (!this.win.isDestroyed()) {
          this.win.webContents.send('browser:open-url', url, paneId || undefined)
        }
      })
      socket.on('error', () => socket.destroy())
    })
    server.on('error', (err) => {
      console.error('[pty] appopen socket server error:', err)
    })
    server.listen(sockPath, () => {
      this.openSocketPath = sockPath
    })
    this.openServer = server
  }

  // Strip appopen escape sequences from pty output and forward them to the
  // renderer as browser open requests for this pane's tab. Handles sequences
  // split across data chunks via a small carry buffer.
  private extractOpenRequests(tabId: string, instance: PtyInstance, data: string): string {
    let combined = instance.oscCarry + data
    instance.oscCarry = ''
    // Fast path: no ESC anywhere means no marker and no partial marker
    if (!combined.includes('\x1b')) return combined

    combined = combined.replace(OSC_OPEN_RE, (_match, url: string) => {
      if (url && !this.win.isDestroyed()) {
        this.win.webContents.send('browser:open-url', url, tabId)
      }
      return ''
    })

    // A sequence may be cut mid-chunk: hold back an unterminated marker, or a
    // tail that could be the start of one, until the next chunk completes it
    const markerStart = combined.lastIndexOf(OSC_OPEN_MARKER)
    if (markerStart !== -1 && !combined.includes('\x07', markerStart)) {
      instance.oscCarry = combined.slice(markerStart)
      combined = combined.slice(0, markerStart)
    } else {
      for (let i = Math.min(OSC_OPEN_MARKER.length - 1, combined.length); i > 0; i--) {
        if (combined.endsWith(OSC_OPEN_MARKER.slice(0, i))) {
          instance.oscCarry = combined.slice(combined.length - i)
          combined = combined.slice(0, combined.length - i)
          break
        }
      }
    }
    // Never let a malformed sequence buffer output forever
    if (instance.oscCarry.length > 4096) {
      combined += instance.oscCarry
      instance.oscCarry = ''
    }
    return combined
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

    // Wire the in-app browser: appopen (and the open shim) on PATH, and
    // $BROWSER so URL-opening CLIs land in the panel
    if (PtyManager.appOpenBinDir) {
      env['PATH'] = PtyManager.appOpenBinDir + ':' + (env['PATH'] ?? '')
      env['BROWSER'] = join(PtyManager.appOpenBinDir, 'appopen')
      env['ORIGINATE_TERMINAL'] = '1'
      env['ORIGINATE_PANE_ID'] = tabId
      if (this.openSocketPath) env['ORIGINATE_TERMINAL_SOCKET'] = this.openSocketPath
    }

    // A restored tab's folder may have been moved or deleted since last run;
    // spawning there throws and leaves a blank pane, so fall back to home
    const cwdExists = isDirectory(cwd)

    const proc = pty.spawn(shell, [], {
      name: 'xterm-256color',
      cols: 80,
      rows: 24,
      cwd: cwdExists ? cwd : homedir(),
      env
    })

    const instance: PtyInstance = {
      proc,
      buffer: cwdExists ? '' : `\x1b[2mFolder not found: ${cwd}\r\nOpened your home folder instead.\x1b[0m\r\n`,
      timer: null,
      rollingBuffer: '',
      spawnedAt: Date.now(),
      oscCarry: ''
    }
    this.ptys.set(tabId, instance)

    proc.onData((rawData: string) => {
      const data = this.extractOpenRequests(tabId, instance, rawData)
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
    this.openServer?.close()
    this.openServer = null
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
        const agent = this.lastAgents.get(tabId)
        new Notification({
          title: 'Task Complete',
          body: agent
            ? `${AGENT_NAMES[agent] ?? agent} finished in a background tab`
            : 'A background tab finished'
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
