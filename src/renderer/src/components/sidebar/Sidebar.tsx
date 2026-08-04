import { useState, useEffect, useCallback, useMemo } from 'react'
import {
  Folder,
  FolderGit2,
  FolderPlus,
  PanelLeftClose,
  FolderInput,
  Plus,
  X,
  Eye,
  EyeOff,
  RefreshCw
} from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore, getActivePane, labelForRoot } from '@/stores/app-store'
import { FolderItem, childrenCache, type TreeNode } from './FolderItem'
import { InlineRenameInput } from './InlineRenameInput'
import { ProjectsSection } from './ProjectsSection'

const EMPTY_PATHS: string[] = []

// One directory of the active project: its own label row and folder tree
function RootSection({
  root,
  canRemove,
  onRemove,
  expandedPaths,
  onToggle,
  onSelect,
  showHidden,
  cacheVersion,
  creatingFolder,
  setCreatingFolder
}: {
  root: string
  canRemove: boolean
  onRemove: (root: string) => void
  expandedPaths: Set<string>
  onToggle: (path: string) => void
  onSelect: (path: string) => void
  showHidden: boolean
  cacheVersion: number
  creatingFolder: boolean
  setCreatingFolder: (creating: boolean) => void
}) {
  const [entries, setEntries] = useState<TreeNode[]>([])

  const load = useCallback(
    async (useCache = true) => {
      if (useCache && childrenCache.has(root)) {
        setEntries(childrenCache.get(root)!)
        return
      }
      const listed = await window.api.listDirectory(root, showHidden)
      const dirs = listed.filter((e) => e.isDirectory)
      const planningResults = await window.api.hasPlanningBatch(dirs.map((d) => d.path))
      const withPlanning = dirs.map((d, i) => ({ ...d, hasPlanning: planningResults[i] }))
      childrenCache.set(root, withPlanning)
      setEntries(withPlanning)
    },
    [root, showHidden]
  )

  useEffect(() => {
    load()
  }, [load, cacheVersion])

  const handleCreateComplete = useCallback(
    async (name: string) => {
      setCreatingFolder(false)
      const result = await window.api.createFolder(root + '/' + name)
      if (!result.success) {
        toast.error(`Failed to create folder: ${result.error}`)
      } else {
        childrenCache.delete(root)
        load(false)
      }
    },
    [root, load, setCreatingFolder]
  )

  return (
    <div className="mb-1">
      <div className="group flex items-center gap-1.5 px-2 py-1">
        <Folder className="size-3 text-muted-foreground shrink-0" />
        <span className="text-[11px] font-medium text-muted-foreground truncate flex-1" title={root}>
          {labelForRoot(root)}
        </span>
        <button
          className="shrink-0 opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-sidebar-foreground transition-all"
          onClick={() => setCreatingFolder(true)}
          title="New folder here"
        >
          <Plus className="size-3" />
        </button>
        {canRemove && (
          <button
            className="shrink-0 opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-all"
            onClick={() => onRemove(root)}
            title="Remove directory from project"
          >
            <X className="size-3" />
          </button>
        )}
      </div>
      {creatingFolder && (
        <InlineRenameInput
          parentPath={root}
          depth={0}
          onComplete={handleCreateComplete}
          onCancel={() => setCreatingFolder(false)}
        />
      )}
      {entries.map((entry) => (
        <FolderItem
          key={entry.path}
          node={entry}
          depth={0}
          expandedPaths={expandedPaths}
          onToggle={onToggle}
          onSelect={onSelect}
          showHidden={showHidden}
          isNew={false}
          newPaths={EMPTY_NEW_PATHS}
          cacheVersion={cacheVersion}
        />
      ))}
    </div>
  )
}

const EMPTY_NEW_PATHS: Set<string> = new Set()

export function Sidebar() {
  const toggleSidebar = useAppStore((s) => s.toggleSidebar)
  const activeTabId = useAppStore((s) => s.activeTabId)
  const activeTab = useAppStore((s) => s.tabs.find((t) => t.id === s.activeTabId))
  const projects = useAppStore((s) => s.projects)
  const addProjectDirectory = useAppStore((s) => s.addProjectDirectory)
  const removeProjectDirectory = useAppStore((s) => s.removeProjectDirectory)
  const toggleSidebarPath = useAppStore((s) => s.toggleSidebarPath)
  const sidebarExpandedPaths = useAppStore((s) => s.sidebarExpandedPaths)
  const expandedPathsArr = (activeTabId && sidebarExpandedPaths[activeTabId]) || EMPTY_PATHS
  const expandedPaths = useMemo(() => new Set(expandedPathsArr), [expandedPathsArr])

  const showHiddenFiles = useAppStore((s) => s.showHiddenFiles)
  const toggleHiddenFiles = useAppStore((s) => s.toggleHiddenFiles)

  const defaultRoot = useAppStore((s) => s.defaultRoot)
  const activeProject = projects.find((p) => p.id === activeTab?.projectId)
  const roots = activeProject?.roots ?? [activeTab?.sidebarRoot ?? defaultRoot]
  const [cacheVersion, setCacheVersion] = useState(0)
  // Root path currently showing the inline new-folder input (header button targets the first root)
  const [creatingFolderIn, setCreatingFolderIn] = useState<string | null>(null)

  // Clear cache and reload when showHiddenFiles changes
  useEffect(() => {
    childrenCache.clear()
    setCacheVersion((n) => n + 1)
  }, [showHiddenFiles])

  // Manual refresh — clears all caches and reloads every root
  const handleRefresh = useCallback(() => {
    childrenCache.clear()
    setCacheVersion((n) => n + 1)
  }, [])

  const handleAddDirectory = useCallback(async () => {
    if (!activeProject) return
    const folder = await window.api.openFolderDialog(roots[0])
    if (folder) addProjectDirectory(activeProject.id, folder)
  }, [activeProject, roots, addProjectDirectory])

  const handleRemoveDirectory = useCallback(
    (root: string) => {
      if (activeProject) removeProjectDirectory(activeProject.id, root)
    },
    [activeProject, removeProjectDirectory]
  )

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
      if (tab && !getActivePane(tab).cwd) {
        useAppStore.getState().setTabCwd(activeTabId, path)
      }
    },
    [activeTabId]
  )

  return (
    <div className="w-60 h-full shrink-0 bg-sidebar border-r border-sidebar-border flex flex-col overflow-hidden">
      {/* Defined projects, each with its own tab set */}
      <ProjectsSection />

      {/* Active project header with controls */}
      <div className="px-3 py-2.5 border-b border-sidebar-border">
        <div className="flex items-center gap-2">
          <FolderGit2 className="size-3.5 text-accent shrink-0" />
          <span className="text-xs font-medium text-sidebar-foreground truncate flex-1">
            {activeProject?.name ?? labelForRoot(roots[0])}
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
            onClick={handleRefresh}
            title="Refresh folders"
          >
            <RefreshCw className="size-3.5" />
          </button>
          <button
            className="shrink-0 text-muted-foreground hover:text-sidebar-foreground transition-colors"
            onClick={() => setCreatingFolderIn(roots[0])}
            title="New folder"
          >
            <FolderPlus className="size-3.5" />
          </button>
          <button
            className="shrink-0 text-muted-foreground hover:text-sidebar-foreground transition-colors"
            onClick={handleAddDirectory}
            title="Add directory to project"
          >
            <FolderInput className="size-3.5" />
          </button>
        </div>
      </div>

      {/* Folder trees, one per project directory */}
      <div className="flex-1 overflow-y-auto py-1.5 px-1 min-h-0">
        {roots.map((root) => (
          <RootSection
            key={root}
            root={root}
            canRemove={roots.length > 1}
            onRemove={handleRemoveDirectory}
            expandedPaths={expandedPaths}
            onToggle={handleToggle}
            onSelect={handleSelect}
            showHidden={showHiddenFiles}
            cacheVersion={cacheVersion}
            creatingFolder={creatingFolderIn === root}
            setCreatingFolder={(creating) => setCreatingFolderIn(creating ? root : null)}
          />
        ))}
      </div>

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
