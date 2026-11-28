import { Menu, BrowserWindow, app } from 'electron'
import { is } from '@electron-toolkit/utils'

export function createApplicationMenu(win: BrowserWindow): void {
  const isMac = process.platform === 'darwin'

  const template: Electron.MenuItemConstructorOptions[] = [
    // macOS app menu (first menu gets the app name automatically)
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' as const },
              { type: 'separator' as const },
              {
                label: 'Settings...',
                accelerator: 'Cmd+,',
                click: (): void => win.webContents.send('app:open-settings')
              },
              { type: 'separator' as const },
              { role: 'hide' as const },
              { role: 'hideOthers' as const },
              { role: 'unhide' as const },
              { type: 'separator' as const },
              { role: 'quit' as const }
            ]
          }
        ]
      : []),

    // File menu
    {
      label: 'File',
      submenu: [
        {
          label: 'New Tab',
          accelerator: 'CmdOrCtrl+T',
          click: (): void => win.webContents.send('tabs:new')
        },
        {
          label: 'Close Tab',
          accelerator: 'CmdOrCtrl+W',
          click: (): void => win.webContents.send('tabs:close')
        },
        ...(!isMac
          ? [
              { type: 'separator' as const },
              {
                label: 'Settings...',
                accelerator: 'Ctrl+,',
                click: (): void => win.webContents.send('app:open-settings')
              }
            ]
          : []),
        { type: 'separator' },
        isMac ? { role: 'close' as const } : { role: 'quit' as const }
      ]
    },

    // Edit menu (standard macOS undo/redo/cut/copy/paste)
    { role: 'editMenu' },

    // View menu
    {
      label: 'View',
      submenu: [
        {
          label: 'Draw Browser Observation',
          accelerator: 'CmdOrCtrl+Alt+B',
          click: (): void => win.webContents.send('browser:toggle-annotation')
        },
        { type: 'separator' },
        ...(is.dev
          ? [
              { role: 'reload' as const },
              { role: 'forceReload' as const },
              { role: 'toggleDevTools' as const },
              { type: 'separator' as const }
            ]
          : []),
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },

    // Tab switching shortcuts (Cmd+1 through Cmd+9)
    {
      label: 'Tab',
      submenu: Array.from({ length: 9 }, (_, i) => ({
        label: `Tab ${i + 1}`,
        accelerator: `CmdOrCtrl+${i + 1}`,
        click: (): void => win.webContents.send('tabs:switch', i)
      }))
    },

    // Window menu (standard macOS minimize/zoom/etc.)
    { role: 'windowMenu' }
  ]

  const menu = Menu.buildFromTemplate(template)
  Menu.setApplicationMenu(menu)
}
