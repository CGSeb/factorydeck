import { type ReactElement, useEffect, useId, useRef } from 'react';
import { Link } from 'react-router';
import type { IssueComment } from '../git-host/issue-host.ts';
import type { IssueKind } from '../git-host/kind.ts';
import type { FeatureDetail } from '../features/types.ts';
import type { IssueJob } from '../runners/job-types.ts';
import { Markdown } from './components/Markdown.tsx';
import { Panel } from './components/Panel.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { formatActivity, formatDateTime } from './format.ts';
import type { BuildKey } from './build-api.ts';
import { BuildControl } from './BuildControl.tsx';
import { OPEN_ITS_JOB } from './job-view.ts';
import { NO_BUILDS } from './use-builds.ts';
import { jobPath } from './jobs-view.ts';
import {
  BLOCK_LEVEL,
  COMMENT_LABEL,
  JOB_WORKING,
  LOADING_QUESTIONS,
  OPEN_THE_ISSUE,
  OPEN_THE_JOB,
  QUESTIONS_HEADING,
  QUESTIONS_ID,
  QUESTIONS_NOT_FOUND,
  READ_FAILED,
  SEE_YOUR_ANSWER,
  SENDING,
  TRY_AGAIN,
  YOUR_ANSWER,
  answerButtonText,
  commentLink,
  postedText,
} from './questions-view.ts';
import type { AnswerRefusal, Questions } from './use-questions.ts';
import { useGrowing, useHashScroll } from './use-questions-block.ts';
import { ButtonLabel } from './components/ButtonLabel.tsx';
import { Answer } from './components/Answer.tsx';
import './questions-block.css';

export interface QuestionsBlockProps {
  issue: BuildKey;
  questions: Questions;
  kind: IssueKind;
  issueUrl: string | null;
  job: IssueJob | null;
  now: Date;
}

function Meta({
  comment,
  link,
  now,
}: {
  comment: IssueComment;
  link: string | null;
  now: Date;
}): ReactElement {
  return (
    <p className="fd-questions-meta">
      <span>
        {comment.author === null ? null : `@${comment.author} · `}
        <time
          dateTime={comment.createdAt}
          title={formatDateTime(comment.createdAt)}
        >
          {formatActivity(comment.createdAt, now)}
        </time>
      </span>
      {link === null ? null : (
        <a href={comment.url} target="_blank" rel="noreferrer">
          {link}
        </a>
      )}
    </p>
  );
}

function Refusal({ refusal }: { refusal: AnswerRefusal }): ReactElement {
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
            {SEE_YOUR_ANSWER}
          </a>
        </>
      )}
    </>
  );
}

function AnswerForm({
  questions,
  kind,
}: {
  questions: Questions;
  kind: IssueKind;
}): ReactElement {
  const { text, sending, refusal } = questions;
  const label = answerButtonText(kind);
  const area = useGrowing(text);
  const button = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);
  const areaId = useId();
  useEffect(() => {
    if (!refocus.current || sending) return;
    refocus.current = false;
    button.current?.focus();
  });
  return (
    <form
      className="fd-questions-form"
      onSubmit={(event) => {
        event.preventDefault();
        questions.send((outcome) => {
          refocus.current = outcome.status === 'refused';
        });
      }}
    >
      <label htmlFor={areaId}>{YOUR_ANSWER}</label>
      <textarea
        ref={area}
        id={areaId}
        className="fd-questions-answer"
        rows={8}
        value={text}
        disabled={sending}
        onChange={(event) => {
          questions.setText(event.currentTarget.value);
        }}
      />
      <div className="fd-questions-actions">
        <button
          ref={button}
          type="submit"
          className="fd-control fd-questions-send"
          disabled={sending || text.trim() === ''}
        >
          <ButtonLabel label={label} waitingLabel={SENDING} waiting={sending} />
        </button>
      </div>
      <Answer className="fd-questions-error" text={refusal?.message}>
        {refusal === null ? null : <Refusal refusal={refusal} />}
      </Answer>
    </form>
  );
}

function Posted({
  questions,
  kind,
}: {
  questions: Questions;
  kind: IssueKind;
}): ReactElement | null {
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    link.current?.focus();
  }, []);
  const { posted } = questions;
  if (posted === null) return null;
  return (
    <div className="fd-questions-posted fd-answer" role="status">
      <p>
        {postedText(kind)}{' '}
        <Link ref={link} to={jobPath(posted.jobId)}>
          {OPEN_THE_JOB}
        </Link>
      </p>
      {posted.warning === undefined ? null : (
        <p className="fd-questions-warning">{posted.warning}</p>
      )}
    </div>
  );
}

function Answering({
  issue,
  questions,
  kind,
  job,
}: Omit<QuestionsBlockProps, 'issueUrl' | 'now'>): ReactElement {
  if (questions.posted !== null) {
    return <Posted questions={questions} kind={kind} />;
  }
  if (job !== null) {
    return (
      <p className="fd-questions-working">
        {JOB_WORKING}{' '}
        <BuildControl
          issue={issue}
          job={job}
          action={null}
          builds={NO_BUILDS}
          variant="page"
        />
      </p>
    );
  }
  return <AnswerForm questions={questions} kind={kind} />;
}

function Content({
  issue,
  questions,
  kind,
  issueUrl,
  job,
  now,
}: QuestionsBlockProps): ReactElement {
  const { view } = questions;
  if (view.state === 'loading') {
    return <StatusLine>{LOADING_QUESTIONS}</StatusLine>;
  }
  if (view.state === 'failed') {
    return (
      <p className="fd-questions-failed">
        {READ_FAILED} {view.message}{' '}
        <button
          type="button"
          className="fd-control fd-questions-retry"
          onClick={questions.retry}
        >
          {TRY_AGAIN}
        </button>
      </p>
    );
  }
  if (view.questions === null) {
    return (
      <p className="fd-questions-none">
        {QUESTIONS_NOT_FOUND}
        {issueUrl === null ? null : (
          <>
            {' '}
            <a href={issueUrl} target="_blank" rel="noreferrer">
              {OPEN_THE_ISSUE}
            </a>
          </>
        )}
      </p>
    );
  }
  return (
    <>
      <Meta comment={view.questions} link={commentLink(view)} now={now} />
      <div
        className="fd-questions-comment"
        role="region"
        aria-label={COMMENT_LABEL}
        tabIndex={0}
      >
        <Markdown source={view.questions.body} blockLevel={BLOCK_LEVEL} />
      </div>
      <Answering issue={issue} questions={questions} kind={kind} job={job} />
    </>
  );
}

export function QuestionsBlock(props: QuestionsBlockProps): ReactElement {
  const block = useRef<HTMLDivElement>(null);
  useHashScroll(
    block,
    props.questions.scrollOnce,
    props.questions.view.state !== 'loading',
  );
  return (
    <div ref={block} id={QUESTIONS_ID} className="fd-questions">
      <Panel heading={QUESTIONS_HEADING}>
        <Content {...props} />
      </Panel>
    </div>
  );
}

export function QuestionsSlot({
  feature,
  questions,
  kind,
  now,
}: {
  feature: FeatureDetail;
  questions: Questions;
  kind: IssueKind;
  now: Date;
}): ReactElement | null {
  if (!questions.shown) return null;
  return (
    <QuestionsBlock
      issue={{ project: feature.project, reference: feature.reference }}
      questions={questions}
      kind={kind}
      issueUrl={feature.issue.status === 'found' ? feature.issue.url : null}
      job={feature.job}
      now={now}
    />
  );
}
