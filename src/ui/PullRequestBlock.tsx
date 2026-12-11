import { type ReactElement, useId, useRef } from 'react';
import type { IssueJob } from '../runners/job-types.ts';
import { Answer } from './components/Answer.tsx';
import { Dialog } from './components/Dialog.tsx';
import { Panel } from './components/Panel.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { ChangesForm, ChangesPosted } from './ChangesForm.tsx';
import type { LivePullRequestView } from './pull-request-api.ts';
import {
  ASK_FOR_CHANGES,
  CANCEL,
  CHECKS_TEXT,
  CONFLICTS,
  LOADING_PULL_REQUEST,
  MERGE,
  MERGED,
  MERGE_DELETES_BRANCH,
  MERGE_METHOD_TEXT,
  MERGING,
  NO_LONGER_OPEN,
  PULL_REQUEST_HEADING,
  PULL_REQUEST_ID,
  READ_FAILED,
  RELOAD,
  changesBlocker,
  mergeBlocker,
  mergeTitle,
} from './pull-request-view.ts';
import type { PullRequest } from './use-pull-request.ts';
import { useHashScroll } from './use-questions-block.ts';
import './pull-request-block.css';

export interface PullRequestBlockProps {
  pullRequest: PullRequest;
  job: IssueJob | null;
}

function ReloadButton({ onClick }: { onClick: () => void }): ReactElement {
  return (
    <button
      type="button"
      className="fd-control fd-pr-secondary"
      onClick={onClick}
    >
      {RELOAD}
    </button>
  );
}

function Heading({
  pullRequest,
}: {
  pullRequest: LivePullRequestView;
}): ReactElement {
  return (
    <p className="fd-pr-title">
      <a href={pullRequest.url} target="_blank" rel="noreferrer">
        #{pullRequest.number} {pullRequest.title} ↗
      </a>
    </p>
  );
}

function Status({
  pullRequest,
}: {
  pullRequest: LivePullRequestView;
}): ReactElement {
  const checks = CHECKS_TEXT[pullRequest.checks];
  return (
    <p className="fd-pr-status">
      <span className="fd-pr-tone" data-tone={checks.tone}>
        {checks.text}
      </span>
      {pullRequest.mergeable === false ? (
        <span className="fd-pr-tone" data-tone="danger">
          {CONFLICTS}
        </span>
      ) : null}
    </p>
  );
}

function Message({ pullRequest }: { pullRequest: PullRequest }): ReactElement {
  const { merged, mergeRefusal, posted } = pullRequest;
  const shown =
    merged || mergeRefusal !== null || posted !== null
      ? [merged, mergeRefusal?.message, posted?.jobId].join('|')
      : undefined;
  return (
    <Answer className="fd-pr-message" role="status" text={shown}>
      {shown === undefined ? undefined : (
        <>
          {merged ? MERGED : null}
          {mergeRefusal === null ? null : (
            <>
              <span data-tone="danger">{mergeRefusal.message}</span>
              {mergeRefusal.reload ? (
                <>
                  {' '}
                  <ReloadButton onClick={pullRequest.reread} />
                </>
              ) : null}
            </>
          )}
          {posted === null ? null : <ChangesPosted jobId={posted.jobId} />}
        </>
      )}
    </Answer>
  );
}

function MergeDialog({
  pullRequest,
  live,
}: {
  pullRequest: PullRequest;
  live: LivePullRequestView;
}): ReactElement {
  return (
    <Dialog
      title={mergeTitle(live.number)}
      titleTooltip={MERGE_METHOD_TEXT[live.mergeMethod]}
      text={MERGE_DELETES_BRANCH}
      cancelLabel={CANCEL}
      onCancel={pullRequest.cancelMerge}
      danger={{
        label: MERGE,
        waitingLabel: MERGING,
        waiting: pullRequest.merging,
        onClick: pullRequest.confirmMerge,
        disabled: pullRequest.merging,
      }}
    />
  );
}

function Actions({
  pullRequest,
  live,
  job,
}: {
  pullRequest: PullRequest;
  live: LivePullRequestView;
  job: IssueJob | null;
}): ReactElement {
  const reasonId = useId();
  const areaId = useId();
  const busy = pullRequest.merging || pullRequest.sending;
  const mergeReason = mergeBlocker(live, job);
  const askReason = changesBlocker(job);
  const reasons = [
    ...new Set([mergeReason, askReason].filter((reason) => reason !== null)),
  ];
  return (
    <>
      <div className="fd-pr-actions">
        <button
          type="button"
          className="fd-control fd-pr-primary"
          title={MERGE_METHOD_TEXT[live.mergeMethod]}
          disabled={busy || mergeReason !== null}
          aria-describedby={mergeReason === null ? undefined : reasonId}
          onClick={pullRequest.openMerge}
        >
          {MERGE}
        </button>
        <button
          type="button"
          className="fd-control fd-pr-secondary"
          disabled={busy || askReason !== null}
          aria-describedby={askReason === null ? undefined : reasonId}
          aria-expanded={pullRequest.asking}
          onClick={() => {
            if (pullRequest.asking) document.getElementById(areaId)?.focus();
            else pullRequest.openAsk();
          }}
        >
          {ASK_FOR_CHANGES}
        </button>
      </div>
      {reasons.length === 0 ? null : (
        <p id={reasonId} className="fd-pr-reason">
          {reasons.join(' ')}
        </p>
      )}
      {pullRequest.asking ? (
        <ChangesForm pullRequest={pullRequest} areaId={areaId} />
      ) : null}
      {pullRequest.confirming ? (
        <MergeDialog pullRequest={pullRequest} live={live} />
      ) : null}
    </>
  );
}

function Live({
  pullRequest,
  live,
  job,
}: {
  pullRequest: PullRequest;
  live: LivePullRequestView;
  job: IssueJob | null;
}): ReactElement {
  return (
    <>
      <Heading pullRequest={live} />
      {pullRequest.merged ? null : (
        <>
          <Status pullRequest={live} />
          <Actions pullRequest={pullRequest} live={live} job={job} />
        </>
      )}
      <Message pullRequest={pullRequest} />
    </>
  );
}

function Content({ pullRequest, job }: PullRequestBlockProps): ReactElement {
  const { view } = pullRequest;
  if (view.state === 'loading') {
    return <StatusLine>{LOADING_PULL_REQUEST}</StatusLine>;
  }
  if (view.state === 'failed') {
    return (
      <p className="fd-pr-failed">
        {READ_FAILED} {view.message}{' '}
        <ReloadButton onClick={pullRequest.reread} />
      </p>
    );
  }
  if (view.state === 'missing' || view.pullRequest === null) {
    return (
      <>
        <p className="fd-pr-gone">{NO_LONGER_OPEN}</p>
        <Message pullRequest={pullRequest} />
      </>
    );
  }
  return <Live pullRequest={pullRequest} live={view.pullRequest} job={job} />;
}

export function PullRequestBlock(props: PullRequestBlockProps): ReactElement {
  const block = useRef<HTMLDivElement>(null);
  useHashScroll(
    block,
    props.pullRequest.scrollOnce,
    props.pullRequest.view.state !== 'loading',
    PULL_REQUEST_ID,
  );
  return (
    <div ref={block} id={PULL_REQUEST_ID} className="fd-pull-request">
      <Panel heading={PULL_REQUEST_HEADING}>
        <Content {...props} />
      </Panel>
    </div>
  );
}

export function PullRequestSlot(
  props: PullRequestBlockProps,
): ReactElement | null {
  return props.pullRequest.shown ? <PullRequestBlock {...props} /> : null;
}
