import { type ReactElement, useEffect, useState } from 'react';
import { type RenderLink, renderAnchor } from './components/link.ts';
import { Markdown } from './components/Markdown.tsx';
import { Panel } from './components/Panel.tsx';
import type { Job, JobRunItem } from './job-api.ts';
import {
  heldLine,
  isEnded,
  jobFacts,
  pausedLine,
  runFigures,
  waitingLine,
} from './job-view.ts';
import './components/controls.css';
import './job-page.css';

const TICK_MS = 1000;
const RESULT_BLOCK_LEVEL = 2;

function useTicking(fixed: Date | undefined, live: boolean): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (fixed !== undefined || !live) return undefined;
    setNow(new Date());
    const timer = setInterval(() => {
      setNow(new Date());
    }, TICK_MS);
    return () => {
      clearInterval(timer);
    };
  }, [fixed, live]);
  return fixed ?? now;
}

export interface JobDetailsProps {
  job: Job;
  runs: readonly JobRunItem[];
  now?: Date | undefined;
  renderLink?: RenderLink | undefined;
}

export function JobDetails({
  job,
  runs,
  now: fixed,
  renderLink = renderAnchor,
}: JobDetailsProps): ReactElement {
  const live = job.state === 'running' && runs.at(-1)?.endedAt === null;
  const now = useTicking(fixed, live);
  const waiting = waitingLine(job);
  const held = heldLine(job);
  const paused = pausedLine(job);
  return (
    <Panel heading="Details">
      {paused !== undefined && <p className="fd-job-waiting-line">{paused}</p>}
      {waiting !== undefined && (
        <p className="fd-job-waiting-line">{waiting}</p>
      )}
      {held !== undefined && (
        <p className="fd-job-waiting-line">
          <span aria-hidden="true">{held.shown}</span>
          <span className="fd-visually-hidden">{held.spoken}</span>
        </p>
      )}
      <dl className="fd-job-facts">
        {jobFacts(job, runs, now).map((fact) => (
          <div key={fact.label}>
            <dt>{fact.label}</dt>
            <dd>
              {fact.time !== undefined ? (
                <time dateTime={fact.time}>{fact.value}</time>
              ) : fact.href !== undefined ? (
                renderLink({
                  href: fact.href,
                  className: 'fd-job-link',
                  children: fact.value,
                })
              ) : (
                fact.value
              )}
            </dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

export function EarlierRunLine({
  run,
  renderLink = renderAnchor,
}: {
  run: JobRunItem;
  renderLink?: RenderLink | undefined;
}): ReactElement {
  const { waited, tokens, href } = runFigures(run);
  return (
    <p className="fd-job-run-line">
      Waited {waited} · Tokens{' '}
      {href === undefined
        ? tokens
        : renderLink({ href, className: 'fd-job-link', children: tokens })}
    </p>
  );
}

export function JobResult({ job }: { job: Job }): ReactElement | null {
  if (!isEnded(job) || job.result === null || job.result.trim() === '') {
    return null;
  }
  return (
    <Panel heading="Result">
      <Markdown source={job.result} blockLevel={RESULT_BLOCK_LEVEL} />
    </Panel>
  );
}
