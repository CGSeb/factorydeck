import type { RunFacts } from './jobs.ts';
import type { RunnerRow } from './types.ts';

function peakOf(runs: readonly RunFacts[]): number {
  const events = runs
    .filter((run) => run.endedAt > run.startedAt)
    .flatMap((run) => [
      { at: run.startedAt, step: 1 },
      { at: run.endedAt, step: -1 },
    ])
    .sort((a, b) => a.at - b.at || a.step - b.step);
  let under = 0;
  let peak = runs.length === 0 ? 0 : 1;
  for (const { step } of events) {
    under += step;
    peak = Math.max(peak, under);
  }
  return peak;
}

export function runnerRows(runs: readonly RunFacts[]): RunnerRow[] {
  const groups = new Map<string, RunFacts[]>();
  for (const run of runs) {
    const key = run.runnerName.toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), run]);
  }
  return [...groups.entries()]
    .flatMap(([key, group]) => {
      const [first] = group;
      if (first === undefined) return [];
      const latest = group.reduce(
        (a, b) =>
          b.endedAt > a.endedAt ||
          (b.endedAt === a.endedAt && b.startedAt > a.startedAt)
            ? b
            : a,
        first,
      );
      return [
        {
          key,
          name: latest.runnerName,
          runs: group.length,
          busyMs: group.reduce((sum, run) => sum + (run.durationMs ?? 0), 0),
          failed: group.filter((run) => run.group === 'failed').length,
          peak: peakOf(group),
        },
      ];
    })
    .sort(
      (a, b) => b.runs - a.runs || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
    )
    .map(({ key: _key, ...row }) => row);
}
