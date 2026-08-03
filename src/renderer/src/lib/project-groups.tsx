import { Sparkles, Hexagon, Sparkle, Zap } from 'lucide-react'
import type { AgentId, Project, Tab } from '@/stores/app-store'

export const AGENT_BADGES: Record<AgentId, { icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>; color: string; label: string }> = {
  claude: { icon: Sparkles, color: '#D97757', label: 'Claude Code' },
  codex: { icon: Hexagon, color: '#10A37F', label: 'Codex' },
  gemini: { icon: Sparkle, color: '#4285F4', label: 'Gemini CLI' },
  aider: { icon: Zap, color: '#8B5CF6', label: 'Aider' }
}

export function tabAgents(tab: Tab): AgentId[] {
  const seen = new Set<AgentId>()
  for (const pane of tab.panes) {
    if (pane.agent) seen.add(pane.agent)
  }
  return [...seen]
}

export function AgentBadge({ agent }: { agent: AgentId }) {
  const badge = AGENT_BADGES[agent]
  const Icon = badge.icon
  return (
    <Icon
      className="size-3 shrink-0"
      style={{ color: badge.color }}
      aria-label={`${badge.label} running`}
    />
  )
}

export interface ProjectGroup {
  id: string
  name: string
  roots: string[]
  tabs: Tab[]
  agents: AgentId[]
  hasActivity: boolean
  isBusy: boolean
}

// One group per defined project (empty projects included), plus that
// project's tabs with aggregated agent and activity state
export function groupProjects(projects: Project[], tabs: Tab[]): ProjectGroup[] {
  return projects.map((project) => {
    const group: ProjectGroup = {
      id: project.id,
      name: project.name,
      roots: project.roots,
      tabs: [],
      agents: [],
      hasActivity: false,
      isBusy: false
    }
    for (const tab of tabs) {
      if (tab.projectId !== project.id) continue
      group.tabs.push(tab)
      for (const agent of tabAgents(tab)) {
        if (!group.agents.includes(agent)) group.agents.push(agent)
      }
      if (tab.hasActivity) group.hasActivity = true
      if (tab.isBusy) group.isBusy = true
    }
    return group
  })
}
