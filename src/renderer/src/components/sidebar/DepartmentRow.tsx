import { Collapsible, Progress } from 'radix-ui'
import { ChevronRight } from 'lucide-react'
import { useAppStore } from '@/stores/app-store'
import { cn } from '@/lib/utils'

const DEPT_LABELS: Record<string, string> = {
  copy: 'Copy',
  seo: 'SEO',
  social: 'Social',
  gsd: 'GSD'
}

function deptDisplayName(department: string): string {
  return DEPT_LABELS[department] ?? department.charAt(0).toUpperCase() + department.slice(1)
}

export function DepartmentRow({
  dept,
  clientName
}: {
  dept: DepartmentStatus
  clientName: string
}) {
  const key = `${clientName}:${dept.department}`
  const isExpanded = useAppStore((s) => s.expandedDepartments[key] ?? false)
  const toggleDepartment = useAppStore((s) => s.toggleDepartment)

  const hasProgress = dept.total > 0
  const percent = hasProgress ? Math.round((dept.completed / dept.total) * 100) : 0

  return (
    <Collapsible.Root open={isExpanded} onOpenChange={() => toggleDepartment(key)}>
      <Collapsible.Trigger asChild>
        <button className="flex items-center gap-1.5 w-full py-1 px-1.5 text-left rounded-sm hover:bg-sidebar-accent transition-colors group">
          <ChevronRight
            className={cn(
              'size-3 text-muted-foreground shrink-0 transition-transform duration-150',
              isExpanded && 'rotate-90'
            )}
          />
          <span className="text-[11px] text-sidebar-foreground truncate flex-1">
            {deptDisplayName(dept.department)}
          </span>
          <span className="flex items-center gap-1.5 shrink-0">
            {hasProgress ? (
              <>
                <span className="text-[10px] text-muted-foreground tabular-nums">
                  {dept.completed}/{dept.total}
                </span>
                <Progress.Root
                  className="h-1 w-10 bg-muted rounded-full overflow-hidden"
                  value={percent}
                >
                  <Progress.Indicator
                    className="h-full bg-accent rounded-full transition-[width] duration-300"
                    style={{ width: `${percent}%` }}
                  />
                </Progress.Root>
              </>
            ) : (
              <span className="text-[10px] text-muted-foreground/60 italic">
                Not started
              </span>
            )}
          </span>
        </button>
      </Collapsible.Trigger>

      <Collapsible.Content className="overflow-hidden data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0 data-[state=open]:slide-in-from-top-1 data-[state=closed]:slide-out-to-top-1">
        <div className="pl-5 pr-1.5 pb-1.5 space-y-1">
          {dept.currentPhase && (
            <p className="text-[10px] text-sidebar-foreground">
              {dept.currentPhase}
            </p>
          )}
          {hasProgress && (
            <Progress.Root
              className="h-1.5 w-full bg-muted rounded-full overflow-hidden"
              value={percent}
            >
              <Progress.Indicator
                className="h-full bg-accent rounded-full transition-[width] duration-300"
                style={{ width: `${percent}%` }}
              />
            </Progress.Root>
          )}
          {dept.currentFocus && (
            <p className="text-[10px] text-muted-foreground leading-snug">
              {dept.currentFocus}
            </p>
          )}
        </div>
      </Collapsible.Content>
    </Collapsible.Root>
  )
}
