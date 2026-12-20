import type { RunEventItem, RunStep } from './job-api.ts';
import { event } from './job-fixtures.ts';

export function runnerStep(kind: RunStep['kind'], label: string): RunStep {
  return { kind, label, role: null, workItem: null };
}

export function subagentStep(
  role: string | null,
  workItem: string | null = '12',
): RunStep {
  return { kind: 'subagent', label: role ?? 'subagent', role, workItem };
}

function work(from: number, count: number, what: string): RunEventItem[] {
  return Array.from({ length: count }, (_, index) =>
    event(
      from + index,
      index % 2 === 0 ? 'action' : 'text',
      `${what}, step ${String(index + 1)}`,
    ),
  );
}

export const buildStepEvents: RunEventItem[] = [
  event(
    1,
    'text',
    'Claude Code started with claude-opus',
    runnerStep('agent', 'Agent started'),
  ),
  event(
    2,
    'action',
    'Start the test stack (compose.test.yaml)',
    runnerStep('stack', 'Test stack'),
  ),
  event(3, 'action', 'Read docs/agents/factory.yml'),
  event(
    4,
    'action',
    'Start a subagent: Worker for #12',
    subagentStep('builder'),
  ),
  ...work(5, 6, 'Build the export'),
  event(11, 'action', 'Start a subagent: Review #12', subagentStep('reviewer')),
  ...work(12, 5, 'Review the branch'),
  event(17, 'action', 'Start a subagent: Review #12', subagentStep('reviewer')),
  ...work(18, 5, 'Review the fixes'),
  event(23, 'action', 'Start a subagent: Review #12', subagentStep('reviewer')),
  ...work(24, 5, 'Review again'),
  event(29, 'action', 'Start a subagent: Ship #12', subagentStep('shipper')),
  ...work(30, 4, 'Ship the branch'),
  event(
    34,
    'summary',
    'Finished after 64 turns in 41m',
    runnerStep('ended', 'Ended'),
  ),
];

export const runningStepEvents: RunEventItem[] = buildStepEvents.slice(0, 22);

export const newStepEvent: RunEventItem = event(
  23,
  'action',
  'Start a subagent: Review #12',
  subagentStep('reviewer'),
);

export const plainEvents: RunEventItem[] = work(1, 6, 'Read the code');

export function currentRows(nav: HTMLElement): HTMLElement[] {
  return [...nav.querySelectorAll<HTMLElement>('[aria-current="step"]')];
}

export function insideMenu(nav: HTMLElement, row: HTMLElement): boolean {
  const scroller = nav.querySelector('.fd-job-steps-scroll');
  if (scroller === null) return false;
  const shown = scroller.getBoundingClientRect();
  const place = row.getBoundingClientRect();
  return place.top >= shown.top - 1 && place.bottom <= shown.bottom + 1;
}
