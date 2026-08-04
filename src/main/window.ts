import { BrowserWindow, shell } from 'electron'
import { is } from '@electron-toolkit/utils'
import windowStateKeeper from 'electron-window-state'
import { join } from 'path'

export function createMainWindow(): BrowserWindow {
  const mainWindowState = windowStateKeeper({
    defaultWidth: 1200,
    defaultHeight: 800
  })

  const isMac = process.platform === 'darwin'

  const win = new BrowserWindow({
    x: mainWindowState.x,
    y: mainWindowState.y,
    width: mainWindowState.width,
    height: mainWindowState.height,
    minWidth: 800,
    minHeight: 600,
    titleBarStyle: 'hidden',
    ...(isMac
      ? { trafficLightPosition: { x: 12, y: 12 } }
      : {
          titleBarOverlay: {
            color: '#0e0e10',
            symbolColor: '#a1a1aa',
            height: 40
          }
        }),
    backgroundColor: '#0e0e10',
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // In-app browser panels render sites in <webview> guests
      webviewTag: true
    }
  })

  // Prevent white flash -- show only after content is ready
  win.once('ready-to-show', () => {
    win.show()
  })

  // Open links in default browser instead of inside Electron (validated: https/http only)
  win.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url)
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        shell.openExternal(url)
      }
    } catch {
      // Invalid URL -- silently ignore
    }
    return { action: 'deny' }
  })

  // Block navigation away from the app (prevents XSS from hijacking preload API)
  win.webContents.on('will-navigate', (event, url) => {
    // Allow dev server reloads, block everything else
    if (is.dev && url.startsWith(process.env.ELECTRON_RENDERER_URL || '')) return
    event.preventDefault()
  })

  // Handle renderer crashes gracefully
  win.webContents.on('render-process-gone', (_event, details) => {
    console.error('[window] Renderer crashed:', details.reason)
    if (details.reason !== 'clean-exit') {
      win.webContents.reload()
    }
  })

  win.on('unresponsive', () => {
    console.error('[window] Window became unresponsive')
  })

  win.on('responsive', () => {
    console.log('[window] Window became responsive again')
  })

  // Persist window bounds (position + size) across restarts
  mainWindowState.manage(win)

  return win
}
