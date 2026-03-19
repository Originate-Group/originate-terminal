import { File, FileCode, FileJson, FileText, FileImage } from 'lucide-react'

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

export function FileItem({
  node,
  depth,
  isNew
}: {
  node: TreeNode
  depth: number
  isNew?: boolean
}) {
  return (
    <div
      className={`flex items-center gap-1.5 py-1 px-2 text-sm text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground rounded-md cursor-default transition-colors${isNew ? ' sidebar-item-new' : ''}`}
      style={{ paddingLeft: `${depth * 12 + 8}px` }}
    >
      {/* Spacer matching the chevron width in FolderItem */}
      <span className="shrink-0 w-3" />
      {getFileIcon(node.name)}
      <span className="truncate">{node.name}</span>
    </div>
  )
}
