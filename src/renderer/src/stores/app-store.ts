import { create } from 'zustand'
import { subscribeWithSelector } from 'zustand/middleware'
import { getScrollback, getTerminalDimensions } from '@/components/terminal/TerminalPanel'
import type { SoundId } from '@/lib/notification-sound'

export const DEFAULT_ROOT = '~/Code'

// Scrollback data from a previous session, consumed once by TerminalPanel on mount
export const restoredScrollbacks = new Map<string, { data: string; cols: number; rows: number }>()

export interface Tab {
  id: string
  label: string
  cwd?: string
  sidebarRoot: string
  hasActivity: boolean
  isBusy: boolean
  ptyExited: boolean
  pendingCommand?: string
  notificationSound?: SoundId
}

interface AppState {
  // CLI status
  cliStatus: CliStatus | null
  setCliStatus: (status: CliStatus) => void

  // Tabs
  tabs: Tab[]
  activeTabId: string | null
  addTab: (tab?: Partial<Tab>) => void
  closeTab: (id: string) => void
  setActiveTab: (id: string) => void
  switchToTabByIndex: (index: number) => void
  setTabCwd: (tabId: string, cwd: string) => void
  setTabSidebarRoot: (tabId: string, path: string) => void
  setTabHasActivity: (tabId: string, hasActivity: boolean) => void
  setTabBusy: (tabId: string, busy: boolean) => void
  setTabNotificationSound: (tabId: string, sound: SoundId) => void
  setTabPtyExited: (tabId: string) => void
  setTabPendingCommand: (tabId: string, command: string) => void
  clearTabPendingCommand: (tabId: string) => string | undefined

  // Per-tab sidebar state
  sidebarExpandedPaths: Record<string, string[]>
  toggleSidebarPath: (tabId: string, path: string) => void

  // Sidebar
  sidebarOpen: boolean
  toggleSidebar: () => void

  // Command panel (right side)
  commandPanelOpen: boolean
  toggleCommandPanel: () => void

  // Dashboard
  clients: ClientStatus[]
  setClients: (clients: ClientStatus[]) => void
  expandedDepartments: Record<string, boolean>
  toggleDepartment: (key: string) => void

  // Settings
  settingsOpen: boolean
  setSettingsOpen: (open: boolean) => void

  // Help panel
  helpPanelOpen: boolean
  setHelpPanelOpen: (open: boolean) => void

  // Sidebar hidden files toggle
  showHiddenFiles: boolean
  toggleHiddenFiles: () => void

  // Notification settings
  notificationVolume: number
  notificationSound: SoundId
  setNotificationVolume: (volume: number) => void
  setNotificationSound: (sound: SoundId) => void
}

function makeTab(partial?: Partial<Tab>): Tab {
  return {
    id: partial?.id ?? crypto.randomUUID(),
    label: partial?.label ?? 'New Tab',
    cwd: partial?.cwd,
    sidebarRoot: partial?.sidebarRoot ?? DEFAULT_ROOT,
    hasActivity: false,
    isBusy: false,
    ptyExited: false,
    pendingCommand: partial?.pendingCommand
  }
}

export const useAppStore = create<AppState>()(subscribeWithSelector((set, get) => ({
  // CLI status
  cliStatus: null,
  setCliStatus: (status) => set({ cliStatus: status }),

  // Tabs
  tabs: [makeTab({ id: 'welcome', label: 'Welcome' })],
  activeTabId: 'welcome',

  addTab: (tab) => {
    const newTab = makeTab(tab)
    set((state) => ({
      tabs: [...state.tabs, newTab],
      activeTabId: newTab.id
    }))
  },

  closeTab: (id) => {
    const { tabs, activeTabId, sidebarExpandedPaths } = get()
    if (tabs.length <= 1) return

    const index = tabs.findIndex((t) => t.id === id)
    if (index === -1) return

    const newTabs = tabs.filter((t) => t.id !== id)

    let newActiveId = activeTabId
    if (activeTabId === id) {
      const nextIndex = Math.min(index, newTabs.length - 1)
      newActiveId = newTabs[nextIndex].id
    }

    const { [id]: _, ...remainingPaths } = sidebarExpandedPaths

    set({ tabs: newTabs, activeTabId: newActiveId, sidebarExpandedPaths: remainingPaths })
  },

  setActiveTab: (id) => {
    set((state) => ({
      activeTabId: id,
      tabs: state.tabs.map((t) =>
        t.id === id ? { ...t, hasActivity: false, isBusy: false } : t
      )
    }))
  },

  switchToTabByIndex: (index) => {
    const { tabs } = get()
    if (index >= 0 && index < tabs.length) {
      get().setActiveTab(tabs[index].id)
    }
  },

  setTabCwd: (tabId, cwd) =>
    set((state) => ({
      tabs: state.tabs.map((t) =>
        t.id === tabId
          ? { ...t, cwd, label: cwd.split('/').filter(Boolean).pop() ?? cwd }
          : t
      ),
    })),

  setTabSidebarRoot: (tabId, path) =>
    set((state) => ({
      tabs: state.tabs.map((t) => (t.id === tabId ? { ...t, sidebarRoot: path } : t)),
      // Clear expanded paths for this tab since root changed
      sidebarExpandedPaths: { ...state.sidebarExpandedPaths, [tabId]: [] }
    })),

  setTabHasActivity: (tabId, hasActivity) =>
    set((state) => ({
      tabs: state.tabs.map((t) =>
        t.id === tabId ? { ...t, hasActivity } : t
      ),
    })),

  setTabBusy: (tabId, busy) =>
    set((state) => ({
      tabs: state.tabs.map((t) =>
        t.id === tabId ? { ...t, isBusy: busy } : t
      ),
    })),

  setTabNotificationSound: (tabId, sound) =>
    set((state) => ({
      tabs: state.tabs.map((t) =>
        t.id === tabId ? { ...t, notificationSound: sound } : t
      ),
    })),

  setTabPtyExited: (tabId) =>
    set((state) => ({
      tabs: state.tabs.map((t) =>
        t.id === tabId ? { ...t, ptyExited: true } : t
      ),
    })),

  setTabPendingCommand: (tabId, command) =>
    set((state) => ({
      tabs: state.tabs.map((t) =>
        t.id === tabId ? { ...t, pendingCommand: command } : t
      ),
    })),

  clearTabPendingCommand: (tabId) => {
    const tab = get().tabs.find((t) => t.id === tabId)
    const cmd = tab?.pendingCommand
    if (cmd) {
      set((state) => ({
        tabs: state.tabs.map((t) =>
          t.id === tabId ? { ...t, pendingCommand: undefined } : t
        ),
      }))
    }
    return cmd
  },

  // Per-tab sidebar expanded paths
  sidebarExpandedPaths: {},

  toggleSidebarPath: (tabId, path) =>
    set((state) => {
      const current = state.sidebarExpandedPaths[tabId] ?? []
      const isExpanded = current.includes(path)
      return {
        sidebarExpandedPaths: {
          ...state.sidebarExpandedPaths,
          [tabId]: isExpanded
            ? current.filter((p) => p !== path)
            : [...current, path]
        }
      }
    }),

  // Sidebar
  sidebarOpen: true,
  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),

  // Command panel
  commandPanelOpen: false,
  toggleCommandPanel: () => set((state) => ({ commandPanelOpen: !state.commandPanelOpen })),

  // Dashboard
  clients: [],
  setClients: (clients) => set({ clients }),
  expandedDepartments: {},
  toggleDepartment: (key) =>
    set((state) => ({
      expandedDepartments: {
        ...state.expandedDepartments,
        [key]: !state.expandedDepartments[key]
      }
    })),

  // Settings
  settingsOpen: false,
  setSettingsOpen: (open) => set({ settingsOpen: open }),

  // Help panel
  helpPanelOpen: false,
  setHelpPanelOpen: (open) => set({ helpPanelOpen: open }),

  // Sidebar hidden files toggle
  showHiddenFiles: false,
  toggleHiddenFiles: () => set((state) => ({ showHiddenFiles: !state.showHiddenFiles })),

  // Notification settings (persisted to localStorage)
  notificationVolume: (() => {
    const stored = localStorage.getItem('notification-volume')
    return stored !== null ? Number(stored) : 50
  })(),
  notificationSound: (localStorage.getItem('notification-sound') as SoundId) || 'chirp',
  setNotificationVolume: (volume) => {
    localStorage.setItem('notification-volume', String(volume))
    set({ notificationVolume: volume })
  },
  setNotificationSound: (sound) => {
    localStorage.setItem('notification-sound', sound)
    set({ notificationSound: sound })
  },
})))

// --- Session persistence (module-level, NOT inside Zustand store) ---

export function getSessionSnapshot(): SessionData {
  const state = useAppStore.getState()
  return {
    version: 1,
    tabs: state.tabs
      .filter(tab => tab.cwd)
      .map(tab => ({
        id: tab.id,
        label: tab.label,
        cwd: tab.cwd!,
        sidebarRoot: tab.sidebarRoot,
        scrollback: getScrollback(tab.id),
        ...getTerminalDimensions(tab.id),
      })),
    activeTabId: state.activeTabId,
    sidebarExpandedPaths: state.sidebarExpandedPaths,
  }
}

export function restoreFromSnapshot(data: SessionData): void {
  if (!data.tabs.length) return

  const tabs: Tab[] = data.tabs.map(st => ({
    id: st.id,
    label: st.label,
    cwd: st.cwd,
    sidebarRoot: st.sidebarRoot,
    hasActivity: false,
    isBusy: false,
    ptyExited: false,
  }))

  // Populate scrollback map for TerminalPanel to consume on mount
  restoredScrollbacks.clear()
  for (const st of data.tabs) {
    if (st.scrollback) {
      restoredScrollbacks.set(st.id, {
        data: st.scrollback,
        cols: st.cols,
        rows: st.rows,
      })
    }
  }

  useAppStore.setState({
    tabs,
    activeTabId: data.activeTabId && tabs.some(t => t.id === data.activeTabId)
      ? data.activeTabId
      : tabs[0].id,
    sidebarExpandedPaths: data.sidebarExpandedPaths ?? {},
  })
}
