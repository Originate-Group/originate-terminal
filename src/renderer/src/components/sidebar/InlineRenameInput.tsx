import { useState, useRef, useEffect } from 'react'
import { FolderPlus } from 'lucide-react'

export function InlineRenameInput({
  depth,
  onComplete,
  onCancel
}: {
  parentPath: string
  depth: number
  onComplete: (name: string) => void
  onCancel: () => void
}) {
  const [value, setValue] = useState('New Folder')
  const inputRef = useRef<HTMLInputElement>(null)
  const submitted = useRef(false)

  useEffect(() => {
    // Auto-focus and select all text on mount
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
    // Small delay to avoid race with Enter keydown
    setTimeout(() => {
      if (!submitted.current) {
        onCancel()
      }
    }, 100)
  }

  return (
    <div
      className="flex items-center gap-1.5 py-0.5 px-2"
      style={{ paddingLeft: `${depth * 12 + 8}px` }}
    >
      {/* Spacer matching chevron width */}
      <span className="shrink-0 w-3" />
      <FolderPlus className="size-3.5 shrink-0 text-accent" />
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
