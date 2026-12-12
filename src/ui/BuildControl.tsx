import { columnClass } from './components/grouped-columns.ts';
import { type ReactElement, useEffect, useRef } from 'react';
import { Link } from 'react-router';
import type { IssueJob } from '../runners/job-types.ts';
import type { BuildKey } from './build-api.ts';
import { type WaitingOn, startsOnceText } from './components/waiting-on.ts';
import {
  type IssueAction,
  actionLabel,
  actionText,
  jobBadge,
  jobBadgeLabel,
  jobRunning,
} from './issue-build.ts';
import { OPEN_ITS_JOB, QUEUING } from './job-view.ts';
import { jobPath } from './jobs-view.ts';
import type { Builds } from './use-builds.ts';
import { ButtonLabel } from './components/ButtonLabel.tsx';
import { LiveDot } from './components/LiveDot.tsx';
import './build-control.css';

export type BuildVariant = 'page' | 'card';

export interface BuildControlProps {
  issue: BuildKey;
  job: IssueJob | null;
  action: IssueAction | null;
  waiting?: WaitingOn | null | undefined;
  builds: Builds;
  variant: BuildVariant;
}

export function shownJob(
  builds: Builds,
  issue: BuildKey,
  job: IssueJob | null,
): IssueJob | null {
  const view = builds.viewOf(issue);
  return view?.state === 'queued' ? view.job : job;
}

function useBuildFocus() {
  const link = useRef<HTMLAnchorElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const focus = useRef<'link' | 'button' | null>(null);
  const buttonFocused = useRef(false);
  useEffect(() => {
    if (buttonFocused.current && button.current === null) {
      buttonFocused.current = false;
      const active = document.activeElement;
      if (
        link.current !== null &&
        (active === null || active === document.body)
      ) {
        focus.current = 'link';
      }
    }
    const target = focus.current === 'link' ? link.current : button.current;
    if (focus.current === null || target === null) return;
    if (target instanceof HTMLButtonElement && target.disabled) return;
    focus.current = null;
    target.focus();
  });
  return { link, button, focus, buttonFocused };
}

function BuildLabel({
  action,
  queuing,
}: {
  action: IssueAction;
  queuing: boolean;
}): ReactElement {
  return (
    <ButtonLabel
      label={actionText(action)}
      waitingLabel={QUEUING}
      waiting={queuing}
    />
  );
}

export function BuildControl({
  issue,
  job,
  action,
  waiting = null,
  builds,
  variant,
}: BuildControlProps): ReactElement | null {
  const { link, button, focus, buttonFocused } = useBuildFocus();
  const view = builds.viewOf(issue);
  const shown = shownJob(builds, issue, job);
  if (shown !== null) {
    const { label, tone } = jobBadge(shown);
    return (
      <Link
        ref={link}
        to={jobPath(shown.id)}
        className="fd-build"
        data-variant={variant}
        data-tone={tone}
        aria-label={
          variant === 'card' ? jobBadgeLabel(shown, issue.reference) : undefined
        }
      >
        {jobRunning(shown) && <LiveDot />}
        {label}
      </Link>
    );
  }
  if (action === null || !builds.can) return null;
  const queuing = view?.state === 'queuing';
  return (
    <button
      ref={button}
      type="button"
      className="fd-build fd-control"
      data-variant={variant}
      disabled={queuing}
      title={queuing || waiting === null ? undefined : startsOnceText(waiting)}
      aria-label={
        variant === 'card' ? actionLabel(action, issue.reference) : undefined
      }
      onFocus={() => {
        buttonFocused.current = true;
      }}
      onBlur={(event) => {
        if (event.relatedTarget !== null) buttonFocused.current = false;
      }}
      onClick={() => {
        if (queuing) return;
        void builds.start(issue, (outcome) => {
          focus.current = outcome.status === 'queued' ? 'link' : 'button';
        });
      }}
    >
      <BuildLabel action={action} queuing={queuing} />
    </button>
  );
}

export function BuildMessage({
  issue,
  builds,
  variant,
}: {
  issue: BuildKey;
  builds: Builds;
  variant: BuildVariant;
}): ReactElement | null {
  const view = builds.viewOf(issue);
  if (view?.state !== 'refused') return null;
  const Tag = variant === 'card' ? 'p' : 'span';
  return (
    <Tag className="fd-build-message" data-variant={variant} role="alert">
      <span key={view.message} className="fd-answer">
        {view.message}
        {view.jobId === undefined ? null : (
          <>
            {' '}
            <Link to={jobPath(view.jobId)}>{OPEN_ITS_JOB}</Link>
          </>
        )}
      </span>
    </Tag>
  );
}

export function BuildCell({
  issue,
  job,
  action,
  waiting = null,
  builds,
}: Omit<BuildControlProps, 'variant'>): ReactElement {
  return (
    <td className={`${columnClass('job')} fd-build-cell`}>
      <BuildControl
        issue={issue}
        job={job}
        action={action}
        waiting={waiting}
        builds={builds}
        variant="card"
      />
      <BuildMessage issue={issue} builds={builds} variant="card" />
    </td>
  );
}
