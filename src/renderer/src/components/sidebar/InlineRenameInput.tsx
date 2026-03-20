import { useState, useRef, useEffect } from 'react'
import { FolderPlus, FilePlus } from 'lucide-react'

export function InlineRenameInput({
  depth,
  onComplete,
  onCancel,
  mode = 'folder'
}: {
  parentPath: string
  depth: number
  onComplete: (name: string) => void
  onCancel: () => void
  mode?: 'folder' | 'file'
}) {
  const [value, setValue] = useState(mode === 'folder' ? 'New Folder' : 'untitled')
  const inputRef = useRef<HTMLInputElement>(null)
  const submitted = useRef(false)

  useEffect(() => {
    const el = inputRef.current
    if (el) {
      el.focus()
      el.select()
    }
  }, [])

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      const trimmed = value.trim()
      if (trimmed) {
        submitted.current = true
        onComplete(trimmed)
      }
    } else if (e.key === 'Escape') {
      submitted.current = true
      onCancel()
    }
  }

  const handleBlur = () => {
    setTimeout(() => {
      if (!submitted.current) {
        const trimmed = value.trim()
        if (trimmed) {
          submitted.current = true
          onComplete(trimmed)
        } else {
          onCancel()
        }
      }
    }, 100)
  }

  const Icon = mode === 'folder' ? FolderPlus : FilePlus

  return (
    <div
      className="flex items-center gap-1.5 py-0.5 px-2"
      style={{ paddingLeft: `${depth * 12 + 8}px` }}
    >
      <span className="shrink-0 w-3" />
      <Icon className="size-3.5 shrink-0 text-accent" />
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
        className="flex-1 min-w-0 text-sm bg-[#1a1a1e] border border-accent rounded px-1.5 py-0.5 text-sidebar-foreground outline-none focus:ring-1 focus:ring-accent"
      />
    </div>
  )
}
