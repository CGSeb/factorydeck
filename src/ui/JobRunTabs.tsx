import { type KeyboardEvent, type ReactElement, useRef } from 'react';
import { SWITCH_OPTION, SlidingSwitch } from './components/SlidingSwitch.tsx';
import { type RunTab, runState } from './job-view.ts';
import './job-page.css';

export interface JobRunTabsProps {
  tabs: readonly RunTab[];
  selected: number;
  idOf: (attempt: number) => string;
  panelId: string;
  onSelect: (tab: RunTab) => void;
}

function nextIndex(
  key: string,
  index: number,
  count: number,
): number | undefined {
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return (index + 1) % count;
    case 'ArrowLeft':
    case 'ArrowUp':
      return (index - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return undefined;
  }
}

export function JobRunTabs({
  tabs,
  selected,
  idOf,
  panelId,
  onSelect,
}: JobRunTabsProps): ReactElement {
  const list = useRef<HTMLDivElement>(null);
  function onKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ): void {
    const next = nextIndex(event.key, index, tabs.length);
    const tab = next === undefined ? undefined : tabs[next];
    if (next === undefined || tab === undefined) return;
    event.preventDefault();
    onSelect(tab);
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  }
  return (
    <div className="fd-job-tabs">
      <SlidingSwitch
        label="Runs"
        role="tablist"
        count={tabs.length}
        index={tabs.findIndex((tab) => tab.attempt === selected)}
        tone="neutral"
        listRef={list}
      >
        {tabs.map((tab, index) => {
          const active = tab.attempt === selected;
          return (
            <button
              key={tab.attempt}
              id={idOf(tab.attempt)}
              type="button"
              role="tab"
              className={`${SWITCH_OPTION} fd-job-tab`}
              data-state={runState(tab)}
              aria-selected={active}
              aria-controls={panelId}
              tabIndex={active ? 0 : -1}
              onClick={() => {
                if (!active) onSelect(tab);
              }}
              onKeyDown={(event) => {
                onKeyDown(event, index);
              }}
            >
              <span className="fd-job-tab-dot" aria-hidden="true" />
              Run {tab.attempt}
            </button>
          );
        })}
      </SlidingSwitch>
    </div>
  );
}
