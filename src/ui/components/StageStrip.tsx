import type { CSSProperties, ReactElement } from 'react';
import { labelTextColor } from '../colors.ts';
import { THEME_TOKENS, resolveColor } from '../design/strip-ink.ts';
import { Skeleton } from './Skeleton.tsx';
import { STAGE_GROUP_COLORS, type StageGroup } from './StageDot.tsx';
import './stage-strip.css';

export interface StripGroup {
  group: StageGroup;
  label: string;
  tone: 'stage' | 'neutral';
  current: boolean;
  dates: string | null;
}

export interface StageStripProps {
  groups: readonly StripGroup[];
}

export const STAGE_STRIP_LABEL = 'Stage of the issue';

const SKELETON_GROUPS = ['1', '2', '3', '4', '5'];

function inkOn(color: string, theme: 'light' | 'dark'): string {
  const background = resolveColor(color, THEME_TOKENS[theme]);
  return background === undefined
    ? 'var(--fd-ink)'
    : labelTextColor(background);
}

function stageStyle(group: StageGroup): CSSProperties {
  const color = STAGE_GROUP_COLORS[group];
  return {
    ['--fd-stage-strip-bg' as string]: color,
    ['--fd-stage-strip-ink-light' as string]: inkOn(color, 'light'),
    ['--fd-stage-strip-ink-dark' as string]: inkOn(color, 'dark'),
  };
}

export function StageStrip({ groups }: StageStripProps): ReactElement {
  return (
    <ol className="fd-stage-strip" aria-label={STAGE_STRIP_LABEL}>
      {groups.map((item) => (
        <li
          key={item.group}
          className="fd-stage-strip-group"
          data-group={item.group}
          data-tone={item.tone}
          aria-current={item.current ? 'step' : undefined}
          style={item.tone === 'stage' ? stageStyle(item.group) : undefined}
        >
          <strong className="fd-stage-strip-name">{item.label}</strong>
          <span className="fd-stage-strip-dates">{item.dates}</span>
        </li>
      ))}
    </ol>
  );
}

export function StageStripSkeleton(): ReactElement {
  return (
    <Skeleton>
      <div className="fd-stage-strip" aria-hidden="true">
        {SKELETON_GROUPS.map((key) => (
          <div
            key={key}
            className="fd-skeleton-shape fd-stage-strip-group fd-stage-strip-shape"
          />
        ))}
      </div>
    </Skeleton>
  );
}
