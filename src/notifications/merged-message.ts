import type { MergedIssueStage } from '../git-host/outcome.ts';
import type { GitHostName } from '../git-host/types.ts';
import { displayReference } from '../issues/reference.ts';
import { cutTo, MAX_TITLE } from './message.ts';
import {
  type ClosedIssue,
  type NamedRequest,
  closesLines,
  isWebUrl,
  issuePath,
  requestData,
  requestName,
} from './request-message.ts';
import type { Message, MessageLink } from './types.ts';

export type MergedIssue = ClosedIssue;

export interface MergedFact {
  gitHost: GitHostName;
  slug: string;
  request: NamedRequest;
  issues: readonly MergedIssue[];
  stage: MergedIssueStage;
}

const STAGE_LINES: Record<MergedIssueStage, string> = {
  merged: 'Merged without a person',
  'merged-after-person': 'Merged after a person',
  'merged-by-person': 'Merged by a person',
};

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

export function mergedMessage(fact: MergedFact): Message {
  return {
    title: cutTo(
      `Merged · ${requestName(fact.gitHost, fact.request.number)} ${fact.request.title}`,
      MAX_TITLE,
    ),
    lines: [...closesLines(fact.issues), STAGE_LINES[fact.stage]],
    links: linksOf(fact),
    data: requestData(fact.request, fact.issues, { stage: fact.stage }),
  };
}

export function mergedKey(number: number, mergedAt: Date): string {
  return `merged:${String(number)}:${mergedAt.toISOString()}`;
}
