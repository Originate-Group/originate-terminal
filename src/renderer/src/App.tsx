import { useEffect, useState } from 'react'
import { PanelLeftOpen, PanelRightOpen, Terminal, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Toaster } from '@/components/ui/sonner'
import { useAppStore, getSessionSnapshot, restoreFromSnapshot } from '@/stores/app-store'
import { Titlebar } from '@/components/titlebar/Titlebar'
import { TabBar } from '@/components/tabs/TabBar'
import { Sidebar } from '@/components/sidebar/Sidebar'
import { CommandPanel } from '@/components/commands/CommandPanel'
import { TerminalPanel, disposeTerminal } from '@/components/terminal/TerminalPanel'
import { CliNotFound } from '@/components/errors/CliNotFound'
import { AuthExpired } from '@/components/errors/AuthExpired'
import { NotificationSettings } from '@/components/settings/NotificationSettings'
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
  return (
    <div className="flex-1 overflow-y-auto">
      <div className="flex items-center justify-center h-full p-6">
        <div className="text-center space-y-8 max-w-lg">
          <div className="space-y-2">
            <h2 className="font-display text-lg font-medium text-foreground">
              Originate Terminal
            </h2>
            <p className="text-muted-foreground text-sm">
              Manage Claude Code sessions across clients and departments.
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 text-muted-foreground/60 text-xs">
            <div className="flex items-center gap-1.5">
              <Plus className="h-3 w-3" />
              <kbd className="font-mono bg-muted/50 px-1.5 py-0.5 rounded">
                {window.api.platform === 'darwin' ? 'Cmd' : 'Ctrl'}+T
              </kbd>
              <span>new session</span>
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
  window.api.ptyKill(tabId)
  disposeTerminal(tabId)
  useAppStore.getState().closeTab(tabId)
}

function App(): React.JSX.Element {
  const cliStatus = useAppStore((s) => s.cliStatus)
  const sidebarOpen = useAppStore((s) => s.sidebarOpen)
  const toggleSidebar = useAppStore((s) => s.toggleSidebar)
  const commandPanelOpen = useAppStore((s) => s.commandPanelOpen)
  const toggleCommandPanel = useAppStore((s) => s.toggleCommandPanel)
  const setCliStatus = useAppStore((s) => s.setCliStatus)
  const switchToTabByIndex = useAppStore((s) => s.switchToTabByIndex)
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen)
  const tabs = useAppStore((s) => s.tabs)
  const activeTabId = useAppStore((s) => s.activeTabId)
  const [cmdWClosingTabId, setCmdWClosingTabId] = useState<string | null>(null)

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
          cwds: state.tabs.map(t => t.cwd ?? '').join(','),
          sidebarRoots: state.tabs.map(t => t.sidebarRoot).join(','),
          expandedPaths: JSON.stringify(state.sidebarExpandedPaths),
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
        if (tab?.cwd && !tab.ptyExited) {
          setCmdWClosingTabId(id)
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

      // PTY exit events
      window.api.onPtyExit((tabId) => {
        useAppStore.getState().setTabPtyExited(tabId)
      }),

      // Track background tab busy state from pty data flow
      (() => {
        const busyTimers = new Map<string, ReturnType<typeof setTimeout>>()
        return window.api.onPtyData((tabId) => {
          const state = useAppStore.getState()
          if (tabId === state.activeTabId) return
          // Data flowing → mark busy
          if (!state.tabs.find(t => t.id === tabId)?.isBusy) {
            state.setTabBusy(tabId, true)
          }
          // Reset idle timer — clear busy after 2s of silence
          const existing = busyTimers.get(tabId)
          if (existing) clearTimeout(existing)
          busyTimers.set(tabId, setTimeout(() => {
            useAppStore.getState().setTabBusy(tabId, false)
            busyTimers.delete(tabId)
          }, 2000))
        })
      })(),

      // Background tab activity (Claude finished)
      window.api.onPtyActivity((tabId) => {
        useAppStore.getState().setTabBusy(tabId, false)
        useAppStore.getState().setTabHasActivity(tabId, true)
      }),

      // Quit-time save: main process requests final snapshot before exit
      window.api.onSessionSaveRequest(() => {
        const snapshot = getSessionSnapshot()
        window.api.sessionSave(snapshot)
      })
    ]

    // Before-unload: kill all ptys
    const handleBeforeUnload = (): void => {
      const allTabs = useAppStore.getState().tabs
      for (const tab of allTabs) {
        if (tab.cwd) {
          window.api.ptyKill(tab.id)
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

  // Sync active tab to main process for notification detection
  useEffect(() => {
    if (activeTabId) {
      window.api.ptySetActiveTab(activeTabId)
    }
  }, [activeTabId])

  // CLI not found: full-screen blocker
  if (cliStatus?.error === 'not_found') {
    return (
      <div className="flex flex-col h-screen bg-background text-foreground font-sans">
        <CliNotFound />
        <Toaster richColors position="bottom-right" />
      </div>
    )
  }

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
        <div className="flex flex-col flex-1 overflow-hidden">
          {tabs.map((tab) => {
            if (tab.cwd) {
              return (
                <TerminalPanel
                  key={tab.id}
                  tabId={tab.id}
                  cwd={tab.cwd}
                  isVisible={tab.id === activeTabId}
                />
              )
            }
            // Tab without cwd: show welcome only if active
            if (tab.id === activeTabId) {
              return <WelcomeView key={tab.id} />
            }
            return null
          })}
        </div>
        {commandPanelOpen ? (
          <CommandPanel />
        ) : (
          <button
            className="shrink-0 w-10 flex items-start justify-center pt-3 bg-sidebar border-l border-sidebar-border text-muted-foreground hover:text-sidebar-foreground transition-colors"
            onClick={toggleCommandPanel}
            title="Open skills panel"
          >
            <PanelRightOpen className="size-4" />
          </button>
        )}
      </div>

      {cliStatus?.error === 'auth_expired' && <AuthExpired />}

      {/* Cmd+W close confirmation */}
      <Dialog open={!!cmdWClosingTabId} onOpenChange={(open) => { if (!open) setCmdWClosingTabId(null) }}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Close tab?</DialogTitle>
            <DialogDescription>
              This tab has a running terminal session. Closing will terminate the process.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCmdWClosingTabId(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (cmdWClosingTabId) forceCloseTab(cmdWClosingTabId)
                setCmdWClosingTabId(null)
              }}
            >
              Close Tab
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <NotificationSettings />
      <HelpPanel />
      <Toaster richColors position="bottom-right" />
    </div>
  )
}

export default App
