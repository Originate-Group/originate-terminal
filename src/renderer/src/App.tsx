import { useEffect, useState } from 'react'
import { PanelLeftOpen, Terminal, Plus, Columns2, Rows2 } from 'lucide-react'
import { BrowserPanel } from '@/components/browser/BrowserPanel'
import { toast } from 'sonner'
import { Toaster } from '@/components/ui/sonner'
import {
  useAppStore,
  getSessionSnapshot,
  restoreFromSnapshot,
  getActivePane,
  tabHasRunningPty,
  tabHasTerminal
} from '@/stores/app-store'
import type { Tab, AgentId } from '@/stores/app-store'
import { Titlebar } from '@/components/titlebar/Titlebar'
import { TabBar } from '@/components/tabs/TabBar'
import { Sidebar } from '@/components/sidebar/Sidebar'
import { TerminalPanel, disposeTerminal } from '@/components/terminal/TerminalPanel'
import { CliNotFound } from '@/components/errors/CliNotFound'
import { AuthExpired } from '@/components/errors/AuthExpired'
import { NotificationSettings } from '@/components/settings/NotificationSettings'
import { FirstRunSetup } from '@/components/settings/FirstRunSetup'
import { HelpPanel } from '@/components/help/HelpPanel'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'

function WelcomeView() {
  const modKey = window.api.platform === 'darwin' ? 'Cmd' : 'Ctrl'
  return (
    <div className="flex-1 overflow-y-auto">
      <div className="flex items-center justify-center h-full p-6">
        <div className="text-center space-y-8 max-w-lg">
          <div className="space-y-2">
            <h2 className="font-display text-lg font-medium text-foreground">
              Originate Terminal
            </h2>
            <p className="text-muted-foreground text-sm">
              Run Claude Code and other AI CLIs across all your projects in one window.
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 text-muted-foreground/60 text-xs flex-wrap">
            <div className="flex items-center gap-1.5">
              <Plus className="h-3 w-3" />
              <kbd className="font-mono bg-muted/50 px-1.5 py-0.5 rounded">
                {modKey}+T
              </kbd>
              <span>new session</span>
            </div>
            <span className="text-border">|</span>
            <div className="flex items-center gap-1.5">
              <Columns2 className="h-3 w-3" />
              <kbd className="font-mono bg-muted/50 px-1.5 py-0.5 rounded">
                {modKey}+D
              </kbd>
              <span>split right</span>
            </div>
            <span className="text-border">|</span>
            <div className="flex items-center gap-1.5">
              <Rows2 className="h-3 w-3" />
              <kbd className="font-mono bg-muted/50 px-1.5 py-0.5 rounded">
                {modKey}+Shift+D
              </kbd>
              <span>split down</span>
            </div>
            <span className="text-border">|</span>
            <div className="flex items-center gap-1.5">
              <Terminal className="h-3 w-3" />
              <span>select a working directory to start</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function forceCloseTab(tabId: string): void {
  const tab = useAppStore.getState().tabs.find((t) => t.id === tabId)
  if (tab) {
    for (const pane of tab.panes) {
      if (pane.cwd) window.api.ptyKill(pane.id)
      disposeTerminal(pane.id)
    }
  }
  useAppStore.getState().closeTab(tabId)
}

function forceClosePane(tabId: string, paneId: string): void {
  window.api.ptyKill(paneId)
  disposeTerminal(paneId)
  useAppStore.getState().closePane(tabId, paneId)
}

// Grid layout for 1-4 panes. 3+ panes always use a 2x2 grid; with 3, the last
// pane spans the remaining space. Direction decides row-major vs column-major.
function paneGridStyle(count: number, direction: 'row' | 'column'): React.CSSProperties {
  if (count <= 1) {
    return { gridTemplateColumns: '1fr', gridTemplateRows: '1fr' }
  }
  if (count === 2) {
    return direction === 'row'
      ? { gridTemplateColumns: '1fr 1fr', gridTemplateRows: '1fr' }
      : { gridTemplateColumns: '1fr', gridTemplateRows: '1fr 1fr' }
  }
  return {
    gridTemplateColumns: '1fr 1fr',
    gridTemplateRows: '1fr 1fr',
    gridAutoFlow: direction === 'column' ? 'column' : 'row'
  }
}

function paneSpanStyle(
  count: number,
  index: number,
  direction: 'row' | 'column'
): React.CSSProperties | undefined {
  if (count !== 3 || index !== 2) return undefined
  return direction === 'column'
    ? { gridRow: '1 / -1', gridColumn: '2' }
    : { gridColumn: '1 / -1' }
}

function PaneGrid({
  tab,
  isActive,
  onClosePaneRequest
}: {
  tab: Tab
  isActive: boolean
  onClosePaneRequest: (tabId: string, paneId: string) => void
}) {
  const setActivePane = useAppStore((s) => s.setActivePane)
  const panes = tab.panes.filter((p) => p.cwd)

  return (
    <div
      className="flex-1 min-h-0 gap-px bg-border"
      style={{
        display: 'grid',
        ...paneGridStyle(panes.length, tab.splitDirection)
      }}
    >
      {panes.map((pane, index) => (
        <TerminalPanel
          key={pane.id}
          paneId={pane.id}
          cwd={pane.cwd!}
          isVisible={isActive}
          isFocused={pane.id === tab.activePaneId}
          showFocusRing={panes.length > 1}
          onFocusRequest={() => setActivePane(tab.id, pane.id)}
          onCloseRequest={panes.length > 1 ? () => onClosePaneRequest(tab.id, pane.id) : undefined}
          style={paneSpanStyle(panes.length, index, tab.splitDirection)}
        />
      ))}
    </div>
  )
}

// Draggable divider between the terminal area and the browser panel.
// A fullscreen overlay during the drag keeps pointer events away from webviews.
function BrowserSplitDivider() {
  const setBrowserSplit = useAppStore((s) => s.setBrowserSplit)
  const [dragging, setDragging] = useState(false)

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    const container = e.currentTarget.parentElement
    if (!container) return
    const rect = container.getBoundingClientRect()
    setDragging(true)

    const onMove = (ev: PointerEvent): void => {
      setBrowserSplit((rect.right - ev.clientX) / rect.width)
    }
    const onUp = (): void => {
      setDragging(false)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  return (
    <>
      <div
        className="w-1 shrink-0 cursor-col-resize bg-border hover:bg-accent/50 transition-colors"
        onPointerDown={handlePointerDown}
      />
      {dragging && <div className="fixed inset-0 z-40 cursor-col-resize" />}
    </>
  )
}

interface ClosingTarget {
  tabId: string
  paneId?: string // set = closing a single pane, not the whole tab
}

function App(): React.JSX.Element {
  const cliStatus = useAppStore((s) => s.cliStatus)
  const sidebarOpen = useAppStore((s) => s.sidebarOpen)
  const toggleSidebar = useAppStore((s) => s.toggleSidebar)
  const setCliStatus = useAppStore((s) => s.setCliStatus)
  const switchToTabByIndex = useAppStore((s) => s.switchToTabByIndex)
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen)
  const tabs = useAppStore((s) => s.tabs)
  const activeTabId = useAppStore((s) => s.activeTabId)
  const browserSplit = useAppStore((s) => s.browserSplit)
  const [cmdWClosing, setCmdWClosing] = useState<ClosingTarget | null>(null)

  // Close button on a split pane: confirm if its terminal is still running
  const requestClosePane = (tabId: string, paneId: string): void => {
    const tab = useAppStore.getState().tabs.find((t) => t.id === tabId)
    const pane = tab?.panes.find((p) => p.id === paneId)
    if (!pane) return
    if (!pane.ptyExited) {
      setCmdWClosing({ tabId, paneId })
      return
    }
    forceClosePane(tabId, paneId)
  }

  // Apply persisted interface scale on mount
  useEffect(() => {
    window.api.setZoomFactor(useAppStore.getState().uiScale)
  }, [])

  // Restore session on mount (before IPC wiring)
  useEffect(() => {
    window.api.sessionLoad().then((data) => {
      if (data && data.tabs.length > 0) {
        restoreFromSnapshot(data)
      }
    })
  }, [])

  // First-launch detection: auto-open help panel for new users
  useEffect(() => {
    const hasLaunched = localStorage.getItem('has-launched-before')
    if (!hasLaunched) {
      localStorage.setItem('has-launched-before', 'true')
      useAppStore.getState().setHelpPanelOpen(true)
    }
  }, [])

  // Periodic save: debounced on tab state changes
  useEffect(() => {
    let saveTimer: ReturnType<typeof setTimeout> | null = null

    const unsubscribe = useAppStore.subscribe(
      (state) => {
        return {
          tabIds: state.tabs.map(t => t.id).join(','),
          activeTabId: state.activeTabId,
          panes: state.tabs
            .map(t => t.panes.map(p => `${p.id}:${p.cwd ?? ''}`).join('|'))
            .join(','),
          sidebarRoots: state.tabs.map(t => t.sidebarRoot).join(','),
          expandedPaths: JSON.stringify(state.sidebarExpandedPaths),
          browsers: JSON.stringify(state.tabs.map(t => t.browser ?? null)),
        }
      },
      () => {
        if (saveTimer) clearTimeout(saveTimer)
        saveTimer = setTimeout(() => {
          const snapshot = getSessionSnapshot()
          window.api.sessionSave(snapshot)
        }, 5000)
      },
      { equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b) }
    )

    return () => {
      if (saveTimer) clearTimeout(saveTimer)
      unsubscribe()
    }
  }, [])

  // Wire IPC listeners on mount
  useEffect(() => {
    const cleanups = [
      window.api.onCliStatusChange((status) => setCliStatus(status)),

      window.api.onNewTab(() => {
        useAppStore.getState().addTab()
      }),

      window.api.onCloseTab(() => {
        const state = useAppStore.getState()
        const id = state.activeTabId
        if (!id) return
        const tab = state.tabs.find((t) => t.id === id)
        if (!tab) return

        // Multiple panes: Cmd+W closes the focused pane, not the tab
        const terminalPanes = tab.panes.filter((p) => p.cwd)
        if (terminalPanes.length > 1) {
          const pane = getActivePane(tab)
          if (!pane.ptyExited) {
            setCmdWClosing({ tabId: id, paneId: pane.id })
            return
          }
          forceClosePane(id, pane.id)
          return
        }

        if (tabHasRunningPty(tab)) {
          setCmdWClosing({ tabId: id })
          return
        }
        forceCloseTab(id)
      }),

      window.api.onSwitchTab((index) => switchToTabByIndex(index)),
      window.api.onOpenSettings(() => {
        const state = useAppStore.getState()
        if (!state.settingsOpen) state.setHelpPanelOpen(false)
        setSettingsOpen(!state.settingsOpen)
      }),

      // PTY exit events. In a split, a pane whose shell exits (ctrl+d / exit)
      // closes itself; a lone pane keeps the tab open showing the dead state.
      window.api.onPtyExit((paneId) => {
        const state = useAppStore.getState()
        state.setPanePtyExited(paneId)
        const tab = state.findTabByPaneId(paneId)
        if (tab && tab.panes.filter((p) => p.cwd).length > 1) {
          forceClosePane(tab.id, paneId)
        }
      }),

      // Track background tab busy state from pty data flow
      (() => {
        const busyTimers = new Map<string, ReturnType<typeof setTimeout>>()
        return window.api.onPtyData((paneId) => {
          const state = useAppStore.getState()
          const tab = state.findTabByPaneId(paneId)
          if (!tab || tab.id === state.activeTabId) return
          // Data flowing → mark busy
          state.markPaneBusy(paneId)
          // Reset idle timer — clear busy after 2s of silence
          const existing = busyTimers.get(tab.id)
          if (existing) clearTimeout(existing)
          busyTimers.set(tab.id, setTimeout(() => {
            useAppStore.getState().setTabBusy(tab.id, false)
            busyTimers.delete(tab.id)
          }, 2000))
        })
      })(),

      // Background tab activity (Claude finished)
      window.api.onPtyActivity((paneId) => {
        useAppStore.getState().markPaneActivity(paneId)
      }),

      // AI CLI detection (claude/codex/gemini/aider badges)
      window.api.onPtyAgent((paneId, agent) => {
        useAppStore.getState().setPaneAgent(paneId, agent as AgentId | null)
      }),

      // Quit-time save: main process requests final snapshot before exit
      window.api.onSessionSaveRequest(() => {
        const snapshot = getSessionSnapshot()
        window.api.sessionSave(snapshot)
      }),

      // Open requests for the in-app browser: webview popups (no paneId) go
      // to the active tab; appopen/$BROWSER calls go to the pane's own tab
      window.api.onBrowserOpenUrl((url, paneId) => {
        const state = useAppStore.getState()
        // file:// URLs from shells may carry raw spaces; encode them
        const clean =
          url.startsWith('file://') && url.includes(' ')
            ? 'file://' + encodeURI(url.slice(7))
            : url
        const tab = paneId ? state.findTabByPaneId(paneId) : undefined
        const targetTabId = tab?.id ?? state.activeTabId
        if (targetTabId) state.addBrowserTab(targetTabId, clean)
      })
    ]

    // Split shortcuts: Cmd+D (right) / Cmd+Shift+D (down)
    const handleSplitKey = (e: KeyboardEvent): void => {
      const mod = window.api.platform === 'darwin' ? e.metaKey : e.ctrlKey
      if (!mod || e.altKey) return
      // Cmd+Shift+B: toggle the in-app browser for the active tab
      if (e.key.toLowerCase() === 'b' && e.shiftKey) {
        e.preventDefault()
        e.stopPropagation()
        const state = useAppStore.getState()
        if (state.activeTabId) state.toggleTabBrowser(state.activeTabId)
        return
      }
      if (e.key.toLowerCase() !== 'd') return
      e.preventDefault()
      e.stopPropagation()
      const state = useAppStore.getState()
      if (state.activeTabId) {
        state.splitPane(state.activeTabId, e.shiftKey ? 'column' : 'row')
      }
    }
    window.addEventListener('keydown', handleSplitKey, true)
    cleanups.push(() => window.removeEventListener('keydown', handleSplitKey, true))

    // Before-unload: kill all ptys
    const handleBeforeUnload = (): void => {
      for (const tab of useAppStore.getState().tabs) {
        for (const pane of tab.panes) {
          if (pane.cwd) {
            window.api.ptyKill(pane.id)
          }
        }
      }
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    cleanups.push(() => window.removeEventListener('beforeunload', handleBeforeUnload))

    return () => cleanups.forEach((fn) => fn())
  }, [])

  // Update checker: show toast when new version available
  useEffect(() => {
    const cleanup = window.api.onUpdateAvailable((info) => {
      toast.info(`Update available: v${info.version}`, {
        description: `You're running v${info.currentVersion}. Click to download the latest version.`,
        duration: Infinity,
        action: {
          label: 'Download',
          onClick: () => {
            window.api.openExternal(info.downloadUrl ?? info.releaseUrl)
          }
        }
      })
    })
    return cleanup
  }, [])

  // Sync visible panes to main process for notification detection
  const activeTab = tabs.find((t) => t.id === activeTabId)
  const activePaneKey = activeTab
    ? activeTab.panes.filter((p) => p.cwd).map((p) => p.id).join(',')
    : ''
  useEffect(() => {
    window.api.ptySetActivePanes(activePaneKey ? activePaneKey.split(',') : [])
  }, [activePaneKey])

  // CLI not found: full-screen blocker
  if (cliStatus?.error === 'not_found') {
    return (
      <div className="flex flex-col h-screen bg-background text-foreground font-sans">
        <CliNotFound />
        <Toaster richColors position="bottom-right" />
      </div>
    )
  }

  const closingTab = cmdWClosing ? tabs.find((t) => t.id === cmdWClosing.tabId) : null
  const closingIsPane = !!cmdWClosing?.paneId

  return (
    <div className="flex flex-col h-screen bg-background text-foreground font-sans">
      <Titlebar />
      <TabBar />
      <div className="flex flex-1 overflow-hidden">
        {sidebarOpen ? (
          <Sidebar />
        ) : (
          <button
            className="shrink-0 w-10 flex items-start justify-center pt-3 bg-sidebar border-r border-sidebar-border text-muted-foreground hover:text-sidebar-foreground transition-colors"
            onClick={toggleSidebar}
            title="Expand sidebar"
          >
            <PanelLeftOpen className="size-4" />
          </button>
        )}
        <div className="relative flex flex-col flex-1 overflow-hidden">
          {tabs.map((tab) => {
            const isActive = tab.id === activeTabId
            const hasTerminal = tabHasTerminal(tab)
            const hasBrowser = !!tab.browser && tab.browser.tabs.length > 0
            // Inactive tabs without a terminal or browser pages need no DOM
            if (!isActive && !hasTerminal && !hasBrowser) return null
            return (
              // Keep inactive terminals mounted so their sessions and scrollback
              // survive tab switches. Browser guests are mounted only for the
              // active workspace below; restoring every saved guest at startup
              // can otherwise create hundreds of live webviews.
              <div
                key={tab.id}
                className="flex flex-1 min-h-0 overflow-hidden"
                style={
                  isActive
                    ? {}
                    : { position: 'absolute', inset: 0, visibility: 'hidden', pointerEvents: 'none' }
                }
              >
                {hasTerminal ? (
                  <PaneGrid tab={tab} isActive={isActive} onClosePaneRequest={requestClosePane} />
                ) : (
                  <WelcomeView />
                )}
                {isActive && tab.browser?.open && (
                  <>
                    <BrowserSplitDivider />
                    <div className="shrink-0 min-w-0 h-full" style={{ width: `${browserSplit * 100}%` }}>
                      <BrowserPanel tab={tab} />
                    </div>
                  </>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {cliStatus?.error === 'auth_expired' && <AuthExpired />}

      {/* Cmd+W close confirmation */}
      <Dialog open={!!cmdWClosing} onOpenChange={(open) => { if (!open) setCmdWClosing(null) }}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{closingIsPane ? 'Close pane?' : 'Close tab?'}</DialogTitle>
            <DialogDescription>
              {closingIsPane
                ? 'This pane has a running terminal session. Closing will terminate the process.'
                : `${closingTab ? `"${closingTab.label}"` : 'This tab'} has a running terminal session. Closing will terminate the process.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCmdWClosing(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (cmdWClosing) {
                  if (cmdWClosing.paneId) {
                    forceClosePane(cmdWClosing.tabId, cmdWClosing.paneId)
                  } else {
                    forceCloseTab(cmdWClosing.tabId)
                  }
                }
                setCmdWClosing(null)
              }}
            >
              {closingIsPane ? 'Close Pane' : 'Close Tab'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <NotificationSettings />
      <FirstRunSetup />
      <HelpPanel />
      <Toaster richColors position="bottom-right" />
    </div>
  )
}

export default App
