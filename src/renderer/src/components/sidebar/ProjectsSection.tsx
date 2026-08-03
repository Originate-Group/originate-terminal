import { useMemo } from 'react'
import { FolderGit2, Plus } from 'lucide-react'
import { useAppStore } from '@/stores/app-store'
import type { AgentId, Tab } from '@/stores/app-store'
import { AGENT_BADGES, AgentBadge, tabAgents } from '@/components/tabs/TabBar'

interface Project {
  root: string
  label: string
  tabs: Tab[]
  agents: AgentId[]
  hasActivity: boolean
  isBusy: boolean
}

function projectLabel(root: string): string {
  return root.split('/').filter(Boolean).pop() ?? root
}

// Projects list: one row per distinct sidebar root among open tabs.
// Clicking a project swaps the tab bar to that project's tab set.
export function ProjectsSection() {
  const tabs = useAppStore((s) => s.tabs)
  const activeTabId = useAppStore((s) => s.activeTabId)
  const switchToProject = useAppStore((s) => s.switchToProject)
  const addTab = useAppStore((s) => s.addTab)

  const activeRoot = tabs.find((t) => t.id === activeTabId)?.sidebarRoot

  const projects = useMemo<Project[]>(() => {
    const byRoot = new Map<string, Project>()
    for (const tab of tabs) {
      let project = byRoot.get(tab.sidebarRoot)
      if (!project) {
        project = {
          root: tab.sidebarRoot,
          label: projectLabel(tab.sidebarRoot),
          tabs: [],
          agents: [],
          hasActivity: false,
          isBusy: false
        }
        byRoot.set(tab.sidebarRoot, project)
      }
      project.tabs.push(tab)
      for (const agent of tabAgents(tab)) {
        if (!project.agents.includes(agent)) project.agents.push(agent)
      }
      if (tab.hasActivity) project.hasActivity = true
      if (tab.isBusy) project.isBusy = true
    }
    return [...byRoot.values()]
  }, [tabs])

  const handleNewProject = async () => {
    const folder = await window.api.openFolderDialog()
    if (folder) addTab({ sidebarRoot: folder })
  }

  return (
    <div className="border-b border-sidebar-border py-1.5">
      <div className="flex items-center px-3 py-1">
        <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider flex-1">
          Projects
        </span>
        <button
          className="shrink-0 text-muted-foreground hover:text-sidebar-foreground transition-colors"
          onClick={handleNewProject}
          title="Open another project"
        >
          <Plus className="size-3.5" />
        </button>
      </div>
      {projects.map((project) => {
        const isActive = project.root === activeRoot
        return (
          <button
            key={project.root}
            className={`flex items-center gap-2 w-full px-3 py-1.5 text-left transition-colors ${
              isActive
                ? 'bg-accent/15 text-accent'
                : 'text-sidebar-foreground hover:bg-muted/50'
            }`}
            onClick={() => switchToProject(project.root)}
            title={project.root}
          >
            <FolderGit2
              className={`size-3.5 shrink-0 ${isActive ? 'text-accent' : 'text-muted-foreground'}`}
            />
            <span className="text-xs truncate flex-1">{project.label}</span>
            {project.agents.map((agent) => (
              <span key={agent} title={`${AGENT_BADGES[agent].label} running`} className="flex items-center">
                <AgentBadge agent={agent} />
              </span>
            ))}
            {!isActive && project.hasActivity && (
              <span className="size-2 rounded-full bg-accent animate-pulse shrink-0" title="Session finished" />
            )}
            {!project.hasActivity && project.isBusy && (
              <span className="size-1.5 rounded-full bg-accent/60 animate-pulse shrink-0" title="Session running" />
            )}
            <span className="text-[10px] text-muted-foreground font-mono shrink-0">
              {project.tabs.length}
            </span>
          </button>
        )
      })}
    </div>
  )
}
