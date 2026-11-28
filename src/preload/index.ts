import { contextBridge, ipcRenderer, webFrame } from 'electron'

export interface CliStatus {
  available: boolean
  path?: string
  error?: 'not_found' | 'auth_expired' | 'unknown'
  message?: string
}

export interface SerializedPane {
  id: string
  cwd: string
  scrollback: string // from @xterm/addon-serialize
  cols: number // terminal dimensions at save time
  rows: number
}

export interface SerializedTab {
  id: string
  label: string
  sidebarRoot: string
  // v2 format
  panes?: SerializedPane[]
  activePaneId?: string
  splitDirection?: 'row' | 'column'
  // In-app browser panel state (v3+)
  browser?: SerializedBrowser
  // v1 legacy format (single terminal per tab)
  cwd?: string
  scrollback?: string
  cols?: number
  rows?: number
}

export interface SerializedBrowser {
  open: boolean
  tabs: { id: string; url: string; title: string }[]
  activeTabId: string | null
}

export interface SessionData {
  version: number
  tabs: SerializedTab[]
  activeTabId: string | null
  sidebarExpandedPaths: Record<string, string[]>
}

export interface ObservationSavePayload {
  projectRoot: string
  page: string
  title: string
  points: Array<{ x: number; y: number }>
  viewport: { width: number; height: number }
}

export interface UpdateInfo {
  version: string
  currentVersion: string
  releaseUrl: string
  releaseNotes: string
  downloadUrl?: string
}

const api = {
  // CLI status
  checkCliAvailable: (): Promise<CliStatus> => ipcRenderer.invoke('cli:check'),
  onCliStatusChange: (callback: (status: CliStatus) => void): (() => void) => {
    const handler = (_event: unknown, status: CliStatus): void => callback(status)
    ipcRenderer.on('cli:status', handler)
    return () => {
      ipcRenderer.removeListener('cli:status', handler)
    }
  },

  // Tab management (from menu shortcuts)
  onNewTab: (callback: () => void): (() => void) => {
    const handler = (): void => callback()
    ipcRenderer.on('tabs:new', handler)
    return () => {
      ipcRenderer.removeListener('tabs:new', handler)
    }
  },
  onCloseTab: (callback: () => void): (() => void) => {
    const handler = (): void => callback()
    ipcRenderer.on('tabs:close', handler)
    return () => {
      ipcRenderer.removeListener('tabs:close', handler)
    }
  },
  onSwitchTab: (callback: (index: number) => void): (() => void) => {
    const handler = (_event: unknown, index: number): void => callback(index)
    ipcRenderer.on('tabs:switch', handler)
    return () => {
      ipcRenderer.removeListener('tabs:switch', handler)
    }
  },
  onOpenSettings: (callback: () => void): (() => void) => {
    const handler = (): void => callback()
    ipcRenderer.on('app:open-settings', handler)
    return () => {
      ipcRenderer.removeListener('app:open-settings', handler)
    }
  },

  // Filesystem
  listDirectory: (
    dirPath: string,
    showHidden?: boolean
  ): Promise<{ name: string; path: string; isDirectory: boolean }[]> =>
    ipcRenderer.invoke('fs:list-directory', dirPath, showHidden ?? false),

  // Dialogs
  openFolderDialog: (defaultPath?: string): Promise<string | null> =>
    ipcRenderer.invoke('dialog:open-folder', defaultPath),

  // PTY lifecycle
  ptySpawn: (tabId: string, cwd: string): Promise<void> =>
    ipcRenderer.invoke('pty:spawn', tabId, cwd),

  ptyWrite: (tabId: string, data: string): void => {
    ipcRenderer.send('pty:write', tabId, data)
  },

  ptyResize: (tabId: string, cols: number, rows: number): void => {
    ipcRenderer.send('pty:resize', tabId, cols, rows)
  },

  ptyKill: (tabId: string): Promise<void> =>
    ipcRenderer.invoke('pty:kill', tabId),

  ptySetActivePanes: (paneIds: string[]): void => {
    ipcRenderer.send('pty:set-active-panes', paneIds)
  },

  // PTY events (main -> renderer)
  onPtyData: (callback: (tabId: string, data: string) => void): (() => void) => {
    const handler = (_event: unknown, tabId: string, data: string): void =>
      callback(tabId, data)
    ipcRenderer.on('pty:data', handler)
    return () => {
      ipcRenderer.removeListener('pty:data', handler)
    }
  },

  onPtyExit: (callback: (tabId: string, exitCode: number) => void): (() => void) => {
    const handler = (_event: unknown, tabId: string, exitCode: number): void =>
      callback(tabId, exitCode)
    ipcRenderer.on('pty:exit', handler)
    return () => {
      ipcRenderer.removeListener('pty:exit', handler)
    }
  },

  onPtyActivity: (callback: (tabId: string) => void): (() => void) => {
    const handler = (_event: unknown, tabId: string): void => callback(tabId)
    ipcRenderer.on('pty:activity', handler)
    return () => {
      ipcRenderer.removeListener('pty:activity', handler)
    }
  },

  onPtyBusy: (callback: (tabId: string) => void): (() => void) => {
    const handler = (_event: unknown, tabId: string): void => callback(tabId)
    ipcRenderer.on('pty:busy', handler)
    return () => {
      ipcRenderer.removeListener('pty:busy', handler)
    }
  },

  onPtyAgent: (callback: (paneId: string, agent: string | null) => void): (() => void) => {
    const handler = (_event: unknown, paneId: string, agent: string | null): void =>
      callback(paneId, agent)
    ipcRenderer.on('pty:agent', handler)
    return () => {
      ipcRenderer.removeListener('pty:agent', handler)
    }
  },

  // Session persistence
  sessionSave: (data: SessionData): Promise<void> =>
    ipcRenderer.invoke('session:save', data),

  sessionLoad: (): Promise<SessionData | null> =>
    ipcRenderer.invoke('session:load'),

  onSessionSaveRequest: (callback: () => void): (() => void) => {
    const handler = (): void => callback()
    ipcRenderer.on('session:request-save', handler)
    return () => {
      ipcRenderer.removeListener('session:request-save', handler)
    }
  },

  // Shell
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke('shell:open-external', url),

  // In-app browser observations
  onToggleBrowserAnnotation: (callback: () => void): (() => void) => {
    const handler = (): void => callback()
    ipcRenderer.on('browser:toggle-annotation', handler)
    return () => {
      ipcRenderer.removeListener('browser:toggle-annotation', handler)
    }
  },
  observationSave: (
    payload: ObservationSavePayload
  ): Promise<{ observationPath: string; latestObservationPath: string }> =>
    ipcRenderer.invoke('observation:save', payload),

  // In-app browser: open requests from webview popups (no paneId) and from
  // the appopen shell helper (paneId = originating pane)
  onBrowserOpenUrl: (callback: (url: string, paneId?: string) => void): (() => void) => {
    const handler = (_event: unknown, url: string, paneId?: string): void => callback(url, paneId)
    ipcRenderer.on('browser:open-url', handler)
    return () => {
      ipcRenderer.removeListener('browser:open-url', handler)
    }
  },

  // Interface scale (whole-window zoom)
  setZoomFactor: (factor: number): void => webFrame.setZoomFactor(factor),

  // Sidebar watcher
  sidebarWatch: (rootPath: string): Promise<void> =>
    ipcRenderer.invoke('sidebar:watch', rootPath),
  sidebarUnwatch: (): Promise<void> => ipcRenderer.invoke('sidebar:unwatch'),
  onSidebarFsEvent: (
    callback: (parentPaths: string[]) => void
  ): (() => void) => {
    const handler = (_event: unknown, parentPaths: string[]): void => callback(parentPaths)
    ipcRenderer.on('sidebar:fs-event', handler)
    return () => {
      ipcRenderer.removeListener('sidebar:fs-event', handler)
    }
  },

  // Filesystem operations
  createFolder: (
    folderPath: string
  ): Promise<{ success: boolean; error?: string }> =>
    ipcRenderer.invoke('fs:create-folder', folderPath),
  createFile: (filePath: string): Promise<{ success: boolean; error?: string }> =>
    ipcRenderer.invoke('fs:create-file', filePath),
  trashItem: (itemPath: string): Promise<{ success: boolean; error?: string }> =>
    ipcRenderer.invoke('fs:trash-item', itemPath),
  revealInFinder: (fullPath: string): Promise<void> =>
    ipcRenderer.invoke('fs:reveal-in-finder', fullPath),

  // Update checker
  onUpdateAvailable: (callback: (info: UpdateInfo) => void): (() => void) => {
    const handler = (_event: unknown, info: UpdateInfo): void => callback(info)
    ipcRenderer.on('update:available', handler)
    return () => {
      ipcRenderer.removeListener('update:available', handler)
    }
  },
  checkForUpdates: (): Promise<UpdateInfo | null> => ipcRenderer.invoke('update:check'),

  // Platform info
  platform: process.platform
}

contextBridge.exposeInMainWorld('api', api)
