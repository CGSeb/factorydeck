import { type ReactElement, useLayoutEffect, useRef } from 'react';
import { Select, type SelectOption } from './components/Select.tsx';
import { fillStyle } from './components/strip-ink.ts';
import {
  EARLIER_STEPS,
  JUMP_PLACEHOLDER,
  JUMP_TO_STEP,
  STEPS_LABEL,
  type StepEntry,
  emptySteps,
  stepClock,
} from './job-steps.ts';
import './job-steps.css';

export interface JobStepsProps {
  entries: readonly StepEntry[];
  earlier: boolean;
  ended: boolean;
  current: number | null;
  narrow: boolean;
  onJump: (sequence: number) => void;
}

const RING_PX = 8;

function useCurrentInView(current: number | null) {
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = list.current;
    if (box === null || current === null) return;
    const row = box.querySelector(`[data-step-row="${String(current)}"]`);
    if (row === null) return;
    const shown = box.getBoundingClientRect();
    const place = row.getBoundingClientRect();
    const above = shown.top - (place.top - RING_PX);
    const below = place.bottom + RING_PX - shown.bottom;
    if (above > 0) box.scrollTop -= above;
    else if (below > 0) box.scrollTop += below;
  }, [current]);
  return list;
}

function StepRow({
  entry,
  current,
  onJump,
}: {
  entry: StepEntry;
  current: boolean;
  onJump: (sequence: number) => void;
}): ReactElement {
  const rest = entry.name.slice(entry.label.length);
  return (
    <li>
      <button
        type="button"
        className="fd-job-step-row"
        data-step-row={entry.sequence}
        aria-current={current ? 'step' : undefined}
        style={fillStyle(entry.color)}
        onClick={() => {
          onJump(entry.sequence);
        }}
      >
        <span className="fd-job-step-name">
          <span className="fd-job-step-label">{entry.label}</span>
          {rest}
        </span>
        <time className="fd-job-step-time" dateTime={entry.time}>
          {stepClock(entry.time)}
        </time>
      </button>
    </li>
  );
}

function StepsNav({
  entries,
  earlier,
  ended,
  current,
  onJump,
}: Omit<JobStepsProps, 'narrow'>): ReactElement {
  const list = useCurrentInView(current);
  return (
    <nav className="fd-job-steps" aria-label={STEPS_LABEL}>
      <div ref={list} className="fd-job-steps-scroll">
        {earlier && <p className="fd-job-steps-note">{EARLIER_STEPS}</p>}
        {entries.length === 0 ? (
          <p className="fd-job-steps-note">{emptySteps(ended)}</p>
        ) : (
          <ul
            className="fd-job-steps-list"
            data-chosen={entries.some(({ sequence }) => sequence === current)}
          >
            {entries.map((entry) => (
              <StepRow
                key={entry.sequence}
                entry={entry}
                current={entry.sequence === current}
                onJump={onJump}
              />
            ))}
          </ul>
        )}
      </div>
    </nav>
  );
}

function options(
  entries: readonly StepEntry[],
  earlier: boolean,
  ended: boolean,
): SelectOption<string>[] {
  return [
    { value: '', label: JUMP_PLACEHOLDER },
    ...(earlier
      ? [{ value: 'earlier', label: EARLIER_STEPS, disabled: true }]
      : []),
    ...(entries.length === 0
      ? [{ value: 'none', label: emptySteps(ended), disabled: true }]
      : entries.map(({ sequence, name }) => ({
          value: String(sequence),
          label: name,
        }))),
  ];
}

export function JobSteps({
  narrow,
  entries,
  earlier,
  ended,
  current,
  onJump,
}: JobStepsProps): ReactElement {
  if (!narrow) {
    return (
      <StepsNav
        entries={entries}
        earlier={earlier}
        ended={ended}
        current={current}
        onJump={onJump}
      />
    );
  }
  return (
    <div className="fd-job-steps-select">
      <Select
        options={options(entries, earlier, ended)}
        value=""
        ariaLabel={JUMP_TO_STEP}
        onChange={(value) => {
          onJump(Number(value));
        }}
      />
    </div>
  );
}
