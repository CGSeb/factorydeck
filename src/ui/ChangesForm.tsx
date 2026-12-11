import { type ReactElement, type RefObject, useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { OPEN_ITS_JOB } from './job-view.ts';
import { jobPath } from './jobs-view.ts';
import {
  CANCEL,
  CHANGES_POSTED,
  OPEN_THE_JOB,
  SEE_YOUR_COMMENT,
  SEND,
  SENDING,
  WHAT_SHOULD_CHANGE,
} from './pull-request-view.ts';
import type { ChangesRefusal, PullRequest } from './use-pull-request.ts';
import { useGrowing } from './use-questions-block.ts';
import { ButtonLabel } from './components/ButtonLabel.tsx';
import { Answer } from './components/Answer.tsx';
import './pull-request-block.css';

function Refusal({ refusal }: { refusal: ChangesRefusal }): ReactElement {
  return (
    <>
      {refusal.message}
      {refusal.jobId === undefined ? null : (
        <>
          {' '}
          <Link to={jobPath(refusal.jobId)}>{OPEN_ITS_JOB}</Link>
        </>
      )}
      {refusal.commentUrl === undefined ? null : (
        <>
          {' '}
          <a href={refusal.commentUrl} target="_blank" rel="noreferrer">
            {SEE_YOUR_COMMENT}
          </a>
        </>
      )}
    </>
  );
}

function useAreaFocus(
  area: RefObject<HTMLTextAreaElement | null>,
  sending: boolean,
): void {
  const wasSending = useRef(false);
  useEffect(() => {
    area.current?.focus();
  }, [area]);
  useEffect(() => {
    if (wasSending.current && !sending) area.current?.focus();
    wasSending.current = sending;
  }, [area, sending]);
}

export function ChangesForm({
  pullRequest,
  areaId,
}: {
  pullRequest: PullRequest;
  areaId: string;
}): ReactElement {
  const { text, sending, refusal } = pullRequest;
  const area = useGrowing(text);
  useAreaFocus(area, sending);
  return (
    <form
      className="fd-pr-form"
      onSubmit={(event) => {
        event.preventDefault();
        pullRequest.send();
      }}
    >
      <label htmlFor={areaId}>{WHAT_SHOULD_CHANGE}</label>
      <textarea
        ref={area}
        id={areaId}
        className="fd-pr-area"
        rows={8}
        value={text}
        disabled={sending}
        onChange={(event) => {
          pullRequest.setText(event.currentTarget.value);
        }}
      />
      <div className="fd-pr-actions">
        <button
          type="submit"
          className="fd-control fd-pr-primary"
          disabled={sending || text.trim() === ''}
        >
          <ButtonLabel label={SEND} waitingLabel={SENDING} waiting={sending} />
        </button>
        <button
          type="button"
          className="fd-control fd-pr-secondary"
          disabled={sending}
          onClick={pullRequest.closeAsk}
        >
          {CANCEL}
        </button>
      </div>
      <Answer className="fd-pr-error" text={refusal?.message}>
        {refusal === null ? null : <Refusal refusal={refusal} />}
      </Answer>
    </form>
  );
}

export function ChangesPosted({ jobId }: { jobId: number }): ReactElement {
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    link.current?.focus();
  }, []);
  return (
    <>
      {CHANGES_POSTED}{' '}
      <Link ref={link} to={jobPath(jobId)}>
        {OPEN_THE_JOB}
      </Link>
    </>
  );
}
