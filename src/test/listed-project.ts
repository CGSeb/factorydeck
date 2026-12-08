export const DEFAULT_AUTOMATION = {
  automation: {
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
    waitingFor: {
      agent: 'claude-code',
      labels: [],
      project: false,
      tracker: null,
    },
  },
  milestones: [],
};
