import {
  type ReactElement,
  type RefObject,
  useEffect,
  useId,
  useRef,
} from 'react';
import { Link } from 'react-router';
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
import { ButtonLabel } from './components/ButtonLabel.tsx';
import './job-page.css';

export interface JobActionsProps {
  job: Job;
  busy: 'cancel' | 'rerun' | undefined;
  message: ActionMessage | undefined;
  confirming: boolean;
  onAsk: () => void;
  onRerun: () => void;
}

export function JobActions({
  job,
  busy,
  message,
  confirming,
  onAsk,
  onRerun,
}: JobActionsProps): ReactElement {
  const cancel = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);
  useEffect(() => {
    if (wasConfirming.current && !confirming) cancel.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);
  return (
    <div className="fd-job-actions">
      <div className="fd-job-buttons">
        {canCancel(job) && !confirming && (
          <button
            ref={cancel}
            type="button"
            className="fd-control fd-dialog-button fd-job-cancel"
            data-danger="true"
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
            <ButtonLabel
              label={RUN_AGAIN}
              waitingLabel={QUEUING}
              waiting={busy === 'rerun'}
            />
          </button>
        )}
      </div>
      {message !== undefined && (
        <p className="fd-dialog-message fd-job-message" role="alert">
          <span key={message.text} className="fd-answer">
            {message.text}
            {message.jobId !== undefined && (
              <>
                {' '}
                <Link to={jobPath(message.jobId)}>{OPEN_ITS_JOB}</Link>
              </>
            )}
          </span>
        </p>
      )}
    </div>
  );
}

function stayOpen(): void {}

function usePromptFocus(
  leave: () => void,
): RefObject<HTMLButtonElement | null> {
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    keep.current?.focus();
  }, []);
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape' && !event.defaultPrevented) leave();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [leave]);
  return keep;
}

export function CancelJobPrompt({
  busy,
  onKeep,
  onConfirm,
}: {
  busy: boolean;
  onKeep: () => void;
  onConfirm: () => void;
}): ReactElement {
  const titleId = useId();
  const textId = useId();
  const leave = busy ? stayOpen : onKeep;
  const keep = usePromptFocus(leave);
  return (
    <div
      role="alertdialog"
      className="fd-job-confirm"
      aria-labelledby={titleId}
      aria-describedby={textId}
    >
      <div className="fd-job-confirm-text">
        <p id={titleId} className="fd-job-confirm-title">
          {CANCEL_TITLE}
        </p>
        <p id={textId} className="fd-job-confirm-detail">
          {CANCEL_TEXT}
        </p>
      </div>
      <div className="fd-job-confirm-buttons">
        <button
          ref={keep}
          type="button"
          className="fd-control fd-job-confirm-keep"
          onClick={leave}
        >
          {KEEP_IT}
        </button>
        <button
          type="button"
          className="fd-control fd-job-confirm-go"
          disabled={busy}
          onClick={onConfirm}
        >
          <ButtonLabel
            label={CANCEL_JOB}
            waitingLabel={CANCELLING}
            waiting={busy}
          />
        </button>
      </div>
    </div>
  );
}
