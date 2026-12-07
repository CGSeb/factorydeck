import { displayReference } from '../issues/reference.ts';
import type { WaitReason, WaitingList } from '../stats/types.ts';
import { projectColors } from './design/palette.ts';
import { featurePath } from './features-api.ts';
import { MISSING, formatElapsed } from './format.ts';
import type { SkillFilters } from './skills-api.ts';

export const NEEDS_PERSON_ROWS = 10;
export const ANSWER_LINK = 'Answer';
export const QUESTIONS_HASH = '#questions';
export const REVIEW_LINK = 'Review';
export const PULL_REQUEST_HASH = '#pull-request';

export const WAIT_REASON_LABELS: Record<WaitReason, string> = {
  blocked: 'Blocked',
  'spec-question': 'Spec question',
  'below-threshold': 'Below threshold',
  'gates-failed': 'Gates failed',
};

export interface NeedsPersonReason {
  label: string;
  link: { text: string; href: string } | null;
}

export interface NeedsPersonRow {
  project: string;
  projectName: string;
  projectColor: string;
  reference: string;
  label: string;
  href: string;
  reasons: NeedsPersonReason[];
  since: string | null;
  wait: string;
}

export function reasonLabel(
  reason: WaitReason,
  score: number | undefined,
): string {
  const label = WAIT_REASON_LABELS[reason];
  return reason === 'below-threshold' && score !== undefined
    ? `${label} (${String(score)})`
    : label;
}

function reasonLink(
  reason: WaitReason,
  href: string,
): NeedsPersonReason['link'] {
  if (reason === 'spec-question') {
    return { text: ANSWER_LINK, href: `${href}${QUESTIONS_HASH}` };
  }
  return reason === 'below-threshold' || reason === 'gates-failed'
    ? { text: REVIEW_LINK, href: `${href}${PULL_REQUEST_HASH}` }
    : null;
}

export function waitText(since: string | null, now: Date): string {
  return since === null
    ? MISSING
    : formatElapsed(now.getTime() - new Date(since).getTime());
}

export function needsPersonRows(
  list: WaitingList,
  filters: Pick<SkillFilters, 'period'>,
  now: Date,
): NeedsPersonRow[] {
  const colors = projectColors(list.projects.map(({ project }) => project));
  return list.issues.map((issue) => {
    const href = featurePath(issue, filters);
    return {
      project: issue.project,
      projectName: issue.projectName,
      projectColor: colors.get(issue.project) ?? 'var(--fd-muted)',
      reference: issue.reference,
      label:
        issue.title.trim() === ''
          ? displayReference(issue.reference)
          : `${displayReference(issue.reference)} ${issue.title}`,
      href,
      reasons: issue.reasons.map((reason) => ({
        label: reasonLabel(reason, issue.score),
        link: reasonLink(reason, href),
      })),
      since: issue.since,
      wait: waitText(issue.since, now),
    };
  });
}
