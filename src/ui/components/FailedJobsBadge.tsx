import type { ReactElement } from 'react';
import {
  failedJobsPath,
  failedJobsSpokenText,
  failedJobsText,
} from './failed-jobs.ts';
import { pillStyle } from './label-styles.ts';
import { type RenderLink, renderAnchor } from './link.ts';
import './controls.css';

export function FailedJobsBadge({
  count,
  project,
  reference,
  renderLink = renderAnchor,
}: {
  count: number;
  project: string;
  reference: string;
  renderLink?: RenderLink;
}): ReactElement {
  return (
    <span
      className="fd-failed-jobs-badge"
      data-tone="danger"
      style={{ ...pillStyle('danger'), position: 'relative' }}
    >
      {renderLink({
        href: failedJobsPath(project),
        className: 'fd-failed-jobs-link',
        children: (
          <>
            <span aria-hidden="true">{failedJobsText(count)}</span>
            <span className="fd-visually-hidden">
              {failedJobsSpokenText(count, reference)}
            </span>
          </>
        ),
      })}
    </span>
  );
}
