import type { ReactElement } from 'react';
import { Link } from 'react-router';
import type { IssueKind } from '../git-host/kind.ts';
import type { WorkItemIssue } from '../git-host/types.ts';
import { displayReference } from '../issues/reference.ts';
import { MISSING } from './format.ts';
import { type LinkScope, issueHref } from './session-links.ts';

export function IssueNumberLink({
  reference,
  issue,
  kind,
  project,
  scope,
}: {
  reference: string | null;
  issue: WorkItemIssue | null;
  kind: IssueKind | null;
  project: string;
  scope: Pick<LinkScope, 'period'>;
}): ReactElement {
  if (reference === null) return <>{MISSING}</>;
  return (
    <Link
      to={issueHref(reference, project, scope, kind)}
      title={issue?.status === 'found' ? issue.title : undefined}
    >
      {displayReference(reference)}
    </Link>
  );
}
