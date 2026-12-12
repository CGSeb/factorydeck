import type { CSSProperties, ReactElement } from 'react';
import { formatCount } from '../format.ts';
import { stageButtonName } from '../overview-stage.ts';
import { Skeleton } from './Skeleton.tsx';
import {
  STAGE_GROUP_COLORS,
  STAGE_GROUP_LABELS,
  type StageGroup,
} from './StageDot.tsx';
import { fillStyle } from './strip-ink.ts';
import './stage-picker.css';

export interface StagePickerGroup {
  group: StageGroup;
  count: number;
}

export interface StagePickerProps {
  groups: readonly StagePickerGroup[];
  value: StageGroup;
  onChange: (group: StageGroup) => void;
}

export const STAGE_PICKER_LABEL = 'Issues by stage';

const SKELETON_GROUPS = ['1', '2', '3', '4', '5'];

function buttonStyle(group: StageGroup, grow: number): CSSProperties {
  return { ...fillStyle(STAGE_GROUP_COLORS[group]), flexGrow: grow };
}

export function StagePicker({
  groups,
  value,
  onChange,
}: StagePickerProps): ReactElement {
  const allEmpty = groups.every(({ count }) => count === 0);
  return (
    <div
      role="group"
      aria-label={STAGE_PICKER_LABEL}
      className="fd-stage-picker"
    >
      {groups.map(({ group, count }) => (
        <button
          key={group}
          type="button"
          className="fd-control fd-stage-picker-button"
          data-group={group}
          aria-pressed={group === value}
          aria-label={stageButtonName(group, count)}
          style={buttonStyle(group, allEmpty ? 1 : count)}
          onClick={() => {
            onChange(group);
          }}
        >
          <span className="fd-stage-picker-count">{formatCount(count)}</span>
          <span className="fd-stage-picker-name">
            {STAGE_GROUP_LABELS[group]}
          </span>
        </button>
      ))}
    </div>
  );
}

export function StagePickerSkeleton(): ReactElement {
  return (
    <Skeleton>
      <div className="fd-stage-picker" aria-hidden="true">
        {SKELETON_GROUPS.map((key) => (
          <div
            key={key}
            className="fd-skeleton-shape fd-stage-picker-button fd-stage-picker-shape"
          />
        ))}
      </div>
    </Skeleton>
  );
}
