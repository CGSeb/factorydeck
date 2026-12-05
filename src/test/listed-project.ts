export const DEFAULT_AUTOMATION = {
  automation: {
    autoBuild: false,
    autoFix: false,
    milestone: null,
    maxRunning: null,
    runnerLabels: [],
    priorityLabels: [],
    parallelWorkers: null,
    waitingFor: { agent: 'claude-code', labels: [], project: false },
  },
  milestones: [],
};
