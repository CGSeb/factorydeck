import { Fragment, type ReactElement, useState } from 'react';
import { type RenderLink, renderAnchor } from './link.ts';
import {
  SerenityReportDialog,
  type TimelineReport,
} from './SerenityReportDialog.tsx';
import { TokenAmount } from './TokenAmount.tsx';
import type { TokenCounts } from './token-amount.ts';
import './work.css';

export interface TimelineThread {
  id: string;
  title: string;
  href: string;
  date: string;
  counts: TokenCounts;
  costUsd: number | null;
  unknownPriceCalls?: number;
}

export interface TimelineStep {
  id: string;
  role: string;
  color: string;
  title: string;
  detail: string;
  counts: TokenCounts;
  costUsd: number | null;
  unknownPriceCalls?: number;
  threads: TimelineThread[];
  live?: boolean;
  share?: boolean;
}

export interface TimelineMilestone {
  id: string;
  afterStep: string | null;
  tone: 'success' | 'warning';
  title: string;
  detail: string;
  link?: { href: string; text: string };
  report?: TimelineReport;
}

export interface IssueTimelineProps {
  steps: TimelineStep[];
  milestones?: TimelineMilestone[];
  renderLink?: RenderLink;
}

function Milestone({
  milestone,
  onDetails,
}: {
  milestone: TimelineMilestone;
  onDetails: (key: string) => void;
}): ReactElement {
  const { report } = milestone;
  return (
    <li className="fd-timeline-milestone" data-tone={milestone.tone}>
      <span aria-hidden="true" className="fd-timeline-milestone-marker" />
      <div className="fd-timeline-milestone-box">
        <span className="fd-timeline-milestone-title">{milestone.title}</span>
        <p className="fd-timeline-detail">
          {milestone.detail}
          {milestone.link === undefined ? null : (
            <>
              {' · '}
              <a href={milestone.link.href} target="_blank" rel="noreferrer">
                {milestone.link.text}
              </a>
            </>
          )}
          {report === undefined ? null : (
            <>
              {' · '}
              <button
                type="button"
                className="fd-timeline-details"
                aria-label={`Details of the serenity report of ${report.dateTime}`}
                onClick={() => {
                  onDetails(report.key);
                }}
              >
                Details
              </button>
            </>
          )}
        </p>
      </div>
    </li>
  );
}

function milestonesAfter(
  milestones: TimelineMilestone[],
  step: string | null,
  onDetails: (key: string) => void,
): ReactElement[] {
  return milestones
    .filter((milestone) => milestone.afterStep === step)
    .map((milestone) => (
      <Milestone
        key={milestone.id}
        milestone={milestone}
        onDetails={onDetails}
      />
    ));
}

function Thread({
  thread,
  renderLink,
}: {
  thread: TimelineThread;
  renderLink: RenderLink;
}): ReactElement {
  return (
    <li className="fd-timeline-thread">
      {renderLink({
        href: thread.href,
        className: 'fd-thread-link',
        children: thread.title,
      })}
      <span className="fd-thread-date">{thread.date}</span>
      <TokenAmount
        counts={thread.counts}
        costUsd={thread.costUsd}
        unknownPriceCalls={thread.unknownPriceCalls ?? 0}
      />
    </li>
  );
}

function Step({
  step,
  renderLink,
}: {
  step: TimelineStep;
  renderLink: RenderLink;
}): ReactElement {
  return (
    <li
      className="fd-timeline-step"
      data-role={step.role}
      data-share={step.share === true ? true : undefined}
    >
      <span
        aria-hidden="true"
        className={
          step.live === true
            ? 'fd-timeline-marker fd-pulse'
            : 'fd-timeline-marker'
        }
        style={{ background: step.color }}
      />
      <div className="fd-timeline-body">
        <span className="fd-timeline-title">{step.title}</span>
        <p className="fd-timeline-detail">{step.detail}</p>
        {step.threads.length > 0 ? (
          <ul className="fd-timeline-threads">
            {step.threads.map((thread) => (
              <Thread key={thread.id} thread={thread} renderLink={renderLink} />
            ))}
          </ul>
        ) : null}
      </div>
      <span className="fd-timeline-amount">
        <TokenAmount
          counts={step.counts}
          costUsd={step.costUsd}
          unknownPriceCalls={step.unknownPriceCalls ?? 0}
          size="strong"
        />
      </span>
    </li>
  );
}

function useOpenReport(milestones: TimelineMilestone[]): {
  open: TimelineReport | undefined;
  setOpenKey: (key: string | null) => void;
} {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const open =
    openKey === null
      ? undefined
      : milestones.find((milestone) => milestone.report?.key === openKey)
          ?.report;
  if (openKey !== null && open === undefined) setOpenKey(null);
  return { open, setOpenKey };
}

export function IssueTimeline({
  steps,
  milestones = [],
  renderLink = renderAnchor,
}: IssueTimelineProps): ReactElement {
  const { open, setOpenKey } = useOpenReport(milestones);
  return (
    <>
      <ol className="fd-timeline">
        {milestonesAfter(milestones, null, setOpenKey)}
        {steps.map((step) => (
          <Fragment key={step.id}>
            <Step step={step} renderLink={renderLink} />
            {milestonesAfter(milestones, step.id, setOpenKey)}
          </Fragment>
        ))}
      </ol>
      {open === undefined ? null : (
        <SerenityReportDialog
          report={open}
          onClose={() => {
            setOpenKey(null);
          }}
        />
      )}
    </>
  );
}
