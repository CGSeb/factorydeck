import {
  type ReactElement,
  type ReactNode,
  type RefObject,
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
import './job-page.css';

export interface JobOutputProps {
  lines: readonly RunEventItem[];
  dropped: number;
  total: number;
  empty: string | undefined;
  labelledBy: string;
}

const KINDS = new Set(['text', 'action', 'failure', 'notice', 'summary']);

function kindOf(kind: string): string {
  return KINDS.has(kind) ? kind : 'text';
}

function OutputLine({ event }: { event: RunEventItem }): ReactElement {
  const kind = kindOf(event.kind);
  return (
    <div className="fd-job-line" data-kind={kind}>
      <time
        className="fd-job-line-time"
        dateTime={event.time}
        title={eventTooltip(event.time)}
      >
        {eventClock(event.time)}
      </time>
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

function atBottom(box: HTMLElement): boolean {
  return box.scrollHeight - box.scrollTop - box.clientHeight <= STICK_PX;
}

function useStickyScroll(total: number): {
  box: RefObject<HTMLDivElement | null>;
  unseen: boolean;
  onScroll: () => void;
  toBottom: () => void;
} {
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const seen = useRef(total);
  const [unseen, setUnseen] = useState(false);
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
    onScroll: () => {
      const element = box.current;
      if (element === null) return;
      stick.current = atBottom(element);
      if (stick.current) setUnseen(false);
    },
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
}: Pick<JobOutputProps, 'lines' | 'dropped' | 'empty'>): ReactNode {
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
      {lines.map((event) => (
        <OutputLine key={event.sequence} event={event} />
      ))}
    </>
  );
}

export function JobOutput({
  lines,
  dropped,
  total,
  empty,
  labelledBy,
}: JobOutputProps): ReactElement {
  const { box, unseen, onScroll, toBottom } = useStickyScroll(total);
  return (
    <div className="fd-job-output-frame">
      <div
        ref={box}
        className="fd-job-output"
        role="log"
        aria-labelledby={labelledBy}
        aria-live="off"
        tabIndex={0}
        onScroll={onScroll}
      >
        <Lines lines={lines} dropped={dropped} empty={empty} />
      </div>
      {unseen && (
        <button
          type="button"
          className="fd-control fd-job-output-new"
          onClick={toBottom}
        >
          {NEW_OUTPUT}
        </button>
      )}
    </div>
  );
}
