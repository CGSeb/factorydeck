import { type ReactElement, useEffect, useState } from 'react';
import { Markdown } from './components/Markdown.tsx';
import { Panel } from './components/Panel.tsx';
import type { Job, JobRunItem } from './job-api.ts';
import { isEnded, jobFacts, waitingLine } from './job-view.ts';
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
}

export function JobDetails({
  job,
  runs,
  now: fixed,
}: JobDetailsProps): ReactElement {
  const live = job.state === 'running' && runs.at(-1)?.endedAt === null;
  const now = useTicking(fixed, live);
  const waiting = waitingLine(job);
  return (
    <Panel heading="Details">
      {waiting !== undefined && (
        <p className="fd-job-waiting-line">{waiting}</p>
      )}
      <dl className="fd-job-facts">
        {jobFacts(job, runs, now).map((fact) => (
          <div key={fact.label}>
            <dt>{fact.label}</dt>
            <dd>
              {fact.time === undefined ? (
                fact.value
              ) : (
                <time dateTime={fact.time}>{fact.value}</time>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </Panel>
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
