import type { CSSProperties, ReactElement } from 'react';
import type { TeamAccountRow } from '../team/types.ts';
import { initialsOf } from './components/account.ts';
import { accentPillStyle, pillStyle } from './components/label-styles.ts';
import { formatAgo, formatDateTime } from './format.ts';
import { NEVER, roleLabel, statusLabel } from './team-view.ts';
import './team.css';

export type TeamBadgeTone = 'accent' | 'success' | 'neutral';

const BADGE_STYLES: Readonly<Record<TeamBadgeTone, CSSProperties>> = {
  accent: accentPillStyle,
  success: pillStyle('success'),
  neutral: pillStyle('neutral'),
};

export function TeamRoleBadge({
  role,
}: {
  role: TeamAccountRow['role'];
}): ReactElement {
  return (
    <TeamBadge
      text={roleLabel(role)}
      tone={role === 'manager' ? 'accent' : 'neutral'}
    />
  );
}

export function TeamStatusBadge({ active }: { active: boolean }): ReactElement {
  return (
    <TeamBadge
      text={statusLabel(active)}
      tone={active ? 'success' : 'neutral'}
    />
  );
}

export function LastSignIn({
  at,
  now,
}: {
  at: string | null;
  now: Date;
}): ReactElement {
  if (at === null) return <>{NEVER}</>;
  return (
    <time dateTime={at} title={formatDateTime(at)}>
      {formatAgo(at, now)}
    </time>
  );
}

export function TeamPerson({
  name,
  you,
}: {
  name: string;
  you: boolean;
}): ReactElement {
  return (
    <span className="fd-team-person">
      <span className="fd-team-avatar" aria-hidden="true">
        {initialsOf(name)}
      </span>
      <span className="fd-team-name">{name}</span>
      {you && <span className="fd-team-you">You</span>}
    </span>
  );
}

export function TeamBadge({
  text,
  tone,
}: {
  text: string;
  tone: TeamBadgeTone;
}): ReactElement {
  return (
    <span className="fd-team-badge" style={BADGE_STYLES[tone]}>
      {text}
    </span>
  );
}
