import type { ReactElement } from 'react';
import { Link } from 'react-router';
import { Dialog } from './components/Dialog.tsx';
import type { Job } from './job-api.ts';
import type { ActionMessage } from './job-page-state.ts';
import {
  CANCEL,
  CANCELLING,
  CANCEL_JOB,
  CANCEL_TEXT,
  CANCEL_TITLE,
  KEEP_IT,
  OPEN_ITS_JOB,
  QUEUING,
  RUN_AGAIN,
  canCancel,
  isEnded,
} from './job-view.ts';
import { jobPath } from './jobs-view.ts';
import './job-page.css';

export interface JobActionsProps {
  job: Job;
  busy: 'cancel' | 'rerun' | undefined;
  message: ActionMessage | undefined;
  onAsk: () => void;
  onRerun: () => void;
}

export function JobActions({
  job,
  busy,
  message,
  onAsk,
  onRerun,
}: JobActionsProps): ReactElement {
  return (
    <div className="fd-job-actions">
      <div className="fd-job-buttons">
        {canCancel(job) && (
          <button
            type="button"
            className="fd-control fd-dialog-button"
            disabled={busy !== undefined}
            onClick={onAsk}
          >
            {CANCEL}
          </button>
        )}
        {isEnded(job) && (
          <button
            type="button"
            className="fd-control fd-dialog-button"
            disabled={busy !== undefined}
            onClick={onRerun}
          >
            {busy === 'rerun' ? QUEUING : RUN_AGAIN}
          </button>
        )}
      </div>
      {message !== undefined && (
        <p className="fd-dialog-message fd-job-message" role="alert">
          {message.text}
          {message.jobId !== undefined && (
            <>
              {' '}
              <Link to={jobPath(message.jobId)}>{OPEN_ITS_JOB}</Link>
            </>
          )}
        </p>
      )}
    </div>
  );
}

function stayOpen(): void {}

export function CancelJobDialog({
  busy,
  onKeep,
  onConfirm,
}: {
  busy: boolean;
  onKeep: () => void;
  onConfirm: () => void;
}): ReactElement {
  return (
    <Dialog
      title={CANCEL_TITLE}
      text={CANCEL_TEXT}
      cancelLabel={KEEP_IT}
      onCancel={busy ? stayOpen : onKeep}
      danger={{
        label: busy ? CANCELLING : CANCEL_JOB,
        onClick: onConfirm,
        disabled: busy,
      }}
    />
  );
}
