import { columnClass } from './components/grouped-columns.ts';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';
import { displayReference } from '../issues/reference.ts';
import { FailedJobsBadge } from './components/FailedJobsBadge.tsx';
import { FigureText } from './components/FigureText.tsx';
import { shownFailedJobs } from './components/failed-jobs.ts';
import { featurePath } from './features-api.ts';
import { renderRouterLink } from './Layout.tsx';
import type { SkillFilters } from './skills-api.ts';
import type { BugGroup, BugRow } from '../bugs/types.ts';
import { ageText } from './bugs-view.ts';
import './bugs-page.css';

export interface BugAgeCellProps {
  row: BugRow;
  group: BugGroup;
  now: Date;
  share: number | null;
}

export function BugAgeCell({
  row,
  group,
  now,
  share,
}: BugAgeCellProps): ReactElement {
  return (
    <td className={`${columnClass('age')} fd-bugs-age`}>
      <span className="fd-bugs-age-text">
        <FigureText text={ageText(row, group, now)} />
      </span>
      <span className="fd-bugs-age-bar" aria-hidden="true" data-group={group}>
        {share === null ? null : (
          <span
            style={{ width: `${String(Math.round(share * 1000) / 10)}%` }}
          />
        )}
      </span>
    </td>
  );
}

function BugFailedJobs({ row }: { row: BugRow }): ReactElement | null {
  const failed = shownFailedJobs(row);
  if (failed === 0) return null;
  return (
    <>
      {' '}
      <FailedJobsBadge
        count={failed}
        project={row.project}
        reference={row.reference}
        renderLink={renderRouterLink}
      />
    </>
  );
}

export function BugTitleCell({
  row,
  filters,
  children,
}: {
  row: BugRow;
  filters: SkillFilters;
  children?: ReactNode;
}): ReactElement {
  const shown = displayReference(row.reference);
  return (
    <th scope="row" className={columnClass('title')}>
      <Link
        className="fd-issue-link"
        to={featurePath({ ...row, kind: 'bug' }, filters)}
      >
        {row.title} <span className="fd-issue-number">({shown})</span>
        {row.version.number > 1 && (
          <>
            {' '}
            <span className="fd-bug-version" aria-hidden="true">
              v{row.version.number}
            </span>
            <span className="fd-visually-hidden">
              Version {row.version.number}
            </span>
          </>
        )}
      </Link>
      <BugFailedJobs row={row} />
      {children}
    </th>
  );
}
