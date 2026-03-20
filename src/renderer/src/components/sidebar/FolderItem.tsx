import { useState, useEffect, useCallback, useRef } from 'react'
import {
  Folder,
  FolderOpen,
  ChevronRight,
  ChevronDown,
  LayoutGrid,
  FolderPlus,
  FilePlus,
  ExternalLink,
  Trash2
} from 'lucide-react'
import { ContextMenu } from 'radix-ui'
import { toast } from 'sonner'
import { FileItem, type TreeNode } from './FileItem'
import { InlineRenameInput } from './InlineRenameInput'

export type { TreeNode }

export const childrenCache = new Map<string, TreeNode[]>()

const MENU_ITEM =
  'flex items-center gap-2 px-2 py-1.5 text-xs text-[#e0e0e0] rounded-sm outline-none cursor-pointer data-[highlighted]:bg-[#2a2a2e] data-[highlighted]:text-[#c6eb52] transition-colors'
const MENU_ITEM_DANGER =
  'flex items-center gap-2 px-2 py-1.5 text-xs text-[#e0e0e0] rounded-sm outline-none cursor-pointer data-[highlighted]:bg-[#2a2a2e] data-[highlighted]:text-red-400 transition-colors'

export function FolderItem({
  node,
  depth = 0,
  expandedPaths,
  onToggle,
  onSelect,
  showHidden,
  isNew,
  newPaths,
  cacheVersion
}: {
  node: TreeNode
  depth?: number
  expandedPaths: Set<string>
  onToggle: (path: string) => void
  onSelect: (path: string) => void
  showHidden: boolean
  isNew?: boolean
  newPaths?: Set<string>
  cacheVersion?: number
}) {
  const isExpanded = expandedPaths.has(node.path)
  const [creatingItem, setCreatingItem] = useState<'folder' | 'file' | null>(null)
  const [, rerender] = useState(0)
  const loadingRef = useRef(false)

  const children = childrenCache.get(node.path) ?? []

  const loadChildren = useCallback(async () => {
    if (loadingRef.current) return
    loadingRef.current = true
    try {
      const entries = await window.api.listDirectory(node.path, showHidden)
      const dirs = entries.filter((e) => e.isDirectory)
      const files = entries.filter((e) => !e.isDirectory)
      const planningResults = await window.api.hasPlanningBatch(dirs.map((d) => d.path))
      const dirsWithPlanning = dirs.map((d, i) => ({ ...d, hasPlanning: planningResults[i] }))
      const allChildren: TreeNode[] = [...dirsWithPlanning, ...files]
      childrenCache.set(node.path, allChildren)
      rerender((n) => n + 1)
    } finally {
      loadingRef.current = false
    }
  }, [node.path, showHidden])

  useEffect(() => {
    if (isExpanded && !childrenCache.has(node.path)) {
      loadChildren()
    }
  }, [isExpanded, cacheVersion, loadChildren, node.path])

  const prevShowHidden = useRef(showHidden)
  useEffect(() => {
    if (prevShowHidden.current !== showHidden) {
      prevShowHidden.current = showHidden
      childrenCache.delete(node.path)
      if (isExpanded) {
        loadChildren()
      }
    }
  }, [showHidden, isExpanded, loadChildren, node.path])

  const toggle = useCallback(async () => {
    if (!childrenCache.has(node.path)) {
      await loadChildren()
    }
    onToggle(node.path)
  }, [node.path, onToggle, loadChildren])

  const handleSelect = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation()
      onSelect(node.path)
    },
    [node.path, onSelect]
  )

  const expandAndCreate = useCallback(
    async (mode: 'folder' | 'file') => {
      if (!isExpanded) {
        if (!childrenCache.has(node.path)) {
          await loadChildren()
        }
        onToggle(node.path)
      }
      setCreatingItem(mode)
    },
    [isExpanded, loadChildren, onToggle, node.path]
  )

  const handleCreateComplete = useCallback(
    async (name: string) => {
      const mode = creatingItem
      setCreatingItem(null)
      const fullPath = node.path + '/' + name
      const result =
        mode === 'folder'
          ? await window.api.createFolder(fullPath)
          : await window.api.createFile(fullPath)
      if (!result.success) {
        toast.error(`Failed to create ${mode}: ${result.error}`)
      }
    },
    [node.path, creatingItem]
  )

  const handleCreateCancel = useCallback(() => {
    setCreatingItem(null)
  }, [])

  const handleDelete = useCallback(async () => {
    const result = await window.api.trashItem(node.path)
    if (!result.success) {
      toast.error(`Failed to delete: ${result.error}`)
    }
  }, [node.path])

  return (
    <div>
      <ContextMenu.Root>
        <ContextMenu.Trigger asChild>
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
        </ContextMenu.Trigger>
        <ContextMenu.Portal>
          <ContextMenu.Content className="min-w-[160px] bg-[#1a1a1e] border border-[#2a2a2e] rounded-md p-1 shadow-lg z-50">
            <ContextMenu.Item className={MENU_ITEM} onSelect={() => expandAndCreate('file')}>
              <FilePlus className="size-3.5" />
              New File
            </ContextMenu.Item>
            <ContextMenu.Item className={MENU_ITEM} onSelect={() => expandAndCreate('folder')}>
              <FolderPlus className="size-3.5" />
              New Folder
            </ContextMenu.Item>
            <ContextMenu.Separator className="h-px bg-[#2a2a2e] my-1" />
            <ContextMenu.Item
              className={MENU_ITEM}
              onSelect={() => window.api.revealInFinder(node.path)}
            >
              <ExternalLink className="size-3.5" />
              Reveal in Finder
            </ContextMenu.Item>
            <ContextMenu.Separator className="h-px bg-[#2a2a2e] my-1" />
            <ContextMenu.Item className={MENU_ITEM_DANGER} onSelect={handleDelete}>
              <Trash2 className="size-3.5" />
              Move to Trash
            </ContextMenu.Item>
          </ContextMenu.Content>
        </ContextMenu.Portal>
      </ContextMenu.Root>
      {isExpanded && (
        <div>
          {creatingItem && (
            <InlineRenameInput
              parentPath={node.path}
              depth={depth + 1}
              mode={creatingItem}
              onComplete={handleCreateComplete}
              onCancel={handleCreateCancel}
            />
          )}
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
                cacheVersion={cacheVersion}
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
