import { LayoutGrid } from 'lucide-react'
import { useAppStore } from '@/stores/app-store'

export function AllClientsOverview() {
  const clients = useAppStore((s) => s.clients)
  const activeTabId = useAppStore((s) => s.activeTabId)
  const setTabSidebarRoot = useAppStore((s) => s.setTabSidebarRoot)

  const handleClientClick = (clientPath: string): void => {
    if (activeTabId) {
      setTabSidebarRoot(activeTabId, clientPath)
    }
  }

  return (
    <div>
      <div className="flex items-center gap-1.5 px-1.5 pb-1.5">
        <LayoutGrid className="size-3 text-muted-foreground shrink-0" />
        <h3 className="text-xs font-semibold text-sidebar-foreground">
          All Clients
        </h3>
      </div>
      <div className="space-y-0.5">
        {clients.map((client) => {
          const activeDepts = client.departments.filter((d) => d.total > 0).length
          const totalDepts = client.departments.length
          const hasActivity = activeDepts > 0

          return (
            <button
              key={client.clientPath}
              className="flex flex-col w-full py-1 px-1.5 text-left rounded-sm hover:bg-sidebar-accent transition-colors group"
              onClick={() => handleClientClick(client.clientPath)}
            >
              <div className="flex items-center gap-1.5 w-full">
                <span
                  className={`text-[11px] font-medium truncate flex-1 ${
                    hasActivity
                      ? 'text-sidebar-foreground'
                      : 'text-muted-foreground'
                  }`}
                >
                  {client.clientName}
                </span>
                <span
                  className={`text-[10px] shrink-0 tabular-nums ${
                    hasActivity
                      ? 'text-accent'
                      : 'text-muted-foreground/60'
                  }`}
                >
                  {activeDepts}/{totalDepts}
                </span>
              </div>
              {client.rootPhase && (
                <span className="text-[10px] text-muted-foreground leading-snug truncate w-full">
                  {client.rootPhase}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
