import { create } from 'zustand'
import { subscribeWithSelector } from 'zustand/middleware'
import { getScrollback, getTerminalDimensions, applyDisplaySettings, applyTerminalFont } from '@/components/terminal/TerminalPanel'
import type { SoundId } from '@/lib/notification-sound'
import { DEFAULT_TERMINAL_FONT, isTerminalFontId } from '@/lib/terminal-fonts'
import type { TerminalFontId } from '@/lib/terminal-fonts'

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

// A project is a named workspace holding one or more directories, with its own
// set of tabs. Persisted to localStorage independently of the tab session.
export interface Project {
  id: string
  name: string
  roots: string[]
}

export function labelForRoot(path: string): string {
  return path.split('/').filter(Boolean).pop() ?? path
}

function loadProjects(): Project[] {
  try {
    const parsed = JSON.parse(localStorage.getItem('projects-v1') || '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function saveProjects(projects: Project[]): void {
  localStorage.setItem('projects-v1', JSON.stringify(projects))
}

// Resolve the project owning a directory, creating one when none does
function ensureProject(projects: Project[], root: string): { projects: Project[]; id: string } {
  const existing = projects.find((p) => p.roots.includes(root))
  if (existing) return { projects, id: existing.id }
  const project: Project = { id: crypto.randomUUID(), name: labelForRoot(root), roots: [root] }
  const next = [...projects, project]
  saveProjects(next)
  return { projects: next, id: project.id }
}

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

// One page open in a tab's in-app browser panel
export interface BrowserTab {
  id: string
  /** Current URL (updated as the webview navigates; initial src on mount/restore) */
  url: string
  title: string
}

export interface TabBrowserState {
  open: boolean
  tabs: BrowserTab[]
  activeTabId: string | null
}

export interface Tab {
  id: string
  label: string
  panes: Pane[]
  activePaneId: string
  splitDirection: 'row' | 'column'
  projectId: string
  sidebarRoot: string
  hasActivity: boolean
  isBusy: boolean
  notificationSound?: SoundId
  /** In-app browser panel: undefined until first opened */
  browser?: TabBrowserState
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

  // Projects
  projects: Project[]
  /** Create (or find) the project owning this directory; returns its id */
  addProject: (root: string) => string
  addProjectDirectory: (projectId: string, root: string) => void
  removeProjectDirectory: (projectId: string, root: string) => void
  /** Remove a project and all its tabs (caller kills ptys first); returns false if it's the last project */
  removeProject: (projectId: string) => boolean
  /** Last active tab per project, so switching projects returns where you left off */
  lastActiveTabByProject: Record<string, string>
  /** Switch to a project's tab set, creating a first tab if it has none */
  switchToProject: (projectId: string) => void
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

  // In-app browser (per working tab)
  toggleTabBrowser: (tabId: string) => void
  /** Open a URL in a new browser tab (defaults to the active working tab) */
  addBrowserTab: (tabId: string, url?: string) => void
  closeBrowserTab: (tabId: string, browserTabId: string) => void
  setActiveBrowserTab: (tabId: string, browserTabId: string) => void
  updateBrowserTab: (tabId: string, browserTabId: string, patch: Partial<Pick<BrowserTab, 'url' | 'title'>>) => void
  /** Browser panel width as a fraction of the tab content area (persisted) */
  browserSplit: number
  setBrowserSplit: (fraction: number) => void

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
  terminalFont: TerminalFontId
  setTerminalFont: (font: TerminalFontId) => void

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
    projectId: partial?.projectId ?? '',
    sidebarRoot: partial?.sidebarRoot ?? getDefaultRoot(),
    hasActivity: false,
    isBusy: false
  }
}

// Resolve initial projects before the store exists: the welcome tab needs one
const initialProjectState = ensureProject(loadProjects(), getDefaultRoot())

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
  tabs: [makeTab({ id: 'welcome', label: 'Welcome', projectId: initialProjectState.id })],
  activeTabId: 'welcome',

  addTab: (tab) => {
    // New tabs stay in the active project unless another project is specified
    const state = get()
    const active = state.tabs.find((t) => t.id === state.activeTabId)
    const projectId = tab?.projectId ?? active?.projectId ?? state.projects[0]?.id ?? ''
    const project = state.projects.find((p) => p.id === projectId)
    const inheritedRoot =
      projectId === active?.projectId ? active?.sidebarRoot : project?.roots[0]
    const newTab = makeTab({ ...tab, projectId, sidebarRoot: tab?.sidebarRoot ?? inheritedRoot })
    set((s) => ({
      tabs: [...s.tabs, newTab],
      activeTabId: newTab.id,
      lastActiveTabByProject: { ...s.lastActiveTabByProject, [projectId]: newTab.id }
    }))
  },

  // Projects
  projects: initialProjectState.projects,

  addProject: (root) => {
    const { projects } = get()
    const result = ensureProject(projects, root)
    if (result.projects !== projects) set({ projects: result.projects })
    return result.id
  },

  addProjectDirectory: (projectId, root) => {
    set((state) => {
      const projects = state.projects.map((p) =>
        p.id === projectId && !p.roots.includes(root) ? { ...p, roots: [...p.roots, root] } : p
      )
      saveProjects(projects)
      return { projects }
    })
  },

  removeProjectDirectory: (projectId, root) => {
    set((state) => {
      const projects = state.projects.map((p) =>
        p.id === projectId && p.roots.length > 1
          ? { ...p, roots: p.roots.filter((r) => r !== root) }
          : p
      )
      saveProjects(projects)
      return { projects }
    })
  },

  removeProject: (projectId) => {
    const state = get()
    if (state.projects.length <= 1) return false
    const nextProjects = state.projects.filter((p) => p.id !== projectId)
    saveProjects(nextProjects)

    const removedTabIds = state.tabs.filter((t) => t.projectId === projectId).map((t) => t.id)
    const remainingTabs = state.tabs.filter((t) => t.projectId !== projectId)
    const expanded = { ...state.sidebarExpandedPaths }
    for (const id of removedTabIds) delete expanded[id]
    const { [projectId]: _, ...lastActive } = state.lastActiveTabByProject

    set({
      projects: nextProjects,
      tabs: remainingTabs,
      sidebarExpandedPaths: expanded,
      lastActiveTabByProject: lastActive
    })

    // Active tab lived in the deleted project: land on another project
    if (!remainingTabs.some((t) => t.id === state.activeTabId)) {
      get().switchToProject(nextProjects[0].id)
    }
    return true
  },

  lastActiveTabByProject: {},

  switchToProject: (projectId) => {
    const { tabs, lastActiveTabByProject, projects } = get()
    const projectTabs = tabs.filter((t) => t.projectId === projectId)
    if (projectTabs.length === 0) {
      const project = projects.find((p) => p.id === projectId)
      if (!project) return
      get().addTab({ projectId, sidebarRoot: project.roots[0] })
      return
    }
    const remembered = lastActiveTabByProject[projectId]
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
      const closedProject = tabs[index].projectId
      const sameProject = newTabs.filter((t) => t.projectId === closedProject)
      if (sameProject.length > 0) {
        const before = tabs.slice(0, index).reverse().find((t) => t.projectId === closedProject && t.id !== id)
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
        lastActiveTabByProject: tab
          ? { ...state.lastActiveTabByProject, [tab.projectId]: id }
          : state.lastActiveTabByProject,
        tabs: state.tabs.map((t) =>
          t.id === id ? { ...t, hasActivity: false, isBusy: false } : t
        )
      }
    })
  },

  switchToTabByIndex: (index) => {
    // Index within the active project's tab set (the visible tab bar)
    const { tabs, activeTabId } = get()
    const activeProject = tabs.find((t) => t.id === activeTabId)?.projectId
    const projectTabs = tabs.filter((t) => t.projectId === activeProject)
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
      projectId: tab.projectId,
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

  // In-app browser
  toggleTabBrowser: (tabId) =>
    set((state) => ({
      tabs: state.tabs.map((t) => {
        if (t.id !== tabId) return t
        const browser = t.browser ?? { open: false, tabs: [], activeTabId: null }
        if (!browser.open && browser.tabs.length === 0) {
          // First open: start with a blank tab
          const bt: BrowserTab = { id: crypto.randomUUID(), url: 'about:blank', title: 'New Tab' }
          return { ...t, browser: { open: true, tabs: [bt], activeTabId: bt.id } }
        }
        return { ...t, browser: { ...browser, open: !browser.open } }
      })
    })),

  addBrowserTab: (tabId, url) =>
    set((state) => ({
      tabs: state.tabs.map((t) => {
        if (t.id !== tabId) return t
        const browser = t.browser ?? { open: false, tabs: [], activeTabId: null }
        const bt: BrowserTab = {
          id: crypto.randomUUID(),
          url: url ?? 'about:blank',
          title: url ? url : 'New Tab'
        }
        return { ...t, browser: { open: true, tabs: [...browser.tabs, bt], activeTabId: bt.id } }
      })
    })),

  closeBrowserTab: (tabId, browserTabId) =>
    set((state) => ({
      tabs: state.tabs.map((t) => {
        if (t.id !== tabId || !t.browser) return t
        const index = t.browser.tabs.findIndex((bt) => bt.id === browserTabId)
        if (index === -1) return t
        const tabs = t.browser.tabs.filter((bt) => bt.id !== browserTabId)
        // Last browser tab closed: hide the panel too
        if (tabs.length === 0) {
          return { ...t, browser: { open: false, tabs: [], activeTabId: null } }
        }
        const activeTabId =
          t.browser.activeTabId === browserTabId
            ? tabs[Math.min(index, tabs.length - 1)].id
            : t.browser.activeTabId
        return { ...t, browser: { ...t.browser, tabs, activeTabId } }
      })
    })),

  setActiveBrowserTab: (tabId, browserTabId) =>
    set((state) => ({
      tabs: state.tabs.map((t) =>
        t.id === tabId && t.browser
          ? { ...t, browser: { ...t.browser, activeTabId: browserTabId } }
          : t
      )
    })),

  updateBrowserTab: (tabId, browserTabId, patch) =>
    set((state) => {
      let changed = false
      const tabs = state.tabs.map((t) => {
        if (t.id !== tabId || !t.browser) return t

        const browserTabs = t.browser.tabs.map((bt) => {
          if (bt.id !== browserTabId) return bt
          const nextUrl = patch.url ?? bt.url
          const nextTitle = patch.title ?? bt.title
          if (nextUrl === bt.url && nextTitle === bt.title) return bt
          changed = true
          return { ...bt, ...patch }
        })

        return changed ? { ...t, browser: { ...t.browser, tabs: browserTabs } } : t
      })

      return changed ? { tabs } : state
    }),

  browserSplit: (() => {
    const stored = Number(localStorage.getItem('browser-split'))
    return stored >= 0.2 && stored <= 0.8 ? stored : 0.45
  })(),
  setBrowserSplit: (fraction) => {
    const clamped = Math.min(0.8, Math.max(0.2, fraction))
    localStorage.setItem('browser-split', String(clamped))
    set({ browserSplit: clamped })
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
    set((state) => {
      // Migrate projects still holding the old default (incl. the first-run '' root)
      const projects = state.projects.map((p) => {
        if (!p.roots.includes(prev)) return p
        const roots = [...new Set(p.roots.map((r) => (r === prev ? path : r)))]
        return { ...p, roots, name: p.name || labelForRoot(path) }
      })
      saveProjects(projects)
      return {
        defaultRoot: path,
        projects,
        // Retarget tabs still sat on the old default so the choice applies immediately
        tabs: state.tabs.map((t) => (t.sidebarRoot === prev ? { ...t, sidebarRoot: path } : t))
      }
    })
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
  terminalFont: (() => {
    const stored = localStorage.getItem('display-terminal-font')
    return isTerminalFontId(stored) ? stored : DEFAULT_TERMINAL_FONT
  })(),
  setTerminalFont: (font) => {
    localStorage.setItem('display-terminal-font', font)
    set({ terminalFont: font })
    void applyTerminalFont(font)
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
        browser: tab.browser && tab.browser.tabs.length
          ? {
              open: tab.browser.open,
              tabs: tab.browser.tabs.map((bt) => ({ id: bt.id, url: bt.url, title: bt.title })),
              activeTabId: tab.browser.activeTabId
            }
          : undefined,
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

  // Map each restored tab to the project owning its root (creating as needed)
  let projects = useAppStore.getState().projects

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
    const ensured = ensureProject(projects, st.sidebarRoot)
    projects = ensured.projects
    return {
      id: st.id,
      label: st.label,
      panes: finalPanes,
      activePaneId:
        st.activePaneId && finalPanes.some(p => p.id === st.activePaneId)
          ? st.activePaneId
          : finalPanes[0].id,
      splitDirection: st.splitDirection ?? 'row',
      projectId: ensured.id,
      sidebarRoot: st.sidebarRoot,
      hasActivity: false,
      isBusy: false,
      browser: st.browser
        ? {
            open: st.browser.open,
            tabs: st.browser.tabs,
            activeTabId:
              st.browser.activeTabId && st.browser.tabs.some((bt) => bt.id === st.browser!.activeTabId)
                ? st.browser.activeTabId
                : st.browser.tabs[0]?.id ?? null
          }
        : undefined,
    }
  })

  useAppStore.setState({
    projects,
    tabs,
    activeTabId: data.activeTabId && tabs.some(t => t.id === data.activeTabId)
      ? data.activeTabId
      : tabs[0].id,
    sidebarExpandedPaths: data.sidebarExpandedPaths ?? {},
  })
}
