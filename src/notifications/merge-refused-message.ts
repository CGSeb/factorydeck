import type { GitHostName } from '../git-host/types.ts';
import { displayReference } from '../issues/reference.ts';
import { cutTo, MAX_LINE, MAX_TITLE } from './message.ts';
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

export type ScoreReason = 'below-threshold' | 'gates-failed';

export interface MergeRefusedFact {
  gitHost: GitHostName;
  slug: string;
  request: NamedRequest;
  issues: readonly ClosedIssue[];
  score: number;
  threshold: number;
  reasons: readonly ScoreReason[];
  reportUrl: string | null;
}

const REASON_TEXTS: Record<ScoreReason, string> = {
  'below-threshold': 'below threshold',
  'gates-failed': 'gates failed',
};

function serenityLine(fact: MergeRefusedFact): string {
  const reasons = fact.reasons.map((reason) => REASON_TEXTS[reason]);
  return cutTo(
    `Serenity ${String(fact.score)}/100 (threshold ${String(fact.threshold)}) · ${reasons.join(', ')}`,
    MAX_LINE,
  );
}

function linksOf(fact: MergeRefusedFact): MessageLink[] {
  const [first] = fact.issues;
  const links: MessageLink[] = [];
  if (first !== undefined) {
    links.push({
      label: `Review ${displayReference(first.reference)}`,
      path: `${issuePath(fact.slug, first)}#pull-request`,
    });
  }
  if (fact.reportUrl !== null && isWebUrl(fact.reportUrl)) {
    links.push({ label: 'Open the report', url: fact.reportUrl });
  }
  return links;
}

export function mergeRefusedMessage(fact: MergeRefusedFact): Message {
  return {
    title: cutTo(
      `Merge refused · ${requestName(fact.gitHost, fact.request.number)} ${fact.request.title}`,
      MAX_TITLE,
    ),
    lines: [serenityLine(fact), ...closesLines(fact.issues)],
    links: linksOf(fact),
    data: requestData(fact.request, fact.issues, {
      score: fact.score,
      threshold: fact.threshold,
      reasons: [...fact.reasons],
      reportUrl: fact.reportUrl,
    }),
  };
}

export function mergeRefusedKey(number: number, reportAt: Date): string {
  return `merge-refused:${String(number)}:${reportAt.toISOString()}`;
}
