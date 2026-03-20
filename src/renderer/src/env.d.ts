/// <reference types="vite/client" />

interface CliStatus {
  available: boolean
  path?: string
  error?: 'not_found' | 'auth_expired' | 'unknown'
  message?: string
}

interface DepartmentStatus {
  department: string
  total: number
  completed: number
  currentPhase?: string
  currentFocus?: string
  label: string
}

interface ClientStatus {
  clientName: string
  clientPath: string
  departments: DepartmentStatus[]
  hasRootState: boolean
  rootPhase?: string
}

interface SerializedTab {
  id: string
  label: string
  cwd: string
  sidebarRoot: string
  scrollback: string // from @xterm/addon-serialize
  cols: number // terminal dimensions at save time
  rows: number
}

interface SessionData {
  version: 1
  tabs: SerializedTab[]
  activeTabId: string | null
  sidebarExpandedPaths: Record<string, string[]>
}

interface DirEntry {
  name: string
  path: string
  isDirectory: boolean
}

interface UpdateInfo {
  version: string
  currentVersion: string
  releaseUrl: string
  releaseNotes: string
  downloadUrl?: string
}

interface ElectronAPI {
  // CLI status
  checkCliAvailable: () => Promise<CliStatus>
  onCliStatusChange: (callback: (status: CliStatus) => void) => () => void

  // Tab management
  onNewTab: (callback: () => void) => () => void
  onCloseTab: (callback: () => void) => () => void
  onSwitchTab: (callback: (index: number) => void) => () => void
  onOpenSettings: (callback: () => void) => () => void

  // Filesystem
  listDirectory: (dirPath: string, showHidden?: boolean) => Promise<DirEntry[]>
  hasPlanning: (dirPath: string) => Promise<boolean>
  hasPlanningBatch: (dirPaths: string[]) => Promise<boolean[]>

  // Dialogs
  openFolderDialog: (defaultPath?: string) => Promise<string | null>

  // PTY lifecycle
  ptySpawn: (tabId: string, cwd: string) => Promise<void>
  ptyWrite: (tabId: string, data: string) => void
  ptyResize: (tabId: string, cols: number, rows: number) => void
  ptyKill: (tabId: string) => Promise<void>
  ptySetActiveTab: (tabId: string) => void

  // PTY events (main -> renderer)
  onPtyData: (callback: (tabId: string, data: string) => void) => () => void
  onPtyExit: (callback: (tabId: string, exitCode: number) => void) => () => void
  onPtyActivity: (callback: (tabId: string) => void) => () => void
  onPtyBusy: (callback: (tabId: string) => void) => () => void

  // Dashboard
  dashboardWatch: (rootPath: string) => Promise<ClientStatus[]>
  dashboardUnwatch: () => Promise<void>
  onDashboardUpdate: (callback: (clients: ClientStatus[]) => void) => () => void

  // Session persistence
  sessionSave: (data: SessionData) => Promise<void>
  sessionLoad: () => Promise<SessionData | null>
  onSessionSaveRequest: (callback: () => void) => () => void

  // Shell
  openExternal: (url: string) => Promise<void>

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

interface Window {
  api: ElectronAPI
}
