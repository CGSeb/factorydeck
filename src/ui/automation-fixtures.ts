import type { ProjectAutomation, ProjectMilestone } from './projects-api.ts';

export const automationOff: ProjectAutomation = {
  autoBuild: false,
  autoFix: false,
  milestone: null,
  maxRunning: null,
  runnerLabels: [],
  priorityLabels: [],
  model: null,
  effort: null,
  agent: 'claude-code',
  parallelWorkers: null,
  waitingFor: null,
};

export const automationListed = {
  automation: automationOff,
  milestones: [] as ProjectMilestone[],
};

export const someMilestones: ProjectMilestone[] = [
  { title: '2.1', state: 'open', dueOn: '2026-04-01' },
  { title: '2.2', state: 'open', dueOn: null },
  { title: '2.0', state: 'closed', dueOn: '2026-02-01' },
];
