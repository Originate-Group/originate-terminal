import { watch as chokidarWatch, type FSWatcher } from 'chokidar'
import { readFile, readdir, stat } from 'fs/promises'
import { BrowserWindow } from 'electron'
import { join, basename, dirname } from 'path'

// ---------- Public interfaces ----------

export interface DepartmentStatus {
  department: string // 'copy' | 'seo' | 'social' | 'gsd'
  total: number // total checkbox items in STATE.md
  completed: number // checked items
  currentPhase?: string // from "Phase:" or "**Phase:**" line
  currentFocus?: string // from "**Current focus:**" line
  label: string // human-readable one-liner summary
}

export interface ClientStatus {
  clientName: string // folder name (e.g. 'ruby-roo')
  clientPath: string // full path
  departments: DepartmentStatus[]
  hasRootState: boolean // true if root STATE.md exists
  rootPhase?: string // overall client phase from root STATE.md
}

// ---------- Constants ----------

const KNOWN_DEPARTMENTS = ['copy', 'seo', 'social', 'gsd'] as const

/** Folders at the root level that are never clients */
const SKIP_FOLDERS = new Set([
  'node_modules',
  'originate-command-center',
  'out',
  'dist',
  '.git'
])

/** Legacy department folder name mapping */
const LEGACY_DEPT_MAP: Record<string, string> = {
  copywriting: 'copy'
}

const DEBOUNCE_MS = 500

// ---------- STATE.md parser ----------

interface ParseResult {
  total: number
  completed: number
  phase?: string
  currentFocus?: string
}

export function parseStateMd(content: string): ParseResult {
  const lines = content.split('\n')
  let total = 0
  let completed = 0
  let phase: string | undefined
  let currentFocus: string | undefined

  for (const line of lines) {
    // Count checkboxes: - [x] (completed) and - [ ] (incomplete)
    if (/^\s*-\s*\[x\]/i.test(line)) {
      total++
      completed++
    } else if (/^\s*-\s*\[\s\]/.test(line)) {
      total++
    }

    // Extract phase from "**Phase:**" or "Phase:" lines
    const phaseMatch = line.match(/\*\*Phase:\*\*\s*(.+)/)
    if (phaseMatch) {
      phase = phaseMatch[1].trim()
    } else if (!phase) {
      const plainPhase = line.match(/^Phase:\s*(.+)/)
      if (plainPhase) phase = plainPhase[1].trim()
    }

    // Extract current focus
    const focusMatch = line.match(/\*\*Current focus:\*\*\s*(.+)/)
    if (focusMatch) currentFocus = focusMatch[1].trim()
  }

  return { total, completed, phase, currentFocus }
}

// ---------- Label generation ----------

function makeDeptLabel(dept: string, parsed: ParseResult | null, fileExists: boolean): string {
  if (!fileExists) return `${dept}: Not started`
  if (!parsed || (parsed.total === 0 && !parsed.phase)) return `${dept}: In progress`
  if (parsed.total === 0) return `${dept}: In progress`
  if (parsed.phase) {
    return `${dept}: Phase ${parsed.phase} -- ${parsed.completed}/${parsed.total}`
  }
  return `${dept}: ${parsed.completed}/${parsed.total} steps`
}

// ---------- StateWatcher class ----------

export class StateWatcher {
  private watcher: FSWatcher | null = null
  private win: BrowserWindow
  private watchRoot: string | null = null
  private debounceTimers = new Map<string, ReturnType<typeof setTimeout>>()

  constructor(win: BrowserWindow) {
    this.win = win
  }

  /**
   * Start watching a root directory.
   * Closes any previous watcher, scans for clients, sets up file watching,
   * and returns the initial ClientStatus[] synchronously via the invoke response.
   */
  async watch(rootPath: string): Promise<ClientStatus[]> {
    // Close previous watcher if any
    await this.unwatch()
    this.watchRoot = rootPath

    // Initial scan
    const clients = await this.scanAll(rootPath)

    // Collect all STATE.md paths to watch
    const statePaths = this.collectStatePaths(rootPath, clients)

    if (statePaths.length > 0) {
      this.watcher = chokidarWatch(statePaths, {
        persistent: true,
        ignoreInitial: true
      })

      this.watcher.on('change', (filePath: string) => {
        this.debouncedUpdate(filePath)
      })
    }

    return clients
  }

  /**
   * Stop watching and free all resources.
   */
  async unwatch(): Promise<void> {
    if (this.watcher) {
      await this.watcher.close()
      this.watcher = null
    }
    for (const timer of this.debounceTimers.values()) {
      clearTimeout(timer)
    }
    this.debounceTimers.clear()
    this.watchRoot = null
  }

  /**
   * Called on before-quit. Synchronously-safe cleanup.
   */
  destroy(): void {
    // Fire-and-forget; we're quitting anyway
    this.unwatch().catch(() => {})
  }

  // ---------- Scanning ----------

  /**
   * Scan rootPath for client folders and parse their department STATE.md files.
   * If rootPath itself is a client folder, returns it as a single-client result.
   */
  async scanAll(rootPath: string): Promise<ClientStatus[]> {
    // First check if rootPath itself is a client folder
    if (await this.isClientFolder(rootPath)) {
      const client = await this.scanClient(rootPath, rootPath)
      return [client]
    }

    const clientDirs = await this.detectClientFolders(rootPath)
    const clients = await Promise.all(
      clientDirs.map((dir) => this.scanClient(dir, rootPath))
    )
    return clients
  }

  /**
   * Detect which direct children of rootPath are client folders.
   * A folder is a client if it contains STATE.md, config.json,
   * or any of the known department subfolders.
   */
  private async detectClientFolders(rootPath: string): Promise<string[]> {
    let entries: string[]
    try {
      const dirEntries = await readdir(rootPath, { withFileTypes: true })
      entries = dirEntries
        .filter((e) => e.isDirectory())
        .filter((e) => !e.name.startsWith('.'))
        .filter((e) => !SKIP_FOLDERS.has(e.name))
        .map((e) => e.name)
    } catch {
      return []
    }

    const clientDirs: string[] = []

    for (const name of entries) {
      const fullPath = join(rootPath, name)
      const isClient = await this.isClientFolder(fullPath)
      if (isClient) clientDirs.push(fullPath)
    }

    return clientDirs
  }

  /**
   * Check if a directory looks like a client folder.
   */
  private async isClientFolder(folderPath: string): Promise<boolean> {
    // Check for STATE.md
    if (await this.fileExists(join(folderPath, 'STATE.md'))) return true

    // Check for config.json
    if (await this.fileExists(join(folderPath, 'config.json'))) return true

    // Check for known department subfolders
    for (const dept of KNOWN_DEPARTMENTS) {
      if (await this.dirExists(join(folderPath, dept))) return true
    }

    // Check for legacy department folder names
    for (const legacyName of Object.keys(LEGACY_DEPT_MAP)) {
      if (await this.dirExists(join(folderPath, legacyName))) return true
    }

    return false
  }

  /**
   * Scan a single client folder for department statuses.
   */
  private async scanClient(clientPath: string, _rootPath: string): Promise<ClientStatus> {
    const clientName = basename(clientPath)
    const departments: DepartmentStatus[] = []

    // Check root STATE.md
    let hasRootState = false
    let rootPhase: string | undefined

    const rootStatePath = join(clientPath, 'STATE.md')
    const rootContent = await this.safeReadFile(rootStatePath)
    if (rootContent !== null) {
      hasRootState = true
      const rootParsed = parseStateMd(rootContent)
      rootPhase = rootParsed.phase
    }

    // Scan each known department
    for (const dept of KNOWN_DEPARTMENTS) {
      const deptStatus = await this.scanDepartment(clientPath, dept)
      departments.push(deptStatus)
    }

    return {
      clientName,
      clientPath,
      departments,
      hasRootState,
      rootPhase
    }
  }

  /**
   * Scan a single department within a client folder.
   * Checks the standard path first, then legacy folder names.
   */
  private async scanDepartment(clientPath: string, dept: string): Promise<DepartmentStatus> {
    // Try standard path: {client}/{dept}/STATE.md
    const standardPath = join(clientPath, dept, 'STATE.md')
    let content = await this.safeReadFile(standardPath)

    // If not found, try legacy mapping (e.g. copywriting/ -> copy)
    if (content === null) {
      for (const [legacyName, mappedDept] of Object.entries(LEGACY_DEPT_MAP)) {
        if (mappedDept === dept) {
          const legacyPath = join(clientPath, legacyName, 'STATE.md')
          content = await this.safeReadFile(legacyPath)
          if (content !== null) break
        }
      }
    }

    const fileExists = content !== null
    const parsed = content !== null ? parseStateMd(content) : null

    return {
      department: dept,
      total: parsed?.total ?? 0,
      completed: parsed?.completed ?? 0,
      currentPhase: parsed?.phase,
      currentFocus: parsed?.currentFocus,
      label: makeDeptLabel(dept, parsed, fileExists)
    }
  }

  // ---------- File watching ----------

  /**
   * Collect all STATE.md paths across all clients for the chokidar watcher.
   */
  private collectStatePaths(rootPath: string, clients: ClientStatus[]): string[] {
    const paths: string[] = []

    for (const client of clients) {
      // Root STATE.md
      if (client.hasRootState) {
        paths.push(join(client.clientPath, 'STATE.md'))
      }

      // Department STATE.md files
      for (const dept of KNOWN_DEPARTMENTS) {
        const standardPath = join(client.clientPath, dept, 'STATE.md')
        paths.push(standardPath)

        // Also watch legacy paths
        for (const [legacyName, mappedDept] of Object.entries(LEGACY_DEPT_MAP)) {
          if (mappedDept === dept) {
            paths.push(join(client.clientPath, legacyName, 'STATE.md'))
          }
        }
      }
    }

    return paths
  }

  /**
   * Debounce file change events and trigger a full re-scan + push.
   */
  private debouncedUpdate(filePath: string): void {
    const existing = this.debounceTimers.get(filePath)
    if (existing) clearTimeout(existing)

    this.debounceTimers.set(
      filePath,
      setTimeout(async () => {
        this.debounceTimers.delete(filePath)

        if (!this.watchRoot) return
        if (this.win.isDestroyed()) return

        try {
          const clients = await this.scanAll(this.watchRoot)
          if (!this.win.isDestroyed()) {
            this.win.webContents.send('dashboard:update', clients)
          }
        } catch {
          // Swallow errors from deleted files or permission changes
        }
      }, DEBOUNCE_MS)
    )
  }

  // ---------- Helpers ----------

  private async fileExists(filePath: string): Promise<boolean> {
    try {
      const s = await stat(filePath)
      return s.isFile()
    } catch {
      return false
    }
  }

  private async dirExists(dirPath: string): Promise<boolean> {
    try {
      const s = await stat(dirPath)
      return s.isDirectory()
    } catch {
      return false
    }
  }

  private async safeReadFile(filePath: string): Promise<string | null> {
    try {
      return await readFile(filePath, 'utf-8')
    } catch {
      return null
    }
  }
}
