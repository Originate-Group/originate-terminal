import { useState } from 'react'
import { FolderGit2, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/stores/app-store'
import { AGENT_BADGES, AgentBadge, groupProjects } from '@/lib/project-groups'
import { disposeTerminal } from '@/components/terminal/TerminalPanel'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'

// Projects list: every defined project, with or without open tabs.
// Clicking a project swaps the tab bar to that project's tab set.
export function ProjectsSection() {
  const tabs = useAppStore((s) => s.tabs)
  const projects = useAppStore((s) => s.projects)
  const activeTabId = useAppStore((s) => s.activeTabId)
  const switchToProject = useAppStore((s) => s.switchToProject)
  const addProject = useAppStore((s) => s.addProject)
  const removeProject = useAppStore((s) => s.removeProject)
  const [deletingProjectId, setDeletingProjectId] = useState<string | null>(null)

  const activeProjectId = tabs.find((t) => t.id === activeTabId)?.projectId
  const groups = groupProjects(projects, tabs)

  const handleNewProject = async () => {
    const folder = await window.api.openFolderDialog()
    if (folder) {
      switchToProject(addProject(folder))
    }
  }

  const doRemove = (projectId: string) => {
    // Kill every terminal owned by this project's tabs before dropping them
    const state = useAppStore.getState()
    for (const tab of state.tabs.filter((t) => t.projectId === projectId)) {
      for (const pane of tab.panes) {
        if (pane.cwd) window.api.ptyKill(pane.id)
        disposeTerminal(pane.id)
      }
    }
    if (!removeProject(projectId)) {
      toast.error('You need at least one project')
    }
  }

  const handleRemove = (projectId: string) => {
    const hasTabs = useAppStore.getState().tabs.some((t) => t.projectId === projectId)
    if (hasTabs) {
      setDeletingProjectId(projectId)
      return
    }
    doRemove(projectId)
  }

  const deletingProject = deletingProjectId
    ? projects.find((p) => p.id === deletingProjectId)
    : null
  const deletingTabCount = deletingProjectId
    ? tabs.filter((t) => t.projectId === deletingProjectId).length
    : 0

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
        const glowing = !isActive && group.hasActivity
        return (
          <div
            key={group.id}
            className={`group flex items-center gap-2 w-full px-3 py-1.5 cursor-pointer transition-colors ${
              isActive
                ? 'bg-accent/15 text-accent'
                : glowing
                  ? 'tab-activity-glow text-accent-foreground'
                  : 'text-sidebar-foreground hover:bg-muted/50'
            }`}
            onClick={() => switchToProject(group.id)}
            title={group.roots.join('\n')}
          >
            <FolderGit2
              className={`size-3.5 shrink-0 ${
                isActive ? 'text-accent' : glowing ? 'text-accent-foreground' : 'text-muted-foreground'
              }`}
            />
            <span className="text-xs truncate flex-1">{group.name}</span>
            {group.agents.map((agent) => (
              <span key={agent} title={`${AGENT_BADGES[agent].label} running`} className="flex items-center">
                <AgentBadge agent={agent} />
              </span>
            ))}
            {!group.hasActivity && group.isBusy && (
              <span className="size-1.5 rounded-full bg-accent/60 animate-pulse shrink-0" title="Session running" />
            )}
            {group.tabs.length > 0 && (
              <span
                className={`text-[10px] font-mono shrink-0 group-hover:hidden ${
                  glowing ? 'text-accent-foreground' : 'text-muted-foreground'
                }`}
              >
                {group.tabs.length}
              </span>
            )}
            <button
              className="shrink-0 hidden group-hover:block text-muted-foreground hover:text-destructive transition-colors"
              onClick={(e) => {
                e.stopPropagation()
                handleRemove(group.id)
              }}
              title="Delete project"
            >
              <X className="size-3" />
            </button>
          </div>
        )
      })}

      {/* Delete project confirmation */}
      <Dialog open={!!deletingProjectId} onOpenChange={(open) => { if (!open) setDeletingProjectId(null) }}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Delete project?</DialogTitle>
            <DialogDescription>
              {`"${deletingProject?.name ?? 'This project'}" has ${deletingTabCount} open ${
                deletingTabCount === 1 ? 'tab' : 'tabs'
              }. Deleting it will close ${deletingTabCount === 1 ? 'it' : 'them'} and terminate any running sessions. The folders on disk are not touched.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeletingProjectId(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (deletingProjectId) doRemove(deletingProjectId)
                setDeletingProjectId(null)
              }}
            >
              Delete Project
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
