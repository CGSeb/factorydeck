import { type ReactElement, useId } from 'react';
import type { MilestoneCount } from '../git-host/issue-milestones.ts';
import { Select } from './components/Select.tsx';
import {
  milestoneOfValue,
  milestoneOptions,
  milestoneValue,
} from './milestone-filter.ts';
import { storeMilestone } from './selection-store.ts';

export interface MilestoneFilterProps {
  milestones: readonly MilestoneCount[];
  value: string | null;
  onChange: (milestone: string | null) => void;
}

export function MilestoneFilter({
  milestones,
  value,
  onChange,
}: MilestoneFilterProps): ReactElement {
  const id = useId();
  const labelId = useId();
  return (
    <div className="fd-milestone-filter">
      <label id={labelId} htmlFor={id}>
        Milestone
      </label>
      <Select
        id={id}
        labelId={labelId}
        options={milestoneOptions(milestones, value)}
        value={milestoneValue(value)}
        onChange={(choice) => {
          const milestone = milestoneOfValue(choice);
          storeMilestone(milestone);
          onChange(milestone);
        }}
      />
    </div>
  );
}
