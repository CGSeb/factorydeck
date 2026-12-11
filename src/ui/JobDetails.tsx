import {
  type ReactElement,
  type ReactNode,
  useEffect,
  useId,
  useState,
} from 'react';
import { type GroupMarker, GroupMarkerDot } from './components/DataTable.tsx';
import { type RenderLink, renderAnchor } from './components/link.ts';
import { Markdown } from './components/Markdown.tsx';
import { Panel } from './components/Panel.tsx';
import type { Job, JobRunItem } from './job-api.ts';
import {
  type Fact,
  LIFE_OF_THE_JOB,
  type LifeStep,
  REASON,
  currentStep,
  heldLine,
  isEnded,
  jobFacts,
  lifeSteps,
  pausedLine,
  runFigures,
  waitingLine,
} from './job-view.ts';
import { JOB_GROUP_MARKERS } from './jobs-view.ts';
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
  run?: JobRunItem | undefined;
  now?: Date | undefined;
  renderLink?: RenderLink | undefined;
}

function LifeOfTheJob({
  job,
  runs,
  run,
}: {
  job: Job;
  runs: readonly JobRunItem[];
  run: JobRunItem | undefined;
}): ReactElement {
  const steps = lifeSteps(job, runs, run);
  const current = currentStep(steps);
  return (
    <ol className="fd-job-life" aria-label={LIFE_OF_THE_JOB}>
      {steps.map((step, index) => (
        <li
          key={step.label}
          className="fd-job-life-step"
          data-step={step.label.toLowerCase()}
          data-done={step.at !== null}
          aria-current={index === current ? 'step' : undefined}
        >
          <strong className="fd-job-life-label">
            {step.at !== null && (
              <GroupMarkerDot marker={STEP_MARKERS[step.label]} />
            )}
            {step.label}
          </strong>
          {step.at === null ? (
            <span className="fd-job-life-time">{step.text}</span>
          ) : (
            <time className="fd-job-life-time" dateTime={step.at}>
              {step.text}
            </time>
          )}
        </li>
      ))}
    </ol>
  );
}

const STEP_MARKERS: Record<LifeStep['label'], GroupMarker> = {
  Queued: JOB_GROUP_MARKERS.queued,
  Running: JOB_GROUP_MARKERS.running,
  Ended: JOB_GROUP_MARKERS.ended,
};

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
      <LifeOfTheJob job={job} runs={runs} run={run} />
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
