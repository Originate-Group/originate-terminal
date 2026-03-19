import { useState, useEffect, useCallback, useRef } from 'react'
import {
  Folder,
  PanelLeftClose,
  FolderSync,
  FolderPlus,
  Eye,
  EyeOff
} from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore, DEFAULT_ROOT } from '@/stores/app-store'
import { ClientDashboard } from './ClientDashboard'
import { FolderItem, childrenCache, type TreeNode } from './FolderItem'
import { InlineRenameInput } from './InlineRenameInput'

const EMPTY_PATHS: string[] = []

function rootLabel(path: string): string {
  return path.split('/').filter(Boolean).pop() ?? path
}

export function Sidebar() {
  const toggleSidebar = useAppStore((s) => s.toggleSidebar)
  const activeTabId = useAppStore((s) => s.activeTabId)
  const activeTab = useAppStore((s) => s.tabs.find((t) => t.id === s.activeTabId))
  const toggleSidebarPath = useAppStore((s) => s.toggleSidebarPath)
  const setTabSidebarRoot = useAppStore((s) => s.setTabSidebarRoot)
  const sidebarExpandedPaths = useAppStore((s) => s.sidebarExpandedPaths)
  const expandedPaths = (activeTabId && sidebarExpandedPaths[activeTabId]) || EMPTY_PATHS

  const clients = useAppStore((s) => s.clients)
  const setClients = useAppStore((s) => s.setClients)

  const showHiddenFiles = useAppStore((s) => s.showHiddenFiles)
  const toggleHiddenFiles = useAppStore((s) => s.toggleHiddenFiles)

  const rootPath = activeTab?.sidebarRoot ?? DEFAULT_ROOT
  const [rootEntries, setRootEntries] = useState<TreeNode[]>([])
  const [newPaths, setNewPaths] = useState<Set<string>>(new Set())
  const newPathTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())
  const [creatingFolderAtRoot, setCreatingFolderAtRoot] = useState(false)

  // Load root entries (folders only at root level)
  const loadRoot = useCallback(
    async (useCache = true) => {
      if (useCache && childrenCache.has(rootPath)) {
        setRootEntries(childrenCache.get(rootPath)!)
        return
      }
      const entries = await window.api.listDirectory(rootPath, showHiddenFiles)
      const dirs = entries.filter((e) => e.isDirectory)
      const withPlanning = await Promise.all(
        dirs.map(async (d) => ({
          ...d,
          hasPlanning: await window.api.hasPlanning(d.path)
        }))
      )
      childrenCache.set(rootPath, withPlanning)
      setRootEntries(withPlanning)
    },
    [rootPath, showHiddenFiles]
  )

  // Dashboard watch/unwatch lifecycle
  useEffect(() => {
    let cancelled = false

    async function startWatching() {
      try {
        const result = await window.api.dashboardWatch(rootPath)
        if (!cancelled) {
          setClients(result)
        }
      } catch (err) {
        console.error('Dashboard watch failed:', err)
      }
    }

    startWatching()

    // Listen for real-time updates
    const cleanup = window.api.onDashboardUpdate((updatedClients) => {
      if (!cancelled) {
        setClients(updatedClients)
      }
    })

    return () => {
      cancelled = true
      cleanup()
      window.api.dashboardUnwatch()
    }
  }, [rootPath, setClients])

  // Load root entries on mount and when rootPath changes
  useEffect(() => {
    loadRoot()
  }, [loadRoot])

  // Clear cache and reload when showHiddenFiles changes
  useEffect(() => {
    // Clear entire cache since hidden status affects all directories
    childrenCache.clear()
    loadRoot(false)
  }, [showHiddenFiles]) // eslint-disable-line react-hooks/exhaustive-deps

  // Sidebar filesystem watcher lifecycle
  useEffect(() => {
    window.api.sidebarWatch(rootPath).catch((err) => {
      console.error('Sidebar watch failed:', err)
    })

    return () => {
      window.api.sidebarUnwatch()
    }
  }, [rootPath])

  // Listen for filesystem events and invalidate caches
  useEffect(() => {
    const cleanup = window.api.onSidebarFsEvent((parentPaths: string[]) => {
      const currentExpanded =
        useAppStore.getState().sidebarExpandedPaths[
          useAppStore.getState().activeTabId ?? ''
        ] ?? []

      for (const parentPath of parentPaths) {
        // Invalidate cache for changed directories
        childrenCache.delete(parentPath)

        // If this is the root path, force reload root
        if (parentPath === rootPath) {
          loadRoot(false)
        }

        // If the parent is expanded, re-fetch its children
        if (currentExpanded.includes(parentPath)) {
          // Re-fetch will happen automatically because the cached
          // entry was deleted; we trigger a state update to force re-render
          refetchExpandedDir(parentPath)
        }
      }

      // Track newly appeared items for highlight flash
      markNewPaths(parentPaths)
    })

    return cleanup
  }, [rootPath, loadRoot]) // eslint-disable-line react-hooks/exhaustive-deps

  // Re-fetch an expanded directory after cache invalidation
  const refetchExpandedDir = useCallback(
    async (dirPath: string) => {
      const entries = await window.api.listDirectory(dirPath, showHiddenFiles)
      const dirs = entries.filter((e) => e.isDirectory)
      const files = entries.filter((e) => !e.isDirectory)

      const dirsWithPlanning = await Promise.all(
        dirs.map(async (d) => ({
          ...d,
          hasPlanning: await window.api.hasPlanning(d.path)
        }))
      )

      const allChildren: TreeNode[] = [...dirsWithPlanning, ...files]

      // Detect new items by comparing with previous cache
      const prevChildren = childrenCache.get(dirPath) ?? []
      const prevPaths = new Set(prevChildren.map((c) => c.path))
      const appeared = allChildren.filter((c) => !prevPaths.has(c.path))

      childrenCache.set(dirPath, allChildren)

      // Mark newly appeared items for highlight
      if (appeared.length > 0) {
        setNewPaths((prev) => {
          const next = new Set(prev)
          for (const item of appeared) {
            next.add(item.path)
            // Clear highlight after 1 second
            const existing = newPathTimers.current.get(item.path)
            if (existing) clearTimeout(existing)
            newPathTimers.current.set(
              item.path,
              setTimeout(() => {
                setNewPaths((p) => {
                  const updated = new Set(p)
                  updated.delete(item.path)
                  return updated
                })
                newPathTimers.current.delete(item.path)
              }, 1000)
            )
          }
          return next
        })
      }

      // Force re-render by bumping state.
      // We use a counter trick -- setRootEntries triggers for root,
      // but for nested dirs we need the FolderItem to re-read cache.
      // Since cache was updated, we trigger a forceUpdate via a state change.
      setForceUpdate((n) => n + 1)
    },
    [showHiddenFiles]
  )

  const markNewPaths = useCallback((_parentPaths: string[]) => {
    // New items are detected in refetchExpandedDir via cache comparison
    // This function is a placeholder for the root-level case
  }, [])

  // Force re-render counter for cache invalidation
  const [, setForceUpdate] = useState(0)

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      for (const timer of newPathTimers.current.values()) {
        clearTimeout(timer)
      }
    }
  }, [])

  const handleChangeRoot = useCallback(async () => {
    if (!activeTabId) return
    const folder = await window.api.openFolderDialog(rootPath)
    if (folder) {
      setTabSidebarRoot(activeTabId, folder)
    }
  }, [activeTabId, rootPath, setTabSidebarRoot])

  const handleToggle = useCallback(
    (path: string) => {
      if (activeTabId) {
        toggleSidebarPath(activeTabId, path)
      }
    },
    [activeTabId, toggleSidebarPath]
  )

  const handleSelect = useCallback(
    (path: string) => {
      if (!activeTabId) return
      const { tabs } = useAppStore.getState()
      const tab = tabs.find((t) => t.id === activeTabId)
      if (tab && !tab.cwd) {
        useAppStore.getState().setTabCwd(activeTabId, path)
      }
    },
    [activeTabId]
  )

  const handleRootCreateComplete = useCallback(
    async (name: string) => {
      setCreatingFolderAtRoot(false)
      const result = await window.api.createFolder(rootPath + '/' + name)
      if (!result.success) {
        toast.error(`Failed to create folder: ${result.error}`)
      }
    },
    [rootPath]
  )

  const handleRootCreateCancel = useCallback(() => {
    setCreatingFolderAtRoot(false)
  }, [])

  return (
    <div className="w-60 h-full shrink-0 bg-sidebar border-r border-sidebar-border flex flex-col overflow-hidden">
      {/* Root label with controls */}
      <div className="px-3 py-2.5 border-b border-sidebar-border">
        <div className="flex items-center gap-2">
          <Folder className="size-3.5 text-accent shrink-0" />
          <span className="text-xs font-medium text-sidebar-foreground truncate flex-1">
            {rootLabel(rootPath)}
          </span>
          <button
            className="shrink-0 text-muted-foreground hover:text-sidebar-foreground transition-colors"
            onClick={toggleHiddenFiles}
            title={showHiddenFiles ? 'Hide hidden files' : 'Show hidden files'}
          >
            {showHiddenFiles ? (
              <EyeOff className="size-3.5" />
            ) : (
              <Eye className="size-3.5" />
            )}
          </button>
          <button
            className="shrink-0 text-muted-foreground hover:text-sidebar-foreground transition-colors"
            onClick={() => setCreatingFolderAtRoot(true)}
            title="New folder"
          >
            <FolderPlus className="size-3.5" />
          </button>
          <button
            className="shrink-0 text-muted-foreground hover:text-sidebar-foreground transition-colors"
            onClick={handleChangeRoot}
            title="Change root folder"
          >
            <FolderSync className="size-3.5" />
          </button>
        </div>
      </div>

      {/* Folder tree */}
      <div className="flex-1 overflow-y-auto py-1.5 px-1 min-h-0">
        {creatingFolderAtRoot && (
          <InlineRenameInput
            parentPath={rootPath}
            depth={0}
            onComplete={handleRootCreateComplete}
            onCancel={handleRootCreateCancel}
          />
        )}
        {rootEntries.map((entry) => (
          <FolderItem
            key={entry.path}
            node={entry}
            depth={0}
            expandedPaths={expandedPaths}
            onToggle={handleToggle}
            onSelect={handleSelect}
            showHidden={showHiddenFiles}
            isNew={newPaths.has(entry.path)}
            newPaths={newPaths}
          />
        ))}
      </div>

      {/* Dashboard section */}
      {clients.length === 1 && (
        <div
          className="border-t border-sidebar-border overflow-y-auto"
          style={{ maxHeight: '40%' }}
        >
          <div className="py-2 px-2">
            <ClientDashboard
              clientName={clients[0].clientName}
              departments={clients[0].departments}
              rootPhase={clients[0].rootPhase}
            />
          </div>
        </div>
      )}

      {/* Collapse toggle */}
      <div className="px-2 py-2 border-t border-sidebar-border">
        <button
          className="flex items-center gap-2 text-xs text-muted-foreground hover:text-sidebar-foreground rounded-md px-2 py-1 w-full transition-colors"
          onClick={toggleSidebar}
          title="Collapse sidebar"
        >
          <PanelLeftClose className="size-4" />
          <span>Collapse</span>
        </button>
      </div>
    </div>
  )
}
