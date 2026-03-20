import { useCallback } from 'react'
import { File, FileCode, FileJson, FileText, FileImage, ExternalLink, Trash2 } from 'lucide-react'
import { ContextMenu } from 'radix-ui'
import { toast } from 'sonner'

export interface TreeNode {
  name: string
  path: string
  isDirectory: boolean
  hasPlanning?: boolean
}

const CODE_EXTS = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.py', '.rb', '.go', '.rs',
  '.html', '.css', '.scss', '.vue', '.svelte', '.sh', '.bash',
  '.c', '.cpp', '.h', '.java', '.kt', '.swift', '.php'
])

const IMAGE_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.ico', '.bmp'
])

function getFileIcon(name: string) {
  const ext = name.includes('.') ? '.' + name.split('.').pop()!.toLowerCase() : ''

  if (CODE_EXTS.has(ext))
    return <FileCode className="size-3.5 shrink-0 text-muted-foreground" />
  if (ext === '.json')
    return <FileJson className="size-3.5 shrink-0 text-muted-foreground" />
  if (ext === '.md' || ext === '.txt' || ext === '.log')
    return <FileText className="size-3.5 shrink-0 text-muted-foreground" />
  if (IMAGE_EXTS.has(ext))
    return <FileImage className="size-3.5 shrink-0 text-muted-foreground" />

  return <File className="size-3.5 shrink-0 text-muted-foreground" />
}

const MENU_ITEM =
  'flex items-center gap-2 px-2 py-1.5 text-xs text-[#e0e0e0] rounded-sm outline-none cursor-pointer data-[highlighted]:bg-[#2a2a2e] data-[highlighted]:text-[#c6eb52] transition-colors'
const MENU_ITEM_DANGER =
  'flex items-center gap-2 px-2 py-1.5 text-xs text-[#e0e0e0] rounded-sm outline-none cursor-pointer data-[highlighted]:bg-[#2a2a2e] data-[highlighted]:text-red-400 transition-colors'

export function FileItem({
  node,
  depth,
  isNew
}: {
  node: TreeNode
  depth: number
  isNew?: boolean
}) {
  const handleDelete = useCallback(async () => {
    const result = await window.api.trashItem(node.path)
    if (!result.success) {
      toast.error(`Failed to delete: ${result.error}`)
    }
  }, [node.path])

  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>
        <div
          className={`flex items-center gap-1.5 py-1 px-2 text-sm text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground rounded-md cursor-default transition-colors${isNew ? ' sidebar-item-new' : ''}`}
          style={{ paddingLeft: `${depth * 12 + 8}px` }}
        >
          <span className="shrink-0 w-3" />
          {getFileIcon(node.name)}
          <span className="truncate">{node.name}</span>
        </div>
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content className="min-w-[160px] bg-[#1a1a1e] border border-[#2a2a2e] rounded-md p-1 shadow-lg z-50">
          <ContextMenu.Item
            className={MENU_ITEM}
            onSelect={() => window.api.revealInFinder(node.path)}
          >
            <ExternalLink className="size-3.5" />
            {window.api.platform === 'darwin'
              ? 'Reveal in Finder'
              : window.api.platform === 'win32'
                ? 'Show in Explorer'
                : 'Show in File Manager'}
          </ContextMenu.Item>
          <ContextMenu.Separator className="h-px bg-[#2a2a2e] my-1" />
          <ContextMenu.Item className={MENU_ITEM_DANGER} onSelect={handleDelete}>
            <Trash2 className="size-3.5" />
            {window.api.platform === 'win32' ? 'Move to Recycle Bin' : 'Move to Trash'}
          </ContextMenu.Item>
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  )
}
