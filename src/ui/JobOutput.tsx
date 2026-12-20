import {
  type ReactElement,
  type ReactNode,
  type RefObject,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { RunEventItem } from './job-api.ts';
import {
  NEW_OUTPUT,
  STICK_PX,
  eventClock,
  eventTooltip,
  hiddenLine,
} from './job-view.ts';
import {
  type Highlight,
  useNarrowOutput,
  useStepEntries,
  useStepJump,
} from './job-step-scroll.ts';
import {
  type StepEntry,
  bannerSpoken,
  stepColorStyle,
  stepHead,
} from './job-steps.ts';
import { JobSteps } from './JobSteps.tsx';
import './job-page.css';
import './job-steps.css';

export interface JobOutputProps {
  lines: readonly RunEventItem[];
  dropped: number;
  total: number;
  empty: string | undefined;
  ended: boolean;
  labelledBy: string;
}

const KINDS = new Set(['text', 'action', 'failure', 'notice', 'summary']);

function kindOf(kind: string): string {
  return KINDS.has(kind) ? kind : 'text';
}

function LineTime({ time }: { time: string }): ReactElement {
  return (
    <time
      className="fd-job-line-time"
      dateTime={time}
      title={eventTooltip(time)}
    >
      {eventClock(time)}
    </time>
  );
}

function OutputLine({ event }: { event: RunEventItem }): ReactElement {
  const kind = kindOf(event.kind);
  return (
    <div className="fd-job-line" data-kind={kind}>
      <LineTime time={event.time} />
      <span className="fd-job-line-text">
        {kind === 'action' && (
          <span className="fd-job-line-mark" aria-hidden="true">
            ›{' '}
          </span>
        )}
        {event.message}
      </span>
    </div>
  );
}

function highlightOf(highlight: Highlight | null, sequence: number) {
  if (highlight?.sequence !== sequence) return undefined;
  return highlight.round % 2 === 0 ? 'even' : 'odd';
}

function StepBanner({
  event,
  entry,
  highlight,
}: {
  event: RunEventItem;
  entry: StepEntry;
  highlight: 'even' | 'odd' | undefined;
}): ReactElement {
  return (
    <div
      className="fd-job-line fd-job-step"
      data-step={event.sequence}
      data-highlight={highlight}
      tabIndex={-1}
      style={stepColorStyle(entry.color)}
    >
      <span aria-hidden="true" className="fd-job-step-clock">
        <LineTime time={event.time} />
      </span>
      <span aria-hidden="true" className="fd-job-line-text">
        <strong className="fd-job-step-title">
          {stepHead(entry.label, entry.workItem)}
        </strong>
        {event.message !== entry.label && (
          <span className="fd-job-step-message"> {event.message}</span>
        )}
      </span>
      <span className="fd-visually-hidden">
        {bannerSpoken(entry, event.message)}
      </span>
    </div>
  );
}

function atBottom(box: HTMLElement): boolean {
  return box.scrollHeight - box.scrollTop - box.clientHeight <= STICK_PX;
}

function useStickyScroll(total: number): {
  box: RefObject<HTMLDivElement | null>;
  unseen: boolean;
  settle: () => boolean;
  following: () => boolean;
  toBottom: () => void;
} {
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const seen = useRef(total);
  const [unseen, setUnseen] = useState(false);
  const following = useCallback(() => stick.current, []);
  useLayoutEffect(() => {
    const element = box.current;
    if (element === null || total === seen.current) return;
    seen.current = total;
    if (stick.current) element.scrollTop = element.scrollHeight;
    else setUnseen(true);
  }, [total]);
  return {
    box,
    unseen,
    settle: () => {
      const element = box.current;
      if (element === null) return false;
      stick.current = atBottom(element);
      if (stick.current) setUnseen(false);
      return stick.current;
    },
    following,
    toBottom: () => {
      const element = box.current;
      if (element === null) return;
      element.scrollTop = element.scrollHeight;
      stick.current = true;
      setUnseen(false);
    },
  };
}

function Lines({
  lines,
  dropped,
  empty,
  entries,
  highlight,
}: Pick<JobOutputProps, 'lines' | 'dropped' | 'empty'> & {
  entries: ReadonlyMap<number, StepEntry>;
  highlight: Highlight | null;
}): ReactNode {
  if (lines.length === 0) {
    return empty === undefined ? null : (
      <p className="fd-job-output-empty">{empty}</p>
    );
  }
  return (
    <>
      {dropped > 0 && (
        <p className="fd-job-output-hidden">{hiddenLine(dropped)}</p>
      )}
      {lines.map((event) => {
        const entry = entries.get(event.sequence);
        return entry === undefined ? (
          <OutputLine key={event.sequence} event={event} />
        ) : (
          <StepBanner
            key={event.sequence}
            event={event}
            entry={entry}
            highlight={highlightOf(highlight, event.sequence)}
          />
        );
      })}
    </>
  );
}

function NewOutputButton({ onClick }: { onClick: () => void }): ReactElement {
  return (
    <button
      type="button"
      className="fd-control fd-job-output-new"
      onClick={onClick}
    >
      {NEW_OUTPUT}
    </button>
  );
}

export function JobOutput({
  lines,
  dropped,
  total,
  empty,
  ended,
  labelledBy,
}: JobOutputProps): ReactElement {
  const { box, unseen, settle, following, toBottom } = useStickyScroll(total);
  const [entries, bySequence] = useStepEntries(lines);
  const steps = useStepJump(box, settle, following, entries);
  const narrow = useNarrowOutput();
  const shown = lines.length > 0 || empty !== undefined;
  return (
    <div className="fd-job-output-body">
      {shown ? (
        <JobSteps
          entries={entries}
          earlier={dropped > 0}
          ended={ended}
          current={steps.current}
          narrow={narrow}
          onJump={steps.jump}
        />
      ) : (
        <div className="fd-job-steps-space" aria-hidden="true" />
      )}
      <div className="fd-job-output-frame">
        <div
          ref={box}
          className="fd-job-output"
          role="log"
          aria-labelledby={labelledBy}
          aria-live="off"
          tabIndex={0}
          onScroll={steps.onScroll}
        >
          <Lines
            lines={lines}
            dropped={dropped}
            empty={empty}
            entries={bySequence}
            highlight={steps.highlight}
          />
        </div>
        {unseen && (
          <NewOutputButton
            onClick={() => {
              toBottom();
              steps.toEnd();
            }}
          />
        )}
      </div>
    </div>
  );
}
