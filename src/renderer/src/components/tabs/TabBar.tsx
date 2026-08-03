import { useState, useEffect, useRef, useCallback, Fragment } from 'react'
import { X, Plus, Volume2, Check, Columns2, SquareArrowOutUpRight } from 'lucide-react'
import { useAppStore, tabHasTerminal, tabHasRunningPty, MAX_PANES } from '@/stores/app-store'
import { AGENT_BADGES, AgentBadge, tabAgents, groupProjects } from '@/lib/project-groups'
import { playNotificationSound, SOUND_OPTIONS } from '@/lib/notification-sound'
import type { SoundId } from '@/lib/notification-sound'
import { disposeTerminal } from '@/components/terminal/TerminalPanel'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'

export function confirmAndCloseTab(tabId: string): void {
  const tab = useAppStore.getState().tabs.find((t) => t.id === tabId)
  if (!tab) return
  // If the tab has no terminal, close immediately
  if (!tabHasTerminal(tab)) {
    useAppStore.getState().closeTab(tabId)
    return
  }
  // Otherwise the caller should show the confirmation dialog
  // This is handled via state in the TabBar component
}

function doCloseTab(tabId: string): void {
  const tab = useAppStore.getState().tabs.find((t) => t.id === tabId)
  if (tab) {
    for (const pane of tab.panes) {
      if (pane.cwd) window.api.ptyKill(pane.id)
      disposeTerminal(pane.id)
    }
  }
  useAppStore.getState().closeTab(tabId)
}

export function TabBar() {
  const tabs = useAppStore((s) => s.tabs)
  const activeTabId = useAppStore((s) => s.activeTabId)
  const addTab = useAppStore((s) => s.addTab)
  const setActiveTab = useAppStore((s) => s.setActiveTab)
  const notificationVolume = useAppStore((s) => s.notificationVolume)
  const notificationSound = useAppStore((s) => s.notificationSound)
  const setTabNotificationSound = useAppStore((s) => s.setTabNotificationSound)
  const [closingTabId, setClosingTabId] = useState<string | null>(null)
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; tabId: string } | null>(null)
  const contextMenuRef = useRef<HTMLDivElement>(null)

  // Close context menu on click outside or Escape
  useEffect(() => {
    if (!contextMenu) return
    const handleClick = (e: MouseEvent) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(e.target as Node)) {
        setContextMenu(null)
      }
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null)
    }
    document.addEventListener('mousedown', handleClick)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleClick)
      document.removeEventListener('keydown', handleKey)
    }
  }, [contextMenu])

  const handleContextMenu = useCallback((e: React.MouseEvent, tabId: string) => {
    e.preventDefault()
    setContextMenu({ x: e.clientX, y: e.clientY, tabId })
  }, [])

  // Track which tabs we've already played sound for
  const notifiedRef = useRef(new Set<string>())

  // Play sound when a new tab gets activity
  useEffect(() => {
    for (const tab of tabs) {
      if (tab.hasActivity && tab.id !== activeTabId && !notifiedRef.current.has(tab.id)) {
        notifiedRef.current.add(tab.id)
        const sound = tab.notificationSound ?? notificationSound
        playNotificationSound(notificationVolume, sound as SoundId)
      }
      if (!tab.hasActivity) {
        notifiedRef.current.delete(tab.id)
      }
    }
  }, [tabs, activeTabId, notificationVolume, notificationSound])

  const handleCloseTab = (id: string) => {
    const tab = tabs.find((t) => t.id === id)
    if (!tab) return
    // If the tab has an active terminal, ask for confirmation
    if (tabHasRunningPty(tab)) {
      setClosingTabId(id)
      return
    }
    doCloseTab(id)
  }

  const closingTab = closingTabId ? tabs.find((t) => t.id === closingTabId) : null

  // Browser-tab-group style strip: every project shows as a chip; the active
  // project's chip is followed by its expanded tab set.
  const projects = useAppStore((s) => s.projects)
  const switchToProject = useAppStore((s) => s.switchToProject)
  const activeProjectId = tabs.find((t) => t.id === activeTabId)?.projectId
  const groups = groupProjects(projects, tabs)

  return (
    <>
      <div
        className="flex items-center h-11 bg-muted/50 border-b border-border overflow-y-hidden tab-bar-scroll"
        style={{ WebkitAppRegion: 'no-drag', overflowX: 'overlay' } as React.CSSProperties}
      >
        {groups.map((group) => {
          const isActiveProject = group.id === activeProjectId
          return (
            <Fragment key={group.id}>
              {/* Project chip */}
              <button
                className={`flex items-center gap-1.5 shrink-0 mx-1 my-1.5 px-2.5 py-0.5 rounded-full text-xs self-center transition-colors ${
                  isActiveProject
                    ? 'bg-accent text-accent-foreground font-medium'
                    : 'bg-muted/60 text-muted-foreground hover:text-foreground hover:bg-muted'
                }`}
                onClick={() => switchToProject(group.id)}
                title={group.roots.join('\n')}
              >
                <span className="truncate max-w-28">{group.name}</span>
                {!isActiveProject && group.agents.map((agent) => <AgentBadge key={agent} agent={agent} />)}
                {!isActiveProject && group.hasActivity && (
                  <span className="size-2 rounded-full bg-accent animate-pulse" />
                )}
                {!isActiveProject && !group.hasActivity && group.isBusy && (
                  <span className="size-1.5 rounded-full bg-accent/70 animate-pulse" />
                )}
                {group.tabs.length > 0 && (
                  <span className="text-[10px] font-mono opacity-70">{group.tabs.length}</span>
                )}
              </button>
              {isActiveProject && group.tabs.map((tab) => {
          const isActive = tab.id === activeTabId
          return (
            <button
              key={tab.id}
              className={`group relative flex items-center gap-1.5 px-4 py-1.5 text-sm shrink-0 transition-colors ${
                isActive
                  ? 'bg-background text-foreground border-b-2 border-accent'
                  : tab.hasActivity
                    ? 'text-accent-foreground border-b-2 border-accent tab-activity-glow'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/50 border-b-2 border-muted-foreground/30'
              }`}
              onClick={() => setActiveTab(tab.id)}
              onContextMenu={(e) => handleContextMenu(e, tab.id)}
            >
              {/* Tab status dot */}
              {!isActive && tab.hasActivity && (
                <span className="size-2 rounded-full bg-accent-foreground animate-pulse" />
              )}
              {!isActive && !tab.hasActivity && tab.isBusy && (
                <span className="size-1.5 rounded-full bg-accent animate-pulse" />
              )}
              {!isActive && !tab.hasActivity && !tab.isBusy && (
                <span className="size-1.5 rounded-full bg-muted-foreground/40" />
              )}
              {tabAgents(tab).map((agent) => (
                <span key={agent} title={`${AGENT_BADGES[agent].label} running`} className="flex items-center">
                  <AgentBadge agent={agent} />
                </span>
              ))}
              <span className="truncate max-w-32">{tab.label}</span>
              <span
                className={`inline-flex items-center justify-center rounded-sm p-0.5 transition-opacity ${
                  isActive
                    ? 'opacity-60 hover:opacity-100 hover:bg-muted'
                    : 'opacity-0 group-hover:opacity-60 hover:!opacity-100 hover:bg-muted'
                }`}
                onClick={(e) => {
                  e.stopPropagation()
                  handleCloseTab(tab.id)
                }}
                role="button"
                tabIndex={-1}
              >
                <X className="size-3" />
              </span>
            </button>
          )
        })}
            </Fragment>
          )
        })}

        {/* Add tab button */}
        <button
          className="flex items-center justify-center shrink-0 w-8 h-9 text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
          onClick={() => addTab()}
          title={`New Tab (${window.api.platform === 'darwin' ? 'Cmd' : 'Ctrl'}+T)`}
        >
          <Plus className="size-4" />
        </button>
      </div>

      {/* Tab context menu */}
      {contextMenu && (() => {
        const menuTab = tabs.find(t => t.id === contextMenu.tabId)
        const currentSound = menuTab?.notificationSound ?? notificationSound
        const activeTab = tabs.find(t => t.id === activeTabId)
        const menuTabPaneCount = menuTab ? menuTab.panes.filter(p => p.cwd).length : 0
        const activePaneCount = activeTab ? activeTab.panes.filter(p => p.cwd).length : 0
        const canMerge =
          !!menuTab &&
          !!activeTab &&
          menuTab.id !== activeTab.id &&
          menuTabPaneCount > 0 &&
          menuTabPaneCount + activePaneCount <= MAX_PANES
        const canPopOut = menuTabPaneCount > 1
        return (
          <div
            ref={contextMenuRef}
            className="fixed z-50 min-w-48 rounded-md border border-border bg-popover p-1 shadow-md animate-in fade-in-0 zoom-in-95"
            style={{ left: contextMenu.x, top: contextMenu.y }}
          >
            {canMerge && (
              <button
                className="flex items-center gap-2 w-full rounded-sm px-2 py-1.5 text-sm hover:bg-muted/50 transition-colors"
                onClick={() => {
                  useAppStore.getState().mergeTabIntoTab(contextMenu.tabId, activeTabId!)
                  setContextMenu(null)
                }}
              >
                <Columns2 className="size-3 text-muted-foreground" />
                <span className="text-foreground">Split with current tab</span>
              </button>
            )}
            {canPopOut && (
              <button
                className="flex items-center gap-2 w-full rounded-sm px-2 py-1.5 text-sm hover:bg-muted/50 transition-colors"
                onClick={() => {
                  const t = tabs.find(tb => tb.id === contextMenu.tabId)
                  if (t) useAppStore.getState().popPaneToTab(t.id, t.activePaneId)
                  setContextMenu(null)
                }}
              >
                <SquareArrowOutUpRight className="size-3 text-muted-foreground" />
                <span className="text-foreground">Pop focused pane to new tab</span>
              </button>
            )}
            {(canMerge || canPopOut) && <div className="h-px bg-border my-1" />}
            <div className="px-2 py-1.5 text-xs font-medium text-muted-foreground flex items-center gap-1.5">
              <Volume2 className="size-3" />
              Notification Sound — {menuTab?.label ?? 'Tab'}
            </div>
            <div className="h-px bg-border my-1" />
            {SOUND_OPTIONS.map((sound) => (
              <button
                key={sound.id}
                className="flex items-center gap-2 w-full rounded-sm px-2 py-1.5 text-sm hover:bg-muted/50 transition-colors"
                onClick={() => {
                  setTabNotificationSound(contextMenu.tabId, sound.id)
                  playNotificationSound(notificationVolume, sound.id)
                  setContextMenu(null)
                }}
              >
                {currentSound === sound.id ? (
                  <Check className="size-3 text-accent" />
                ) : (
                  <span className="size-3" />
                )}
                <span className="text-foreground">{sound.label}</span>
                <span className="text-muted-foreground text-xs ml-auto">{sound.description}</span>
              </button>
            ))}
          </div>
        )
      })()}

      {/* Close tab confirmation dialog */}
      <Dialog open={!!closingTabId} onOpenChange={(open) => { if (!open) setClosingTabId(null) }}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Close tab?</DialogTitle>
            <DialogDescription>
              {closingTab
                ? `"${closingTab.label}" has a running terminal session. Closing will terminate the process.`
                : 'This tab has a running terminal session.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setClosingTabId(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (closingTabId) doCloseTab(closingTabId)
                setClosingTabId(null)
              }}
            >
              Close Tab
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
