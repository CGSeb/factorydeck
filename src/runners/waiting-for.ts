import type { WaitingFor } from './job-types.ts';
import { type Projects, allows } from './projects.ts';

export interface OnlineRunner {
  id: number;
  agents: readonly string[];
  labels: readonly string[];
  projects: Projects;
}

function missingLabels(
  runsOn: readonly string[],
  runner: OnlineRunner,
): string[] {
  return runsOn.filter((label) => !runner.labels.includes(label));
}

export function waitingFor(
  job: { agent: string; runsOn: readonly string[]; projectId: number },
  runners: readonly OnlineRunner[],
): WaitingFor | null {
  const reporting = runners.filter((runner) =>
    runner.agents.includes(job.agent),
  );
  if (reporting.length === 0) {
    return { agent: job.agent, labels: [], project: false };
  }
  const candidates = reporting
    .filter((runner) => allows(runner.projects, job.projectId))
    .toSorted((a, b) => a.id - b.id);
  if (candidates.length === 0)
    return { agent: null, labels: [], project: true };
  let closest: string[] | undefined;
  for (const runner of candidates) {
    const missing = missingLabels(job.runsOn, runner);
    if (missing.length === 0) return null;
    if (closest === undefined || missing.length < closest.length) {
      closest = missing;
    }
  }
  return {
    agent: null,
    labels: [...new Set(closest)].toSorted(),
    project: false,
  };
}
