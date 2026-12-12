import type { WaitingList } from '../stats/types.ts';
import {
  type NeedsPersonRow,
  WAIT_REASON_LABELS,
  needsPersonRows,
} from './needs-person.ts';
import type { SkillFilters } from './skills-api.ts';

export const YOUR_MOVE_HEADING = 'Your move';
export const YOUR_MOVE_LIST = 'Issues waiting for a person';
export const RESUME_HINT = 'remove the label to resume';
export const REASON_SEPARATOR = ' · ';

export type YourMoveTone = 'danger' | 'warning';

export interface YourMoveLink {
  text: string;
  href: string;
}

export interface YourMoveCard {
  key: string;
  label: string;
  href: string;
  project: string;
  projectName: string;
  projectColor: string;
  reasons: string;
  tone: YourMoveTone;
  since: string | null;
  wait: string | null;
  links: YourMoveLink[];
  blockedOnly: boolean;
}

export function yourMoveHeading(count: number | undefined): string {
  return count === undefined
    ? YOUR_MOVE_HEADING
    : `${YOUR_MOVE_HEADING}${REASON_SEPARATOR}${String(count)}`;
}

function distinctLinks(row: NeedsPersonRow): YourMoveLink[] {
  const links: YourMoveLink[] = [];
  for (const { link } of row.reasons) {
    if (link !== null && !links.some(({ href }) => href === link.href)) {
      links.push(link);
    }
  }
  return links;
}

function cardOf(row: NeedsPersonRow): YourMoveCard {
  const labels = row.reasons.map(({ label }) => label);
  const blocked = labels.includes(WAIT_REASON_LABELS.blocked);
  return {
    key: `${row.project} ${row.reference}`,
    label: row.label,
    href: row.href,
    project: row.project,
    projectName: row.projectName,
    projectColor: row.projectColor,
    reasons: labels.join(REASON_SEPARATOR),
    tone: blocked ? 'danger' : 'warning',
    since: row.since,
    wait: row.since === null && blocked ? null : row.wait,
    links: distinctLinks(row),
    blockedOnly: blocked && labels.length === 1,
  };
}

export function yourMoveCards(
  list: WaitingList,
  filters: Pick<SkillFilters, 'period'>,
  now: Date,
): YourMoveCard[] {
  return needsPersonRows(list, filters, now).map(cardOf);
}
