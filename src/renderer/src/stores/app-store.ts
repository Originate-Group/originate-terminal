import { create } from 'zustand'
import { subscribeWithSelector } from 'zustand/middleware'
import { getScrollback, getTerminalDimensions, applyDisplaySettings } from '@/components/terminal/TerminalPanel'
import type { SoundId } from '@/lib/notification-sound'

// User-configurable default code directory (persisted to localStorage).
// Empty until the user chooses one; the first-run overlay blocks until then.
export function getDefaultRoot(): string {
  return localStorage.getItem('default-root') || ''
}

// True once the user has explicitly chosen a default root
export function hasChosenDefaultRoot(): boolean {
  return !!localStorage.getItem('default-root')
}

export const MAX_PANES = 4

// Scrollback data from a previous session, consumed once by TerminalPanel on mount
export const restoredScrollbacks = new Map<string, { data: string; cols: number; rows: number }>()

export type AgentId = 'claude' | 'codex' | 'gemini' | 'aider'

export interface Pane {
  id: string // pty + terminal cache key
  cwd?: string
  ptyExited: boolean
  /** AI CLI currently running in this pane (detected from the pty's process tree) */
  agent?: AgentId | null
}

export interface Tab {
  id: string
  label: string
  panes: Pane[]
  activePaneId: string
  splitDirection: 'row' | 'column'
  sidebarRoot: string
  hasActivity: boolean
  isBusy: boolean
  notificationSound?: SoundId
}

export function getActivePane(tab: Tab): Pane {
  return tab.panes.find((p) => p.id === tab.activePaneId) ?? tab.panes[0]
}

/** A tab "has a terminal" if any pane has a working directory */
export function tabHasTerminal(tab: Tab): boolean {
  return tab.panes.some((p) => p.cwd)
}

/** A tab is "running" if any pane has a live (non-exited) pty */
export function tabHasRunningPty(tab: Tab): boolean {
  return tab.panes.some((p) => p.cwd && !p.ptyExited)
}

interface AppState {
  // CLI status
  cliStatus: CliStatus | null
  setCliStatus: (status: CliStatus) => void

  // Tabs
  tabs: Tab[]
  activeTabId: string | null
  addTab: (tab?: Partial<Tab>) => void
  /** Last active tab per project root, so switching projects returns where you left off */
  lastActiveTabByRoot: Record<string, string>
  switchToProject: (root: string) => void
  closeTab: (id: string) => void
  setActiveTab: (id: string) => void
  switchToTabByIndex: (index: number) => void
  setTabCwd: (tabId: string, cwd: string) => void
  setTabSidebarRoot: (tabId: string, path: string) => void
  setTabHasActivity: (tabId: string, hasActivity: boolean) => void
  setTabBusy: (tabId: string, busy: boolean) => void
  setTabNotificationSound: (tabId: string, sound: SoundId) => void

  // Panes
  splitPane: (tabId: string, direction: 'row' | 'column') => void
  closePane: (tabId: string, paneId: string) => void
  setActivePane: (tabId: string, paneId: string) => void
  findTabByPaneId: (paneId: string) => Tab | undefined
  setPanePtyExited: (paneId: string) => void
  markPaneBusy: (paneId: string) => void
  markPaneActivity: (paneId: string) => void
  setPaneAgent: (paneId: string, agent: AgentId | null) => void
  /** Move all of a tab's terminals into another tab's split grid (Chrome-style split view) */
  mergeTabIntoTab: (sourceTabId: string, targetTabId: string) => void
  /** Move a pane out of a split into its own tab */
  popPaneToTab: (tabId: string, paneId: string) => void

  // Per-tab sidebar state
  sidebarExpandedPaths: Record<string, string[]>
  toggleSidebarPath: (tabId: string, path: string) => void

  // Sidebar
  sidebarOpen: boolean
  toggleSidebar: () => void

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

  // Default code directory
  defaultRoot: string
  setDefaultRoot: (path: string) => void

  // Display settings
  fontSize: number
  lineHeight: number
  setFontSize: (size: number) => void
  setLineHeight: (height: number) => void

  // Interface scale (whole-window zoom, 1 = 100%)
  uiScale: number
  setUiScale: (scale: number) => void
}

function makePane(partial?: Partial<Pane>): Pane {
  return {
    id: partial?.id ?? crypto.randomUUID(),
    cwd: partial?.cwd,
    ptyExited: false
  }
}

function makeTab(partial?: Partial<Tab>): Tab {
  const panes = partial?.panes?.length ? partial.panes : [makePane({ id: partial?.id })]
  return {
    id: partial?.id ?? crypto.randomUUID(),
    label: partial?.label ?? 'New Tab',
    panes,
    activePaneId: partial?.activePaneId ?? panes[0].id,
    splitDirection: partial?.splitDirection ?? 'row',
    sidebarRoot: partial?.sidebarRoot ?? getDefaultRoot(),
    hasActivity: false,
    isBusy: false
  }
}

const FONT_SIZE_MIN = 9
const FONT_SIZE_MAX = 24
const UI_SCALE_MIN = 0.7
const UI_SCALE_MAX = 1.5
const LINE_HEIGHT_MIN = 1.0
const LINE_HEIGHT_MAX = 2.0

export const useAppStore = create<AppState>()(subscribeWithSelector((set, get) => ({
  // CLI status
  cliStatus: null,
  setCliStatus: (status) => set({ cliStatus: status }),

  // Tabs
  tabs: [makeTab({ id: 'welcome', label: 'Welcome' })],
  activeTabId: 'welcome',

  addTab: (tab) => {
    // New tabs stay in the active project unless an explicit root is given
    const active = get().tabs.find((t) => t.id === get().activeTabId)
    const newTab = makeTab({ ...tab, sidebarRoot: tab?.sidebarRoot ?? active?.sidebarRoot })
    set((state) => ({
      tabs: [...state.tabs, newTab],
      activeTabId: newTab.id,
      lastActiveTabByRoot: { ...state.lastActiveTabByRoot, [newTab.sidebarRoot]: newTab.id }
    }))
  },

  lastActiveTabByRoot: {},

  switchToProject: (root) => {
    const { tabs, lastActiveTabByRoot } = get()
    const projectTabs = tabs.filter((t) => t.sidebarRoot === root)
    if (projectTabs.length === 0) return
    const remembered = lastActiveTabByRoot[root]
    const target = projectTabs.find((t) => t.id === remembered) ?? projectTabs[0]
    get().setActiveTab(target.id)
  },

  closeTab: (id) => {
    const { tabs, activeTabId, sidebarExpandedPaths } = get()
    if (tabs.length <= 1) return

    const index = tabs.findIndex((t) => t.id === id)
    if (index === -1) return

    const newTabs = tabs.filter((t) => t.id !== id)

    let newActiveId = activeTabId
    if (activeTabId === id) {
      // Prefer the nearest remaining tab in the same project
      const closedRoot = tabs[index].sidebarRoot
      const sameProject = newTabs.filter((t) => t.sidebarRoot === closedRoot)
      if (sameProject.length > 0) {
        const before = tabs.slice(0, index).reverse().find((t) => t.sidebarRoot === closedRoot && t.id !== id)
        newActiveId = (before ?? sameProject[0]).id
      } else {
        const nextIndex = Math.min(index, newTabs.length - 1)
        newActiveId = newTabs[nextIndex].id
      }
    }

    const { [id]: _, ...remainingPaths } = sidebarExpandedPaths

    set({ tabs: newTabs, activeTabId: newActiveId, sidebarExpandedPaths: remainingPaths })
  },

  setActiveTab: (id) => {
    set((state) => {
      const tab = state.tabs.find((t) => t.id === id)
      return {
        activeTabId: id,
        lastActiveTabByRoot: tab
          ? { ...state.lastActiveTabByRoot, [tab.sidebarRoot]: id }
          : state.lastActiveTabByRoot,
        tabs: state.tabs.map((t) =>
          t.id === id ? { ...t, hasActivity: false, isBusy: false } : t
        )
      }
    })
  },

  switchToTabByIndex: (index) => {
    // Index within the active project's tab set (the visible tab bar)
    const { tabs, activeTabId } = get()
    const activeRoot = tabs.find((t) => t.id === activeTabId)?.sidebarRoot
    const projectTabs = tabs.filter((t) => t.sidebarRoot === activeRoot)
    if (index >= 0 && index < projectTabs.length) {
      get().setActiveTab(projectTabs[index].id)
    }
  },

  // Sets the cwd of the tab's ACTIVE pane (the welcome-tab "pick a folder" flow)
  setTabCwd: (tabId, cwd) =>
    set((state) => ({
      tabs: state.tabs.map((t) =>
        t.id === tabId
          ? {
              ...t,
              label: cwd.split('/').filter(Boolean).pop() ?? cwd,
              panes: t.panes.map((p) =>
                p.id === t.activePaneId ? { ...p, cwd } : p
              )
            }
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

  // Panes
  splitPane: (tabId, direction) => {
    const tab = get().tabs.find((t) => t.id === tabId)
    if (!tab || tab.panes.length >= MAX_PANES) return
    const source = getActivePane(tab)
    if (!source.cwd) return // nothing to split from (welcome tab)

    const newPane = makePane({ cwd: source.cwd })
    const sourceIndex = tab.panes.findIndex((p) => p.id === source.id)
    const panes = [...tab.panes]
    panes.splice(sourceIndex + 1, 0, newPane)

    set((state) => ({
      tabs: state.tabs.map((t) =>
        t.id === tabId
          ? {
              ...t,
              panes,
              activePaneId: newPane.id,
              // First split decides the axis; later splits keep it
              splitDirection: t.panes.length === 1 ? direction : t.splitDirection
            }
          : t
      )
    }))
  },

  closePane: (tabId, paneId) =>
    set((state) => ({
      tabs: state.tabs.map((t) => {
        if (t.id !== tabId || t.panes.length <= 1) return t
        const panes = t.panes.filter((p) => p.id !== paneId)
        return {
          ...t,
          panes,
          activePaneId: t.activePaneId === paneId ? panes[0].id : t.activePaneId
        }
      })
    })),

  setActivePane: (tabId, paneId) =>
    set((state) => ({
      tabs: state.tabs.map((t) =>
        t.id === tabId && t.activePaneId !== paneId ? { ...t, activePaneId: paneId } : t
      )
    })),

  findTabByPaneId: (paneId) =>
    get().tabs.find((t) => t.panes.some((p) => p.id === paneId)),

  setPanePtyExited: (paneId) =>
    set((state) => ({
      tabs: state.tabs.map((t) =>
        t.panes.some((p) => p.id === paneId)
          ? {
              ...t,
              panes: t.panes.map((p) =>
                p.id === paneId ? { ...p, ptyExited: true } : p
              )
            }
          : t
      )
    })),

  markPaneBusy: (paneId) => {
    const tab = get().findTabByPaneId(paneId)
    if (tab && !tab.isBusy) get().setTabBusy(tab.id, true)
  },

  markPaneActivity: (paneId) => {
    const tab = get().findTabByPaneId(paneId)
    if (tab) {
      get().setTabBusy(tab.id, false)
      get().setTabHasActivity(tab.id, true)
    }
  },

  setPaneAgent: (paneId, agent) =>
    set((state) => ({
      tabs: state.tabs.map((t) =>
        t.panes.some((p) => p.id === paneId)
          ? {
              ...t,
              panes: t.panes.map((p) => (p.id === paneId ? { ...p, agent } : p))
            }
          : t
      )
    })),

  mergeTabIntoTab: (sourceTabId, targetTabId) => {
    if (sourceTabId === targetTabId) return
    const state = get()
    const source = state.tabs.find((t) => t.id === sourceTabId)
    const target = state.tabs.find((t) => t.id === targetTabId)
    if (!source || !target) return

    const movingPanes = source.panes.filter((p) => p.cwd)
    if (!movingPanes.length) return
    const targetPanes = target.panes.filter((p) => p.cwd)
    if (targetPanes.length + movingPanes.length > MAX_PANES) return

    const { [sourceTabId]: _, ...remainingPaths } = state.sidebarExpandedPaths

    set((s) => ({
      tabs: s.tabs
        .filter((t) => t.id !== sourceTabId)
        .map((t) =>
          t.id === targetTabId
            ? {
                ...t,
                panes: [...targetPanes, ...movingPanes],
                activePaneId: movingPanes[0].id,
                label: targetPanes.length ? `${t.label} + ${source.label}` : source.label
              }
            : t
        ),
      activeTabId: targetTabId,
      sidebarExpandedPaths: remainingPaths
    }))
  },

  popPaneToTab: (tabId, paneId) => {
    const state = get()
    const tab = state.tabs.find((t) => t.id === tabId)
    if (!tab) return
    const pane = tab.panes.find((p) => p.id === paneId)
    if (!pane?.cwd) return
    if (tab.panes.filter((p) => p.cwd).length <= 1) return

    const remaining = tab.panes.filter((p) => p.id !== paneId)
    const folderName = pane.cwd.split('/').filter(Boolean).pop() ?? pane.cwd
    const newTab = makeTab({
      label: folderName,
      panes: [pane],
      activePaneId: pane.id,
      sidebarRoot: tab.sidebarRoot
    })

    const index = state.tabs.findIndex((t) => t.id === tabId)
    const tabs = [...state.tabs]
    tabs[index] = {
      ...tab,
      panes: remaining,
      activePaneId: tab.activePaneId === paneId ? remaining[0].id : tab.activePaneId,
      // Back to a single pane: label reverts to that pane's folder
      label:
        remaining.length === 1 && remaining[0].cwd
          ? remaining[0].cwd.split('/').filter(Boolean).pop()!
          : tab.label
    }
    tabs.splice(index + 1, 0, newTab)
    set({ tabs, activeTabId: newTab.id })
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

  // Default code directory (persisted to localStorage)
  defaultRoot: getDefaultRoot(),
  setDefaultRoot: (path) => {
    const prev = get().defaultRoot
    localStorage.setItem('default-root', path)
    set((state) => ({
      defaultRoot: path,
      // Retarget tabs still sat on the old default so the choice applies immediately
      tabs: state.tabs.map((t) => (t.sidebarRoot === prev ? { ...t, sidebarRoot: path } : t))
    }))
  },

  // Display settings (persisted to localStorage)
  fontSize: (() => {
    const stored = Number(localStorage.getItem('display-font-size'))
    return stored >= FONT_SIZE_MIN && stored <= FONT_SIZE_MAX ? stored : 13
  })(),
  lineHeight: (() => {
    const stored = Number(localStorage.getItem('display-line-height'))
    return stored >= LINE_HEIGHT_MIN && stored <= LINE_HEIGHT_MAX ? stored : 1.3
  })(),
  setFontSize: (size) => {
    const clamped = Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, Math.round(size)))
    localStorage.setItem('display-font-size', String(clamped))
    set({ fontSize: clamped })
    applyDisplaySettings(clamped, get().lineHeight)
  },
  setLineHeight: (height) => {
    const clamped = Math.min(LINE_HEIGHT_MAX, Math.max(LINE_HEIGHT_MIN, Math.round(height * 10) / 10))
    localStorage.setItem('display-line-height', String(clamped))
    set({ lineHeight: clamped })
    applyDisplaySettings(get().fontSize, clamped)
  },

  // Interface scale (persisted to localStorage, applied on load in App)
  uiScale: (() => {
    const stored = Number(localStorage.getItem('ui-scale'))
    return stored >= UI_SCALE_MIN && stored <= UI_SCALE_MAX ? stored : 1
  })(),
  setUiScale: (scale) => {
    const clamped = Math.min(UI_SCALE_MAX, Math.max(UI_SCALE_MIN, Math.round(scale * 20) / 20))
    localStorage.setItem('ui-scale', String(clamped))
    set({ uiScale: clamped })
    window.api.setZoomFactor(clamped)
  },
})))

// --- Session persistence (module-level, NOT inside Zustand store) ---

export function getSessionSnapshot(): SessionData {
  const state = useAppStore.getState()
  return {
    version: 2,
    tabs: state.tabs
      .filter(tabHasTerminal)
      .map(tab => ({
        id: tab.id,
        label: tab.label,
        sidebarRoot: tab.sidebarRoot,
        splitDirection: tab.splitDirection,
        activePaneId: tab.activePaneId,
        panes: tab.panes
          .filter(p => p.cwd)
          .map(p => ({
            id: p.id,
            cwd: p.cwd!,
            scrollback: getScrollback(p.id),
            ...getTerminalDimensions(p.id),
          })),
      })),
    activeTabId: state.activeTabId,
    sidebarExpandedPaths: state.sidebarExpandedPaths,
  }
}

export function restoreFromSnapshot(data: SessionData): void {
  if (!data.tabs.length) return

  restoredScrollbacks.clear()

  const tabs: Tab[] = data.tabs.map(st => {
    // v2 format: panes array. v1 legacy: single cwd/scrollback on the tab itself.
    const serializedPanes = st.panes?.length
      ? st.panes
      : st.cwd
        ? [{ id: st.id, cwd: st.cwd, scrollback: st.scrollback ?? '', cols: st.cols ?? 80, rows: st.rows ?? 24 }]
        : []

    const panes: Pane[] = serializedPanes.map(sp => ({
      id: sp.id,
      cwd: sp.cwd,
      ptyExited: false,
    }))

    for (const sp of serializedPanes) {
      if (sp.scrollback) {
        restoredScrollbacks.set(sp.id, {
          data: sp.scrollback,
          cols: sp.cols,
          rows: sp.rows,
        })
      }
    }

    const finalPanes = panes.length ? panes : [makePane({ id: st.id })]
    return {
      id: st.id,
      label: st.label,
      panes: finalPanes,
      activePaneId:
        st.activePaneId && finalPanes.some(p => p.id === st.activePaneId)
          ? st.activePaneId
          : finalPanes[0].id,
      splitDirection: st.splitDirection ?? 'row',
      sidebarRoot: st.sidebarRoot,
      hasActivity: false,
      isBusy: false,
    }
  })

  useAppStore.setState({
    tabs,
    activeTabId: data.activeTabId && tabs.some(t => t.id === data.activeTabId)
      ? data.activeTabId
      : tabs[0].id,
    sidebarExpandedPaths: data.sidebarExpandedPaths ?? {},
  })
}
