import { displayReference } from '../issues/reference.ts';
import { UNASSIGNED_COLOR, roleColors } from './design/palette.ts';
import { formatTime } from './format.ts';
import type { RunEventItem, RunStep } from './job-api.ts';
import { eventClock } from './job-view.ts';

export const STEPS_LABEL = 'Steps';
export const JUMP_TO_STEP = 'Jump to step';
export const JUMP_PLACEHOLDER = 'Jump to step…';
export const NO_STEPS_YET = 'No steps yet.';
export const NO_STEPS = 'No steps.';
export const EARLIER_STEPS = 'Earlier steps not shown.';
export const STEP_HIGHLIGHT_MS = 1500;
export const NARROW_OUTPUT_QUERY = '(max-width: 639px)';

export const NEUTRAL_STEP_COLOR = 'var(--fd-muted)';
export const SUCCESS_STEP_COLOR = 'var(--fd-success)';
export const DANGER_STEP_COLOR = 'var(--fd-danger)';

export interface StepEntry {
  sequence: number;
  time: string;
  label: string;
  workItem: string | null;
  name: string;
  color: string;
}

function endedColor(message: string): string {
  if (message.startsWith('Finished')) return SUCCESS_STEP_COLOR;
  if (message.startsWith('Stopped')) return DANGER_STEP_COLOR;
  return NEUTRAL_STEP_COLOR;
}

function colorOf(
  step: RunStep,
  message: string,
  colors: ReadonlyMap<string, string>,
): string {
  if (step.kind === 'ended') return endedColor(message);
  if (step.kind !== 'subagent') return NEUTRAL_STEP_COLOR;
  if (step.role === null) return UNASSIGNED_COLOR;
  return colors.get(step.role) ?? UNASSIGNED_COLOR;
}

export function stepHead(label: string, workItem: string | null): string {
  return workItem === null ? label : `${label} · ${workItem}`;
}

export function stepEntries(lines: readonly RunEventItem[]): StepEntry[] {
  const steps = lines.flatMap((event) =>
    event.step === null ? [] : [{ event, step: event.step }],
  );
  const colors = roleColors(
    steps.flatMap(({ step }) => (step.role === null ? [] : [step.role])),
  );
  const seen = new Map<string, number>();
  return steps.map(({ event, step }) => {
    const workItem =
      step.workItem === null ? null : displayReference(step.workItem);
    const head = stepHead(step.label, workItem);
    const count = (seen.get(head) ?? 0) + 1;
    seen.set(head, count);
    return {
      sequence: event.sequence,
      time: event.time,
      label: step.label,
      workItem,
      name: count === 1 ? head : `${head} (${String(count)})`,
      color: colorOf(step, event.message, colors),
    };
  });
}

export function stepClock(time: string): string {
  return formatTime(time);
}

export function bannerSpoken(entry: StepEntry, message: string): string {
  return `Step: ${stepHead(entry.label, entry.workItem)}, ${message}, ${eventClock(entry.time)}`;
}

export function emptySteps(ended: boolean): string {
  return ended ? NO_STEPS : NO_STEPS_YET;
}

export function stepColorStyle(color: string): Record<string, string> {
  return { '--fd-job-step-color': color };
}
