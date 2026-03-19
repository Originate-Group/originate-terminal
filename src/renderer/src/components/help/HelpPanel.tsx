import { X } from 'lucide-react'
import { useAppStore } from '@/stores/app-store'
import { cn } from '@/lib/utils'
import { WelcomeHeader } from './WelcomeHeader'
import { HelpPanelContent } from './HelpPanelContent'

export function HelpPanel() {
  const helpPanelOpen = useAppStore((s) => s.helpPanelOpen)
  const setHelpPanelOpen = useAppStore((s) => s.setHelpPanelOpen)

  return (
    <>
      {/* Backdrop */}
      <div
        className={cn(
          "fixed inset-0 z-40 bg-black/50 transition-opacity duration-200",
          helpPanelOpen ? "opacity-100" : "opacity-0 pointer-events-none"
        )}
        style={{ top: '2.5rem' }}
        onClick={() => setHelpPanelOpen(false)}
      />
      {/* Panel */}
      <div
        className={cn(
          "fixed top-10 right-0 bottom-0 w-[360px] z-50",
          "bg-sidebar border-l border-sidebar-border",
          "flex flex-col",
          "transition-transform duration-200 ease-out",
          helpPanelOpen ? "translate-x-0" : "translate-x-full"
        )}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-sidebar-border shrink-0">
          <span className="text-sm font-medium text-sidebar-foreground font-display">Help & Resources</span>
          <button
            onClick={() => setHelpPanelOpen(false)}
            className="text-muted-foreground hover:text-sidebar-foreground transition-colors"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-hidden flex flex-col">
          <WelcomeHeader />
          <HelpPanelContent />
        </div>
      </div>
    </>
  )
}
