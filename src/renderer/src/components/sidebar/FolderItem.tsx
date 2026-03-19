import { useState, useEffect, useCallback, useRef } from 'react'
import {
  Folder,
  FolderOpen,
  ChevronRight,
  ChevronDown,
  LayoutGrid
} from 'lucide-react'
import { FileItem, type TreeNode } from './FileItem'

export type { TreeNode }

// Module-level cache for loaded children so we don't re-fetch on tab switch.
// FolderItem is the only writer; Sidebar.tsx reads/invalidates it.
export const childrenCache = new Map<string, TreeNode[]>()

export function FolderItem({
  node,
  depth = 0,
  expandedPaths,
  onToggle,
  onSelect,
  showHidden,
  isNew,
  newPaths
}: {
  node: TreeNode
  depth?: number
  expandedPaths: string[]
  onToggle: (path: string) => void
  onSelect: (path: string) => void
  showHidden: boolean
  isNew?: boolean
  newPaths?: Set<string>
}) {
  const isExpanded = expandedPaths.includes(node.path)
  const [children, setChildren] = useState<TreeNode[]>(
    () => childrenCache.get(node.path) ?? []
  )
  const [loaded, setLoaded] = useState(() => childrenCache.has(node.path))
  const prevShowHidden = useRef(showHidden)

  // When showHidden changes, invalidate cache and reload for expanded folders
  useEffect(() => {
    if (prevShowHidden.current !== showHidden) {
      prevShowHidden.current = showHidden

      // Clear this node's cache
      childrenCache.delete(node.path)
      setLoaded(false)

      // If expanded, reload immediately
      if (isExpanded) {
        loadChildren()
      }
    }
  }, [showHidden]) // eslint-disable-line react-hooks/exhaustive-deps

  const loadChildren = useCallback(async () => {
    const entries = await window.api.listDirectory(node.path, showHidden)

    // Check hasPlanning only for directories
    const dirs = entries.filter((e) => e.isDirectory)
    const files = entries.filter((e) => !e.isDirectory)

    const dirsWithPlanning = await Promise.all(
      dirs.map(async (d) => ({
        ...d,
        hasPlanning: await window.api.hasPlanning(d.path)
      }))
    )

    // Merge: dirs first (already sorted by main process), then files
    const allChildren: TreeNode[] = [...dirsWithPlanning, ...files]
    childrenCache.set(node.path, allChildren)
    setChildren(allChildren)
    setLoaded(true)
  }, [node.path, showHidden])

  const toggle = useCallback(async () => {
    if (!loaded) {
      await loadChildren()
    }
    onToggle(node.path)
  }, [node.path, loaded, onToggle, loadChildren])

  const handleSelect = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation()
      onSelect(node.path)
    },
    [node.path, onSelect]
  )

  return (
    <div>
      <div
        className={`flex items-center gap-1.5 py-1 px-2 w-full text-left text-sm text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground rounded-md cursor-pointer transition-colors${isNew ? ' sidebar-item-new' : ''}`}
        style={{ paddingLeft: `${depth * 12 + 8}px` }}
      >
        <button
          className="shrink-0 p-0 bg-transparent border-none cursor-pointer"
          onClick={toggle}
        >
          {isExpanded ? (
            <ChevronDown className="size-3 text-muted-foreground" />
          ) : (
            <ChevronRight className="size-3 text-muted-foreground" />
          )}
        </button>
        <button
          className="flex items-center gap-1.5 flex-1 min-w-0 p-0 bg-transparent border-none cursor-pointer text-left"
          onClick={handleSelect}
        >
          {isExpanded ? (
            <FolderOpen className="size-3.5 shrink-0 text-accent" />
          ) : (
            <Folder className="size-3.5 shrink-0 text-muted-foreground" />
          )}
          <span className="truncate">{node.name}</span>
          {node.hasPlanning && (
            <LayoutGrid className="size-3 shrink-0 text-accent ml-auto" />
          )}
        </button>
      </div>
      {isExpanded && children.length > 0 && (
        <div>
          {children.map((child) =>
            child.isDirectory ? (
              <FolderItem
                key={child.path}
                node={child}
                depth={depth + 1}
                expandedPaths={expandedPaths}
                onToggle={onToggle}
                onSelect={onSelect}
                showHidden={showHidden}
                isNew={newPaths?.has(child.path)}
                newPaths={newPaths}
              />
            ) : (
              <FileItem
                key={child.path}
                node={child}
                depth={depth + 1}
                isNew={newPaths?.has(child.path)}
              />
            )
          )}
        </div>
      )}
    </div>
  )
}
