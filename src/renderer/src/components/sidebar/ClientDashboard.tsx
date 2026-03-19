import { ArrowLeft } from 'lucide-react'
import { useAppStore, DEFAULT_ROOT } from '@/stores/app-store'
import { DepartmentRow } from './DepartmentRow'

export function ClientDashboard({
  clientName,
  departments,
  rootPhase
}: {
  clientName: string
  departments: DepartmentStatus[]
  rootPhase?: string
}) {
  const activeTabId = useAppStore((s) => s.activeTabId)
  const setTabSidebarRoot = useAppStore((s) => s.setTabSidebarRoot)

  const handleBack = (): void => {
    if (activeTabId) {
      setTabSidebarRoot(activeTabId, DEFAULT_ROOT)
    }
  }

  return (
    <div>
      <div className="px-1.5 pb-1">
        <div className="flex items-center gap-1.5">
          <button
            className="shrink-0 text-muted-foreground hover:text-sidebar-foreground transition-colors"
            onClick={handleBack}
            title="Back to all clients"
          >
            <ArrowLeft className="size-3" />
          </button>
          <h3 className="text-xs font-semibold text-sidebar-foreground truncate">
            {clientName}
          </h3>
        </div>
        {rootPhase && (
          <p className="text-[10px] text-muted-foreground leading-snug mt-0.5">
            {rootPhase}
          </p>
        )}
      </div>
      <div className="space-y-0.5">
        {departments.map((dept) => (
          <DepartmentRow
            key={dept.department}
            dept={dept}
            clientName={clientName}
          />
        ))}
      </div>
    </div>
  )
}
