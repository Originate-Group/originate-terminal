import {
  Rocket,
  FileText,
  Share2,
  Search,
  Terminal,
  X
} from 'lucide-react'
import { useAppStore, DEFAULT_ROOT } from '@/stores/app-store'

interface CommandItem {
  label: string
  command: string
  icon: React.ReactNode
}

interface CommandSection {
  title: string
  commands: CommandItem[]
}

const sections: CommandSection[] = [
  {
    title: '/originate',
    commands: [
      { label: 'Onboard', command: '/originate:onboard', icon: <Rocket className="size-3.5" /> },
      { label: 'Research', command: '/originate:research', icon: <Search className="size-3.5" /> },
      { label: 'Progress', command: '/originate:progress', icon: <FileText className="size-3.5" /> }
    ]
  },
  {
    title: '/copy',
    commands: [
      { label: 'New Project', command: '/copy:new-project', icon: <FileText className="size-3.5" /> },
      { label: 'Research', command: '/copy:research', icon: <Search className="size-3.5" /> },
      { label: 'Strategy', command: '/copy:strategy', icon: <Rocket className="size-3.5" /> },
      { label: 'Write All', command: '/copy:write-all', icon: <Terminal className="size-3.5" /> },
      { label: 'Progress', command: '/copy:progress', icon: <FileText className="size-3.5" /> }
    ]
  },
  {
    title: '/social',
    commands: [
      { label: 'New Project', command: '/social:new-project', icon: <Share2 className="size-3.5" /> }
    ]
  },
  {
    title: '/seo',
    commands: [
      { label: 'New Project', command: '/seo:new-project', icon: <Search className="size-3.5" /> }
    ]
  },
  {
    title: '/gsd',
    commands: [
      { label: 'Progress', command: '/gsd:progress', icon: <FileText className="size-3.5" /> },
      { label: 'Plan Phase', command: '/gsd:plan-phase', icon: <Rocket className="size-3.5" /> },
      { label: 'Execute', command: '/gsd:execute-phase', icon: <Terminal className="size-3.5" /> },
      { label: 'Verify', command: '/gsd:verify-work', icon: <Search className="size-3.5" /> }
    ]
  }
]

async function handleCommand(command: string): Promise<void> {
  const state = useAppStore.getState()
  const activeTabId = state.activeTabId
  if (!activeTabId) return

  const tab = state.tabs.find((t) => t.id === activeTabId)

  // Tab already has a terminal — send directly
  if (tab?.cwd) {
    window.api.ptyWrite(activeTabId, `${command}\r`)
    return
  }

  // No terminal yet — spawn in sidebar root, queue command
  const cwd = tab?.sidebarRoot ?? DEFAULT_ROOT
  state.setTabPendingCommand(activeTabId, command)
  state.setTabCwd(activeTabId, cwd)
}

export function CommandPanel() {
  const toggleCommandPanel = useAppStore((s) => s.toggleCommandPanel)

  return (
    <div className="w-56 h-full shrink-0 bg-sidebar border-l border-sidebar-border flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2.5 border-b border-sidebar-border">
        <span className="text-xs font-medium text-sidebar-foreground">Skills</span>
        <button
          className="text-muted-foreground hover:text-sidebar-foreground transition-colors"
          onClick={toggleCommandPanel}
        >
          <X className="size-3.5" />
        </button>
      </div>

      {/* Command sections */}
      <div className="flex-1 overflow-y-auto py-1.5 px-1">
        {sections.map((section) => (
          <div key={section.title} className="mb-2">
            <div className="px-2 py-1 text-[10px] font-mono text-accent uppercase tracking-wider">
              {section.title}
            </div>
            {section.commands.map((cmd) => (
              <button
                key={cmd.command}
                className="flex items-center gap-2 text-xs text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground rounded-md px-2 py-1.5 w-full text-left cursor-pointer transition-colors"
                onClick={() => handleCommand(cmd.command)}
                title={cmd.command}
              >
                {cmd.icon}
                <span>{cmd.label}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
