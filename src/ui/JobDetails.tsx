import {
  type ReactElement,
  type ReactNode,
  useEffect,
  useId,
  useState,
} from 'react';
import { type RenderLink, renderAnchor } from './components/link.ts';
import { Markdown } from './components/Markdown.tsx';
import type { Job, JobRunItem } from './job-api.ts';
import {
  EVENTS_POLL_MS,
  type Fact,
  REASON,
  heldLine,
  isEnded,
  jobFacts,
  liveNote,
  pausedLine,
  runFigures,
  summaryRun,
  waitingLine,
} from './job-view.ts';
import { LIFE_OF_THE_JOB, currentStep, lifeSteps } from './job-life.ts';
import './components/controls.css';
import './job-page.css';

const TICK_MS = 1000;
const RESULT_BLOCK_LEVEL = 3;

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
  run?: JobRunItem | undefined;
  now?: Date | undefined;
  renderLink?: RenderLink | undefined;
}

function LifeOfTheJob({
  job,
  runs,
  run,
  now,
}: {
  job: Job;
  runs: readonly JobRunItem[];
  run: JobRunItem | undefined;
  now: Date;
}): ReactElement {
  const steps = lifeSteps(job, runs, run, now);
  const current = currentStep(steps);
  return (
    <ol className="fd-job-life" aria-label={LIFE_OF_THE_JOB}>
      {steps.map((step, index) => (
        <li
          key={step.label}
          className="fd-job-life-step"
          data-step={step.label.toLowerCase()}
          data-tone={step.tone}
          aria-current={index === current ? 'step' : undefined}
        >
          <strong className="fd-job-life-label">{step.title}</strong>
          <span className="fd-job-life-time">{step.text}</span>
        </li>
      ))}
    </ol>
  );
}

function FactValue({
  fact,
  renderLink,
}: {
  fact: Fact;
  renderLink: RenderLink;
}): ReactNode {
  if (fact.time !== undefined) {
    return <time dateTime={fact.time}>{fact.value}</time>;
  }
  if (fact.href !== undefined) {
    return renderLink({
      href: fact.href,
      className: 'fd-job-link',
      children: fact.value,
    });
  }
  return fact.value;
}

export function JobDetails({
  job,
  runs,
  run,
  now: fixed,
  renderLink = renderAnchor,
}: JobDetailsProps): ReactElement {
  const live = job.state === 'running' && runs.at(-1)?.endedAt === null;
  const now = useTicking(fixed, live);
  const waiting = waitingLine(job);
  const held = heldLine(job);
  const paused = pausedLine(job);
  const headingId = useId();
  return (
    <section className="fd-job-details" aria-labelledby={headingId}>
      <h2 id={headingId} className="fd-visually-hidden">
        Details
      </h2>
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
      <LifeOfTheJob job={job} runs={runs} run={run} now={now} />
      <dl className="fd-job-facts">
        {jobFacts(job, runs, now).map((fact) => (
          <div
            key={fact.label}
            className="fd-job-fact"
            data-wide={fact.label === REASON || undefined}
          >
            <dt>{fact.label}</dt>
            <dd>
              <FactValue fact={fact} renderLink={renderLink} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function RunNote({
  job,
  run,
  pollMs = EVENTS_POLL_MS,
  renderLink = renderAnchor,
}: {
  job: Job;
  run: JobRunItem | undefined;
  pollMs?: number | undefined;
  renderLink?: RenderLink | undefined;
}): ReactElement | null {
  if (run === undefined) return null;
  if (run.endedAt === null) {
    return isEnded(job) ? null : (
      <span className="fd-job-output-note">{liveNote(pollMs)}</span>
    );
  }
  const { waited, tokens, href } = runFigures(run);
  return (
    <span className="fd-job-output-note">
      Waited {waited} · Tokens{' '}
      {href === undefined
        ? tokens
        : renderLink({ href, className: 'fd-job-link', children: tokens })}
      {run.exitCode === null ? '' : ` · exit code ${String(run.exitCode)}`}
    </span>
  );
}

export function JobResult({
  job,
  run,
  runs,
}: {
  job: Job;
  run?: JobRunItem | undefined;
  runs?: readonly JobRunItem[] | undefined;
}): ReactElement | null {
  const headingId = useId();
  if (!isEnded(job) || job.result === null || job.result.trim() === '') {
    return null;
  }
  if (run !== undefined && run.id !== summaryRun(job, runs ?? [])?.id) {
    return null;
  }
  return (
    <section className="fd-job-result" aria-labelledby={headingId}>
      <h3 id={headingId} className="fd-job-result-heading">
        Result
      </h3>
      <Markdown source={job.result} blockLevel={RESULT_BLOCK_LEVEL} />
    </section>
  );
}
