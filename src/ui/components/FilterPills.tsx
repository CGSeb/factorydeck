import type { ReactElement } from 'react';
import { SWITCH_OPTION, SlidingSwitch } from './SlidingSwitch.tsx';
import './controls.css';

export interface FilterOption<T extends string> {
  value: T;
  label: string;
  count?: number;
  dot?: string;
}

export interface FilterPillsProps<T extends string> {
  label: string;
  options: FilterOption<T>[];
  value: T;
  onChange: (value: T) => void;
  variant?: 'switch' | 'pills';
}

function OptionContent<T extends string>({
  option,
}: {
  option: FilterOption<T>;
}): ReactElement {
  return (
    <>
      {option.dot !== undefined && (
        <span
          className="fd-pill-dot"
          aria-hidden="true"
          style={{ background: option.dot }}
        />
      )}
      {option.label}
      {option.count !== undefined && (
        <span className="fd-pill-count">{option.count}</span>
      )}
    </>
  );
}

export function FilterPills<T extends string>({
  label,
  options,
  value,
  onChange,
  variant = 'switch',
}: FilterPillsProps<T>): ReactElement {
  const buttons = options.map((option) => (
    <button
      key={option.value}
      type="button"
      className={variant === 'switch' ? SWITCH_OPTION : 'fd-control fd-pill'}
      aria-pressed={option.value === value}
      onClick={() => {
        if (option.value !== value) onChange(option.value);
      }}
    >
      <OptionContent option={option} />
    </button>
  ));
  if (variant === 'pills') {
    return (
      <div className="fd-pills" role="group" aria-label={label}>
        {buttons}
      </div>
    );
  }
  return (
    <SlidingSwitch
      label={label}
      count={options.length}
      index={options.findIndex((option) => option.value === value)}
      tone="neutral"
    >
      {buttons}
    </SlidingSwitch>
  );
}
