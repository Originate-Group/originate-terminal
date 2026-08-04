import { useState } from 'react'
import { BookOpen, Github, Globe, Star, ShieldCheck, ExternalLink, Terminal, Linkedin, Copy, Check } from 'lucide-react'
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
      { icon: Github, label: 'GitHub Repository', description: 'Source code & issues', url: 'https://github.com/Originate-Group/originate-terminal' },
      { icon: Globe, label: 'Originate', description: 'weareoriginate.com', url: 'https://weareoriginate.com' },
      { icon: Globe, label: 'Quick Links', description: 'links.weareoriginate.com', url: 'https://links.weareoriginate.com' },
    ]
  },
  {
    title: 'Feedback',
    icon: Star,
    items: [
      { icon: Star, label: 'Leave a Review', description: 'Star us on GitHub', url: 'https://github.com/Originate-Group/originate-terminal/stargazers' },
      { icon: Linkedin, label: 'Connect on LinkedIn', description: 'Aaron Kennedy', url: 'https://www.linkedin.com/in/aaron-kennedy-167ab825/' },
    ]
  },
  {
    title: 'Tools',
    icon: ShieldCheck,
    items: [
      { icon: ShieldCheck, label: 'Audit Tool', description: 'weareoriginate.com/audit', url: 'https://weareoriginate.com/audit' },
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

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)

  const handleCopy = () => {
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <button
      onClick={handleCopy}
      className="shrink-0 p-1 rounded text-muted-foreground hover:text-foreground transition-colors"
      title="Copy to clipboard"
    >
      {copied ? <Check className="size-3 text-accent" /> : <Copy className="size-3" />}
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
            Open your terminal and run the native installer (no Node.js required):
            <div className="flex items-center gap-1 mt-1 bg-muted/50 rounded">
              <code className="flex-1 font-mono text-xs text-accent px-2 py-1">
                curl -fsSL https://claude.ai/install.sh | bash
              </code>
              <CopyButton text="curl -fsSL https://claude.ai/install.sh | bash" />
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Or with Homebrew: <code className="font-mono">brew install --cask claude-code</code>
            </p>
          </li>
          <li>
            Launch Claude Code in any project:
            <div className="flex items-center gap-1 mt-1 bg-muted/50 rounded">
              <code className="flex-1 font-mono text-xs text-accent px-2 py-1">
                claude
              </code>
              <CopyButton text="claude" />
            </div>
          </li>
          <li>
            Follow the authentication prompt to connect your Anthropic account
          </li>
        </ol>
      </div>
    </div>
  )
}

const CLAUDE_MD_SNIPPET = `## In-App Browser
When ORIGINATE_TERMINAL=1 is set, show me URLs, localhost servers, HTML
reports, and PDFs by running \`open <url-or-path>\` in Bash (it routes to the
in-app browser beside the terminal). Use \`appopen <target>\` for other files.
Run the command instead of printing the path.`

function BrowserSection() {
  return (
    <div className="px-3 py-2">
      <div className="flex items-center gap-2 mb-3">
        <Globe className="size-4 text-muted-foreground" />
        <span className="text-xs font-medium text-sidebar-foreground uppercase tracking-wider">In-App Browser</span>
      </div>
      <div className="space-y-3 pl-6">
        <p className="text-sm text-sidebar-foreground">
          Every tab has a browser panel (globe icon, or Cmd+Shift+B) with its own tabs.
          Inside app shells, <code className="font-mono text-xs">open</code> calls for URLs and
          documents, <code className="font-mono text-xs">appopen</code>, and{' '}
          <code className="font-mono text-xs">$BROWSER</code> all route pages into the panel
          automatically, including when Claude Code or other AI CLIs run them. Clicking links in
          terminal output opens them there too (Cmd+click for your system browser).
        </p>
        <p className="text-sm text-sidebar-foreground font-medium">
          Optional: make Claude prefer it
        </p>
        <p className="text-xs text-muted-foreground">
          Add this to your <code className="font-mono">~/.claude/CLAUDE.md</code> so Claude opens
          documents for you instead of printing paths:
        </p>
        <div className="flex items-start gap-1 bg-muted/50 rounded">
          <pre className="flex-1 font-mono text-[11px] text-accent px-2 py-1.5 whitespace-pre-wrap">
            {CLAUDE_MD_SNIPPET}
          </pre>
          <CopyButton text={CLAUDE_MD_SNIPPET} />
        </div>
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

        {/* In-app browser integration */}
        <div className="mb-2">
          <BrowserSection />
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
