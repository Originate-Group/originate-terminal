import { watch as chokidarWatch, type FSWatcher } from 'chokidar'
import { BrowserWindow } from 'electron'
import { dirname } from 'path'

const DEBOUNCE_MS = 200

/** Always skip these files regardless of showHidden setting */
const ALWAYS_IGNORED = new Set(['.DS_Store', 'Thumbs.db'])

/** Heavy directories that chokidar should never recurse into (saves file descriptors) */
const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  '.nuxt',
  '__pycache__',
  '.cache',
  'dist',
  'build',
  '.venv',
  'venv',
  '.tox'
])

export class SidebarWatcher {
  private watcher: FSWatcher | null = null
  private win: BrowserWindow
  private pendingEvents = new Map<string, string>()
  private debounceTimer: ReturnType<typeof setTimeout> | null = null

  constructor(win: BrowserWindow) {
    this.win = win
  }

  /**
   * Start watching a root directory for filesystem changes.
   * Closes any previous watcher first to prevent leaks.
   */
  async watch(rootPath: string): Promise<void> {
    // Critical: prevent watcher leaks
    await this.unwatch()

    this.watcher = chokidarWatch(rootPath, {
      persistent: true,
      ignoreInitial: true,
      depth: 3,
      ignorePermissionErrors: true,
      ignored: (path: string) => {
        const name = path.split('/').pop() ?? ''
        return ALWAYS_IGNORED.has(name) || IGNORED_DIRS.has(name)
      }
    })

    const handleEvent = (eventType: string, filePath: string): void => {
      const parentDir = dirname(filePath)
      this.pendingEvents.set(parentDir, eventType)
      this.scheduleFlush()
    }

    this.watcher.on('add', (path) => handleEvent('add', path))
    this.watcher.on('addDir', (path) => handleEvent('addDir', path))
    this.watcher.on('unlink', (path) => handleEvent('unlink', path))
    this.watcher.on('unlinkDir', (path) => handleEvent('unlinkDir', path))
  }

  /**
   * Stop watching and free all resources.
   */
  async unwatch(): Promise<void> {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer)
      this.debounceTimer = null
    }
    this.pendingEvents.clear()
    if (this.watcher) {
      await this.watcher.close()
      this.watcher = null
    }
  }

  /**
   * Called on before-quit. Synchronously-safe cleanup.
   */
  destroy(): void {
    // Fire-and-forget; we're quitting anyway
    this.unwatch().catch(() => {})
  }

  // ---------- Internal ----------

  private scheduleFlush(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer)
    }
    this.debounceTimer = setTimeout(() => {
      this.flush()
    }, DEBOUNCE_MS)
  }

  private flush(): void {
    if (this.win.isDestroyed()) return
    if (this.pendingEvents.size === 0) return

    const parentPaths = Array.from(this.pendingEvents.keys())
    this.pendingEvents.clear()
    this.debounceTimer = null

    this.win.webContents.send('sidebar:fs-event', parentPaths)
  }
}
