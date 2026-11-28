// Fix PATH before anything else -- critical for packaged macOS/Linux builds
// where GUI apps inherit minimal PATH from launchd, not the user's shell.
// Skipped on Windows where PATH is inherited correctly from the system.
// fix-path is ESM-only; electron-vite externalizes it as CJS, so the
// default export ends up as a .default property on the require() result.
if (process.platform !== 'win32') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fixPathMod = require('fix-path')
  const fixPath = typeof fixPathMod === 'function' ? fixPathMod : fixPathMod.default
  fixPath()
}

import { app, BrowserWindow, dialog, ipcMain, session, shell } from 'electron'
import { is } from '@electron-toolkit/utils'
import { join } from 'path'
import { mkdir, readdir, writeFile } from 'fs/promises'
import { createMainWindow } from './window'
import { createApplicationMenu } from './menu'
import { checkClaudeCli } from './cli-check'
import { PtyManager } from './pty-manager'
import { SidebarWatcher } from './sidebar-watcher'
import { SessionStore } from './session-store'
import { UpdateChecker } from './update-checker'
import { registerObservationHandlers } from './observation'

let ptyManager: PtyManager | null = null
let sidebarWatcher: SidebarWatcher | null = null
let sessionStore: SessionStore | null = null
let updateChecker: UpdateChecker | null = null
let isQuitting = false
let win: BrowserWindow | null = null

// Global error handlers -- prevent silent crashes in production
process.on('uncaughtException', (error) => {
  console.error('[main] Uncaught exception:', error)
  if (win && !win.isDestroyed()) {
    dialog.showErrorBox(
      'Unexpected Error',
      `${error.message}\n\nThe app may be unstable. Please restart.`
    )
  }
})

process.on('unhandledRejection', (reason) => {
  console.error('[main] Unhandled rejection:', reason)
})

// One instance only: a second copy would overwrite the session file and take
// over the appopen socket the first copy's shells rely on. Relaunching just
// focuses the existing window.
const isPrimaryInstance = app.requestSingleInstanceLock()
if (!isPrimaryInstance) {
  app.exit(0)
}

app.on('second-instance', () => {
  if (!win || win.isDestroyed()) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
})

// Ensure Web Audio API can play without user gesture (belt-and-suspenders for notification chime)
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

// Webview guests (in-app browser): popups open as new browser tabs in the
// renderer instead of new Electron windows; lock guests to safe protocols.
app.on('web-contents-created', (_event, contents) => {
  if (contents.getType() !== 'webview') return
  contents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url)
      if (['https:', 'http:', 'file:'].includes(parsed.protocol) && win && !win.isDestroyed()) {
        win.webContents.send('browser:open-url', url)
      }
    } catch {
      // Invalid URL -- ignore
    }
    return { action: 'deny' }
  })
  contents.on('will-navigate', (event, url) => {
    try {
      const parsed = new URL(url)
      if (!['https:', 'http:', 'file:', 'about:'].includes(parsed.protocol)) {
        event.preventDefault()
      }
    } catch {
      event.preventDefault()
    }
  })
})

app.whenReady().then(async () => {
  if (!isPrimaryInstance) return

  // Always fetch in-app browser pages and assets fresh while preserving
  // cookies/login state. This must run before the first webview uses the partition.
  const inAppBrowserSession = session.fromPartition('persist:inapp-browser', { cache: false })
  await inAppBrowserSession.clearCache()

  win = createMainWindow()
  createApplicationMenu(win)

  // Load renderer URL (dev) or file (production)
  if (is.dev && process.env.ELECTRON_RENDERER_URL) {
    win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  // Register IPC handlers
  ipcMain.handle('cli:check', () => checkClaudeCli())

  ipcMain.handle(
    'fs:list-directory',
    async (_event, dirPath: string, showHidden: boolean = false) => {
      const ALWAYS_SKIP = new Set(['.DS_Store', 'Thumbs.db'])
      const HIDDEN_NAMES = new Set([
        'node_modules',
        '__pycache__',
        '.git',
        '.next',
        '.nuxt',
        'dist',
        'build',
        '.cache'
      ])
      try {
        const entries = await readdir(dirPath, { withFileTypes: true })
        const results: { name: string; path: string; isDirectory: boolean }[] = []
        for (const entry of entries) {
          if (ALWAYS_SKIP.has(entry.name)) continue
          if (!showHidden) {
            if (entry.name.startsWith('.') || HIDDEN_NAMES.has(entry.name)) continue
          }
          const fullPath = join(dirPath, entry.name)
          const isDir = entry.isDirectory()
          results.push({ name: entry.name, path: fullPath, isDirectory: isDir })
        }
        return results.sort((a, b) => {
          if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1
          return a.name.localeCompare(b.name)
        })
      } catch {
        return []
      }
    }
  )

  ipcMain.handle('dialog:open-folder', async (_event, defaultPath?: string) => {
    const result = await dialog.showOpenDialog(win!, {
      properties: ['openDirectory'],
      defaultPath: defaultPath || undefined
    })
    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0]
  })

  // Open external URLs in default browser (validated: https/http only)
  ipcMain.handle('shell:open-external', (_event, url: string) => {
    try {
      const parsed = new URL(url)
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        shell.openExternal(url)
      }
    } catch {
      // Invalid URL -- silently ignore
    }
  })

  // Sidebar filesystem watcher
  sidebarWatcher = new SidebarWatcher(win)

  ipcMain.handle('sidebar:watch', async (_event, rootPath: string) =>
    sidebarWatcher!.watch(rootPath)
  )

  ipcMain.handle('sidebar:unwatch', async () => sidebarWatcher!.unwatch())

  // Filesystem operations
  ipcMain.handle(
    'fs:create-folder',
    async (_event, folderPath: string) => {
      try {
        await mkdir(folderPath)
        return { success: true }
      } catch (err: unknown) {
        return { success: false, error: err instanceof Error ? err.message : 'Unknown error' }
      }
    }
  )

  ipcMain.handle(
    'fs:create-file',
    async (_event, filePath: string) => {
      try {
        await writeFile(filePath, '', { flag: 'wx' })
        return { success: true }
      } catch (err: unknown) {
        return { success: false, error: err instanceof Error ? err.message : 'Unknown error' }
      }
    }
  )

  ipcMain.handle('fs:trash-item', async (_event, itemPath: string) => {
    try {
      await shell.trashItem(itemPath)
      return { success: true }
    } catch (err: unknown) {
      return { success: false, error: err instanceof Error ? err.message : 'Unknown error' }
    }
  })

  ipcMain.handle('fs:reveal-in-finder', (_event, fullPath: string) => {
    shell.showItemInFolder(fullPath)
  })

  // Session persistence
  sessionStore = new SessionStore()

  ipcMain.handle('session:save', (_event, data) => {
    if (isQuitting) {
      sessionStore!.save(data)
    } else {
      sessionStore!.saveAsync(data)
    }
  })

  ipcMain.handle('session:load', () => {
    return sessionStore!.load()
  })

  // PTY management
  ptyManager = new PtyManager(win)

  ipcMain.handle('pty:spawn', (_event, tabId: string, cwd: string) => {
    ptyManager!.spawn(tabId, cwd)
  })

  ipcMain.on('pty:write', (_event, tabId: string, data: string) => {
    ptyManager!.write(tabId, data)
  })

  ipcMain.on('pty:resize', (_event, tabId: string, cols: number, rows: number) => {
    ptyManager!.resize(tabId, cols, rows)
  })

  ipcMain.handle('pty:kill', (_event, tabId: string) => {
    ptyManager!.kill(tabId)
  })

  ipcMain.on('pty:set-active-panes', (_event, paneIds: string[]) => {
    ptyManager!.setActivePanes(paneIds)
  })

  // After renderer finishes loading, check CLI and push status
  win!.webContents.once('did-finish-load', async () => {
    const status = await checkClaudeCli()
    win!.webContents.send('cli:status', status)
  })

  // Update checker: periodically poll GitHub Releases for newer versions
  updateChecker = new UpdateChecker(win)
  updateChecker.start()

  ipcMain.handle('update:check', () => updateChecker?.check())

  // In-app browser observations (live page marker + vector data in project)
  registerObservationHandlers()
})

// Clean up all ptys and watchers before quitting
app.on('before-quit', (event) => {
  if (!isQuitting) {
    // First pass: delay quit to let renderer save session
    event.preventDefault()
    isQuitting = true
    if (win && !win.isDestroyed()) {
      win.webContents.send('session:request-save')
    }
    // Give renderer 500ms to save, then quit for real
    setTimeout(() => {
      if (updateChecker) updateChecker.stop()
      if (ptyManager) ptyManager.destroyAll()
      if (sidebarWatcher) sidebarWatcher.destroy()
      app.quit()
    }, 500)
  } else {
    // Second pass (from setTimeout): allow quit, clean up
    if (updateChecker) updateChecker.stop()
    if (ptyManager) ptyManager.destroyAll()
    if (sidebarWatcher) sidebarWatcher.destroy()
  }
})

// macOS single-window app -- quit when window closes
app.on('window-all-closed', () => {
  app.quit()
})

// macOS dock click re-creation
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    const win = createMainWindow()
    createApplicationMenu(win)

    // Re-create managers for new window
    ptyManager = new PtyManager(win)
    sidebarWatcher = new SidebarWatcher(win)
    updateChecker = new UpdateChecker(win)
    updateChecker.start()

    if (is.dev && process.env.ELECTRON_RENDERER_URL) {
      win.loadURL(process.env.ELECTRON_RENDERER_URL)
    } else {
      win.loadFile(join(__dirname, '../renderer/index.html'))
    }
  }
})
