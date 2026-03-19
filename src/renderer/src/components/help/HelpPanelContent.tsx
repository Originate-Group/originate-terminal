import { BookOpen, Github, Globe, Star, ShieldCheck, ExternalLink, Terminal } from 'lucide-react'
import { ScrollArea } from '@/components/ui/scroll-area'

interface LinkItem {
  icon: React.ComponentType<{ className?: string }>
  label: string
  description?: string
  url: string
}

const SECTIONS: { title: string; icon: React.ComponentType<{ className?: string }>; items: LinkItem[] }[] = [
  {
    title: 'Resources',
    icon: BookOpen,
    items: [
      { icon: Github, label: 'GitHub Repository', description: 'Source code & issues', url: 'https://github.com/weareoriginate/originate-terminal' },
      { icon: Globe, label: 'Originate', description: 'weareoriginate.com', url: 'https://weareoriginate.com' },
      { icon: Globe, label: 'Quick Links', description: 'links.weareoriginate.com', url: 'https://links.weareoriginate.com' },
    ]
  },
  {
    title: 'Feedback',
    icon: Star,
    items: [
      { icon: Star, label: 'Leave a Review', description: 'Share your experience', url: 'https://links.weareoriginate.com' },
    ]
  },
  {
    title: 'Tools',
    icon: ShieldCheck,
    items: [
      { icon: ShieldCheck, label: 'Audit Tool', description: 'Security & compliance checks', url: 'https://links.weareoriginate.com' },
    ]
  }
]

function HelpLink({ icon: Icon, label, description, url }: LinkItem) {
  return (
    <button
      onClick={() => window.api.openExternal(url)}
      className="flex items-center gap-3 px-3 py-2 w-full text-left rounded-md text-sm text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-colors group"
    >
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <div className="flex-1 min-w-0">
        <div className="text-sm">{label}</div>
        {description && <div className="text-xs text-muted-foreground">{description}</div>}
      </div>
      <ExternalLink className="size-3 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
    </button>
  )
}

function SetupSection() {
  return (
    <div className="px-3 py-2">
      <div className="flex items-center gap-2 mb-3">
        <Terminal className="size-4 text-muted-foreground" />
        <span className="text-xs font-medium text-sidebar-foreground uppercase tracking-wider">Setup</span>
      </div>
      <div className="space-y-3 pl-6">
        <p className="text-sm text-sidebar-foreground font-medium">How to Install Claude Code</p>
        <ol className="space-y-2 text-sm text-sidebar-foreground list-decimal list-outside pl-4">
          <li>
            Install Node.js (v18+) from{' '}
            <button
              onClick={() => window.api.openExternal('https://nodejs.org')}
              className="text-accent hover:text-accent/80 transition-colors"
            >
              nodejs.org
            </button>
          </li>
          <li>
            Open your terminal and run:
            <code className="block mt-1 font-mono text-xs text-accent bg-muted/50 px-2 py-1 rounded">
              npm install -g @anthropic-ai/claude-code
            </code>
          </li>
          <li>
            Launch Claude Code in any project:
            <code className="block mt-1 font-mono text-xs text-accent bg-muted/50 px-2 py-1 rounded">
              claude
            </code>
          </li>
          <li>
            Follow the authentication prompt to connect your Anthropic account
          </li>
        </ol>
      </div>
    </div>
  )
}

export function HelpPanelContent() {
  return (
    <ScrollArea className="flex-1">
      <div className="py-2">
        {/* Setup section (inline install guide) */}
        <div className="mb-2">
          <SetupSection />
        </div>

        {/* Link sections */}
        {SECTIONS.map((section) => (
          <div key={section.title} className="mb-2 px-3 py-2">
            <div className="flex items-center gap-2 mb-1">
              <section.icon className="size-4 text-muted-foreground" />
              <span className="text-xs font-medium text-sidebar-foreground uppercase tracking-wider">
                {section.title}
              </span>
            </div>
            <div className="space-y-0.5">
              {section.items.map((item) => (
                <HelpLink key={item.label} {...item} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </ScrollArea>
  )
}
