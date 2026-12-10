import { type ReactElement, type RefObject, useId, useRef } from 'react';
import { linkTarget } from '../markdown.ts';
import { useDialogFocus } from './dialog-focus.ts';
import { Markdown } from './Markdown.tsx';
import './controls.css';
import './layout.css';
import './work.css';

export const REPORT_BLOCK_LEVEL = 2;
export const OPEN_THE_COMMENT = 'Open the comment ↗';
const STOPS = 'a[href], button:not(:disabled), [tabindex="0"]';

export interface TimelineReport {
  key: string;
  title: string;
  dateTime: string;
  verdict: string;
  request: { href: string; text: string };
  body: string;
  commentUrl: string | null;
}

export interface SerenityReportDialogProps {
  report: TimelineReport;
  onClose: () => void;
}

function ReportActions({
  close,
  onClose,
  commentUrl,
}: {
  close: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  commentUrl: string | null;
}): ReactElement {
  return (
    <div className="fd-dialog-actions">
      <button
        type="button"
        ref={close}
        className="fd-control fd-dialog-button"
        onClick={onClose}
      >
        Close
      </button>
      {commentUrl === null ? null : (
        <a
          className="fd-control fd-dialog-button fd-report-dialog-open"
          href={commentUrl}
          target="_blank"
          rel="noreferrer"
        >
          {OPEN_THE_COMMENT}
        </a>
      )}
    </div>
  );
}

export function SerenityReportDialog({
  report,
  onClose,
}: SerenityReportDialogProps): ReactElement {
  const titleId = useId();
  const textId = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const close = useDialogFocus(onClose, dialog, true, STOPS);
  const commentUrl =
    report.commentUrl === null ? null : linkTarget(report.commentUrl);
  return (
    <div
      className="fd-dialog-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialog}
        className="fd-dialog fd-report-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={textId}
      >
        <h2 id={titleId} className="fd-dialog-title">
          {report.title}
        </h2>
        <p id={textId} className="fd-dialog-text">
          <a href={report.request.href} target="_blank" rel="noreferrer">
            {report.request.text}
          </a>
          {` · ${report.dateTime} · ${report.verdict}`}
        </p>
        <div
          className="fd-report-dialog-body"
          role="region"
          aria-label="Comment"
          tabIndex={0}
        >
          <Markdown source={report.body} blockLevel={REPORT_BLOCK_LEVEL} />
        </div>
        <ReportActions
          close={close}
          onClose={onClose}
          commentUrl={commentUrl}
        />
      </div>
    </div>
  );
}
