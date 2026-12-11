import type { ReactElement } from 'react';
import type { IssueStage } from '../../git-host/types.ts';
import { type Tone, pillStyle } from './label-styles.ts';

export type StageFill = 'ready' | 'working' | 'review' | 'merged';

export const STAGE_BADGES: Record<
  IssueStage,
  { text: string; tone: Tone; fill?: StageFill }
> = {
  merged: { text: 'Merged', tone: 'success', fill: 'merged' },
  'merged-by-person': {
    text: 'Merged by a person',
    tone: 'success',
    fill: 'merged',
  },
  'merged-after-person': {
    text: 'Merged after a person',
    tone: 'success',
    fill: 'merged',
  },
  closed: { text: 'Closed without merge', tone: 'neutral' },
  blocked: { text: 'Blocked', tone: 'danger' },
  'needs-spec': { text: 'Needs spec', tone: 'warning' },
  'in-review': { text: 'In review', tone: 'warning', fill: 'review' },
  working: { text: 'Working', tone: 'info', fill: 'working' },
  ready: { text: 'Ready', tone: 'neutral', fill: 'ready' },
  open: { text: 'Open', tone: 'neutral' },
};

export function StageBadge({ stage }: { stage: IssueStage }): ReactElement {
  const { text, tone, fill } = STAGE_BADGES[stage];
  const style = pillStyle(tone);
  return (
    <span
      data-tone={tone}
      data-fill={fill}
      style={
        fill === undefined
          ? style
          : {
              ...style,
              background: `var(--fd-pill-${fill}-bg)`,
              color: `var(--fd-pill-${fill})`,
            }
      }
    >
      {text}
    </span>
  );
}
