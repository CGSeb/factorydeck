import type { ReactElement } from 'react';
import { type Tone, pillStyle } from './label-styles.ts';
import type { RenderLink } from './link.ts';

export const NO_JOB = 'None';

export interface SummaryJob {
  id: number;
  href: string;
  action: string;
  badge: { label: string; tone: Tone };
  time: { at: string; text: string; title: string };
}

export function IssueSummaryJobs({
  jobs,
  renderLink,
}: {
  jobs: readonly SummaryJob[];
  renderLink: RenderLink;
}): ReactElement | string {
  if (jobs.length === 0) return NO_JOB;
  return (
    <ul className="fd-summary-jobs">
      {jobs.map((job) => (
        <li key={job.id}>
          {renderLink({
            href: job.href,
            children: (
              <>
                <span className="fd-summary-job-part">
                  <span className="fd-summary-job-text">{job.action}</span>
                  {' ·'}
                </span>{' '}
                <span
                  data-tone={job.badge.tone}
                  style={pillStyle(job.badge.tone)}
                >
                  {job.badge.label}
                </span>{' '}
                <span className="fd-summary-job-part">
                  {'· '}
                  <time
                    className="fd-summary-job-text"
                    dateTime={job.time.at}
                    title={job.time.title}
                  >
                    {job.time.text}
                  </time>
                </span>
              </>
            ),
          })}
        </li>
      ))}
    </ul>
  );
}
