export interface CliStatus {
  available: boolean
  path?: string
  error?: 'not_found' | 'auth_expired' | 'unknown'
  message?: string
}

export interface SerializedPane {
  id: string
  cwd: string
  scrollback: string
  cols: number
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
  // v1 legacy format (single terminal per tab)
  cwd?: string
  scrollback?: string
  cols?: number
  rows?: number
  browser?: SerializedBrowser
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

export interface ElectronAPI {
  // CLI status
  checkCliAvailable: () => Promise<CliStatus>
  onCliStatusChange: (callback: (status: CliStatus) => void) => () => void

  // Tab management
  onNewTab: (callback: () => void) => () => void
  onCloseTab: (callback: () => void) => () => void
  onSwitchTab: (callback: (index: number) => void) => () => void
  onOpenSettings: (callback: () => void) => () => void

  // Filesystem
  listDirectory: (
    dirPath: string,
    showHidden?: boolean
  ) => Promise<{ name: string; path: string; isDirectory: boolean }[]>

  // Dialogs
  openFolderDialog: (defaultPath?: string) => Promise<string | null>

  // PTY lifecycle
  ptySpawn: (tabId: string, cwd: string) => Promise<void>
  ptyWrite: (tabId: string, data: string) => void
  ptyResize: (tabId: string, cols: number, rows: number) => void
  ptyKill: (tabId: string) => Promise<void>
  ptySetActivePanes: (paneIds: string[]) => void

  // PTY events (main -> renderer)
  onPtyData: (callback: (tabId: string, data: string) => void) => () => void
  onPtyExit: (callback: (tabId: string, exitCode: number) => void) => () => void
  onPtyActivity: (callback: (tabId: string) => void) => () => void
  onPtyBusy: (callback: (tabId: string) => void) => () => void
  onPtyAgent: (callback: (paneId: string, agent: string | null) => void) => () => void

  // Session persistence
  sessionSave: (data: SessionData) => Promise<void>
  sessionLoad: () => Promise<SessionData | null>
  onSessionSaveRequest: (callback: () => void) => () => void

  // Shell
  openExternal: (url: string) => Promise<void>

  // In-app browser observations
  onToggleBrowserAnnotation: (callback: () => void) => () => void
  observationSave: (
    payload: ObservationSavePayload
  ) => Promise<{ observationPath: string; latestObservationPath: string }>
  onBrowserOpenUrl: (callback: (url: string, paneId?: string) => void) => () => void
  setZoomFactor: (factor: number) => void

  // Sidebar watcher
  sidebarWatch: (rootPath: string) => Promise<void>
  sidebarUnwatch: () => Promise<void>
  onSidebarFsEvent: (callback: (parentPaths: string[]) => void) => () => void

  // Filesystem operations
  createFolder: (folderPath: string) => Promise<{ success: boolean; error?: string }>
  createFile: (filePath: string) => Promise<{ success: boolean; error?: string }>
  trashItem: (itemPath: string) => Promise<{ success: boolean; error?: string }>
  revealInFinder: (fullPath: string) => Promise<void>

  // Update checker
  onUpdateAvailable: (callback: (info: UpdateInfo) => void) => () => void
  checkForUpdates: () => Promise<UpdateInfo | null>

  // Platform info
  platform: string
}

declare global {
  interface Window {
    api: ElectronAPI
  }
}
