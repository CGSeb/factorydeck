import type { ProjectAutomation, ProjectMilestone } from './projects-api.ts';

export const ANY_MILESTONE = 'Any milestone';

const DEFAULT_JOBS = 3;

export interface MilestoneOption {
  value: string;
  label: string;
}

export function milestoneOptions(
  saved: string | null,
  milestones: readonly ProjectMilestone[],
  selected = '',
): MilestoneOption[] {
  const missing = [
    ...new Set([saved ?? '', selected].filter((title) => title !== '')),
  ]
    .filter((title) => !milestones.some((m) => m.title === title))
    .map((title) => ({ value: title, label: `${title} (not found)` }));
  return [
    { value: '', label: ANY_MILESTONE },
    ...missing,
    ...milestones.map(({ title, state }) => ({
      value: title,
      label: state === 'closed' ? `${title} · closed` : title,
    })),
  ];
}

export function jobsHint(parallelWorkers: number | null): string {
  return parallelWorkers === null
    ? `Default: ${String(DEFAULT_JOBS)}`
    : `Default: ${String(parallelWorkers)}, from build.parallel_workers`;
}

export function showsNoRunner(automation: ProjectAutomation): boolean {
  return (
    (automation.autoBuild || automation.autoFix) &&
    automation.waitingFor !== null
  );
}
