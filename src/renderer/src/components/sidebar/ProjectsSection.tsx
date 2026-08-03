import { FolderGit2, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/stores/app-store'
import { AGENT_BADGES, AgentBadge, groupProjects } from '@/lib/project-groups'

// Projects list: every defined project, with or without open tabs.
// Clicking a project swaps the tab bar to that project's tab set.
export function ProjectsSection() {
  const tabs = useAppStore((s) => s.tabs)
  const projects = useAppStore((s) => s.projects)
  const activeTabId = useAppStore((s) => s.activeTabId)
  const switchToProject = useAppStore((s) => s.switchToProject)
  const addProject = useAppStore((s) => s.addProject)
  const removeProject = useAppStore((s) => s.removeProject)

  const activeProjectId = tabs.find((t) => t.id === activeTabId)?.projectId
  const groups = groupProjects(projects, tabs)

  const handleNewProject = async () => {
    const folder = await window.api.openFolderDialog()
    if (folder) {
      switchToProject(addProject(folder))
    }
  }

  const handleRemove = (projectId: string) => {
    if (!removeProject(projectId)) {
      toast.error('Close this project’s tabs first')
    }
  }

  return (
    <div className="border-b border-sidebar-border py-1.5 max-h-64 overflow-y-auto shrink-0">
      <div className="flex items-center px-3 py-1">
        <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider flex-1">
          Projects
        </span>
        <button
          className="shrink-0 text-muted-foreground hover:text-sidebar-foreground transition-colors"
          onClick={handleNewProject}
          title="New project from folder"
        >
          <Plus className="size-3.5" />
        </button>
      </div>
      {groups.map((group) => {
        const isActive = group.id === activeProjectId
        return (
          <div
            key={group.id}
            className={`group flex items-center gap-2 w-full px-3 py-1.5 cursor-pointer transition-colors ${
              isActive ? 'bg-accent/15 text-accent' : 'text-sidebar-foreground hover:bg-muted/50'
            }`}
            onClick={() => switchToProject(group.id)}
            title={group.roots.join('\n')}
          >
            <FolderGit2
              className={`size-3.5 shrink-0 ${isActive ? 'text-accent' : 'text-muted-foreground'}`}
            />
            <span className="text-xs truncate flex-1">{group.name}</span>
            {group.agents.map((agent) => (
              <span key={agent} title={`${AGENT_BADGES[agent].label} running`} className="flex items-center">
                <AgentBadge agent={agent} />
              </span>
            ))}
            {!isActive && group.hasActivity && (
              <span className="size-2 rounded-full bg-accent animate-pulse shrink-0" title="Session finished" />
            )}
            {!group.hasActivity && group.isBusy && (
              <span className="size-1.5 rounded-full bg-accent/60 animate-pulse shrink-0" title="Session running" />
            )}
            {group.tabs.length > 0 ? (
              <span className="text-[10px] text-muted-foreground font-mono shrink-0">
                {group.tabs.length}
              </span>
            ) : (
              <button
                className="shrink-0 opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-all"
                onClick={(e) => {
                  e.stopPropagation()
                  handleRemove(group.id)
                }}
                title="Remove project"
              >
                <X className="size-3" />
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}
