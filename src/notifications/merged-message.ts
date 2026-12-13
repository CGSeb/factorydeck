import { cutHead } from '../frictions/log-texts.ts';
import type { IssueKind } from '../git-host/kind.ts';
import type { MergedIssueStage } from '../git-host/outcome.ts';
import type { GitHostName } from '../git-host/types.ts';
import { displayReference } from '../issues/reference.ts';
import { MAX_DATA_BYTES, MAX_LINE, MAX_TITLE } from './message.ts';
import type { Message, MessageLink } from './types.ts';

export interface MergedIssue {
  reference: string;
  title: string;
  kind: IssueKind;
}

export interface MergedFact {
  gitHost: GitHostName;
  slug: string;
  request: { number: number; title: string; url: string };
  issues: readonly MergedIssue[];
  stage: MergedIssueStage;
}

const LISTED_ISSUES = 3;
const DATA_ISSUES = 20;

const STAGE_LINES: Record<MergedIssueStage, string> = {
  merged: 'Merged without a person',
  'merged-after-person': 'Merged after a person',
  'merged-by-person': 'Merged by a person',
};

export function cutTo(text: string, max: number): string {
  return text.length > max ? cutHead(text, max - 1) : text;
}

function isWebUrl(url: string): boolean {
  if (!URL.canParse(url)) return false;
  const { protocol } = new URL(url);
  return protocol === 'http:' || protocol === 'https:';
}

function requestName(gitHost: GitHostName, number: number): string {
  return gitHost === 'gitlab'
    ? `Merge request !${String(number)}`
    : `Pull request #${String(number)}`;
}

function issuePath(slug: string, issue: MergedIssue): string {
  const page = issue.kind === 'bug' ? 'bugs' : 'features';
  return `/${page}/${encodeURIComponent(issue.reference)}?project=${encodeURIComponent(slug)}`;
}

function linesOf(fact: MergedFact): string[] {
  const listed = fact.issues
    .slice(0, LISTED_ISSUES)
    .map((issue) =>
      cutTo(
        `Closes ${displayReference(issue.reference)} ${issue.title}`,
        MAX_LINE,
      ),
    );
  const more = fact.issues.length - listed.length;
  return [
    ...listed,
    ...(more > 0 ? [`and ${String(more)} more`] : []),
    STAGE_LINES[fact.stage],
  ];
}

function linksOf(fact: MergedFact): MessageLink[] {
  const [first] = fact.issues;
  const links: MessageLink[] = [];
  if (first !== undefined) {
    links.push({
      label: `Open ${displayReference(first.reference)}`,
      path: issuePath(fact.slug, first),
    });
  }
  if (isWebUrl(fact.request.url)) {
    links.push({
      label:
        fact.gitHost === 'gitlab'
          ? 'Open the merge request'
          : 'Open the pull request',
      url: fact.request.url,
    });
  }
  return links;
}

function dataBytes(data: Record<string, unknown>): number {
  return Buffer.byteLength(JSON.stringify(data), 'utf8');
}

function dataOf(fact: MergedFact): Record<string, unknown> {
  const issues = fact.issues.slice(0, DATA_ISSUES).map((issue) => ({
    reference: issue.reference,
    title: cutTo(issue.title, MAX_TITLE),
  }));
  const data = {
    request: {
      number: fact.request.number,
      title: cutTo(fact.request.title, MAX_TITLE),
      url: fact.request.url,
    },
    issues,
    issueCount: fact.issues.length,
    stage: fact.stage,
  };
  while (issues.length > 0 && dataBytes(data) > MAX_DATA_BYTES) issues.pop();
  return data;
}

export function mergedMessage(fact: MergedFact): Message {
  return {
    title: cutTo(
      `Merged · ${requestName(fact.gitHost, fact.request.number)} ${fact.request.title}`,
      MAX_TITLE,
    ),
    lines: linesOf(fact),
    links: linksOf(fact),
    data: dataOf(fact),
  };
}

export function mergedKey(number: number, mergedAt: Date): string {
  return `merged:${String(number)}:${mergedAt.toISOString()}`;
}
