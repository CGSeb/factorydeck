import type { IssueKind } from '../git-host/kind.ts';
import type { GitHostName } from '../git-host/types.ts';
import { displayReference } from '../issues/reference.ts';
import { cutTo, MAX_DATA_BYTES, MAX_LINE, MAX_TITLE } from './message.ts';

export interface ClosedIssue {
  reference: string;
  title: string;
  kind: IssueKind;
}

export interface NamedRequest {
  number: number;
  title: string;
  url: string;
}

const LISTED_ISSUES = 3;
const DATA_ISSUES = 20;

export function isWebUrl(url: string): boolean {
  if (!URL.canParse(url)) return false;
  const { protocol } = new URL(url);
  return protocol === 'http:' || protocol === 'https:';
}

export function requestName(gitHost: GitHostName, number: number): string {
  return gitHost === 'gitlab'
    ? `Merge request !${String(number)}`
    : `Pull request #${String(number)}`;
}

export function issuePath(slug: string, issue: ClosedIssue): string {
  const page = issue.kind === 'bug' ? 'bugs' : 'features';
  return `/${page}/${encodeURIComponent(issue.reference)}?project=${encodeURIComponent(slug)}`;
}

export function closesLines(issues: readonly ClosedIssue[]): string[] {
  const listed = issues
    .slice(0, LISTED_ISSUES)
    .map((issue) =>
      cutTo(
        `Closes ${displayReference(issue.reference)} ${issue.title}`,
        MAX_LINE,
      ),
    );
  const more = issues.length - listed.length;
  return [...listed, ...(more > 0 ? [`and ${String(more)} more`] : [])];
}

function dataBytes(data: Record<string, unknown>): number {
  return Buffer.byteLength(JSON.stringify(data), 'utf8');
}

export function requestData(
  request: NamedRequest,
  closed: readonly ClosedIssue[],
  fields: Record<string, unknown>,
): Record<string, unknown> {
  const issues = closed.slice(0, DATA_ISSUES).map((issue) => ({
    reference: issue.reference,
    title: cutTo(issue.title, MAX_TITLE),
  }));
  const data = {
    request: {
      number: request.number,
      title: cutTo(request.title, MAX_TITLE),
      url: request.url,
    },
    issues,
    issueCount: closed.length,
    ...fields,
  };
  while (issues.length > 0 && dataBytes(data) > MAX_DATA_BYTES) issues.pop();
  return data;
}
