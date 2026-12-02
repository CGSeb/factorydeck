import type { WaitingFor } from './job-types.ts';

export interface OnlineRunner {
  id: number;
  agents: readonly string[];
  labels: readonly string[];
}

function missingLabels(
  runsOn: readonly string[],
  runner: OnlineRunner,
): string[] {
  return runsOn.filter((label) => !runner.labels.includes(label));
}

export function waitingFor(
  job: { agent: string; runsOn: readonly string[] },
  runners: readonly OnlineRunner[],
): WaitingFor | null {
  const candidates = runners
    .filter((runner) => runner.agents.includes(job.agent))
    .toSorted((a, b) => a.id - b.id);
  if (candidates.length === 0) return { agent: job.agent, labels: [] };
  let closest: string[] | undefined;
  for (const runner of candidates) {
    const missing = missingLabels(job.runsOn, runner);
    if (missing.length === 0) return null;
    if (closest === undefined || missing.length < closest.length) {
      closest = missing;
    }
  }
  return { agent: null, labels: [...new Set(closest)].toSorted() };
}
