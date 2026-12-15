import {
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  useRef,
} from 'react';
import { SWITCH_OPTION, SlidingSwitch } from './components/SlidingSwitch.tsx';
import type { SettingsTabRoute } from './project-settings-tab-route.ts';
import {
  SETTINGS_TABS,
  SETTINGS_TABS_LABEL,
  type SettingsTab,
  type SettingsTabInfo,
  type UnsavedTabs,
  hasNoGitHostToken,
  tabName,
} from './project-settings-tabs.ts';
import type { ListedProject, ProjectsView } from './projects-api.ts';
import { nextIndex } from './tab-keys.ts';
import './projects.css';

export interface ProjectSettingsTabsProps {
  selected: SettingsTab;
  idOf: (tab: SettingsTab) => string;
  panelIdOf?: ((tab: SettingsTab) => string) | undefined;
  unsaved?: UnsavedTabs | undefined;
  noToken?: boolean | undefined;
  onSelect: (tab: SettingsTab) => void;
}

function SettingsTabButton({
  tab,
  active,
  changed,
  missing,
  props,
  onKeyDown,
}: {
  tab: SettingsTabInfo;
  active: boolean;
  changed: boolean;
  missing: boolean;
  props: ProjectSettingsTabsProps;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
}): ReactElement {
  return (
    <button
      id={props.idOf(tab.key)}
      type="button"
      role="tab"
      className={`${SWITCH_OPTION} fd-settings-tab`}
      aria-label={tabName(tab.label, changed, missing)}
      aria-selected={active}
      aria-controls={props.panelIdOf?.(tab.key)}
      tabIndex={active ? 0 : -1}
      onClick={() => {
        if (!active) props.onSelect(tab.key);
      }}
      onKeyDown={onKeyDown}
    >
      {tab.label}
      <span
        className="fd-settings-tab-dot"
        data-shown={changed}
        aria-hidden="true"
      />
      {tab.key === 'integrations' && (
        <span
          className="fd-settings-tab-badge"
          data-shown={missing}
          aria-hidden="true"
        >
          1
        </span>
      )}
    </button>
  );
}

export function ProjectSettingsTabs(
  props: ProjectSettingsTabsProps,
): ReactElement {
  const { selected, unsaved = {}, noToken = false, onSelect } = props;
  const list = useRef<HTMLDivElement>(null);
  function onKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ): void {
    const next = nextIndex(event.key, index, SETTINGS_TABS.length);
    const tab = next === undefined ? undefined : SETTINGS_TABS[next];
    if (next === undefined || tab === undefined) return;
    event.preventDefault();
    if (tab.key !== selected) onSelect(tab.key);
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  }
  return (
    <div className="fd-settings-tabs">
      <SlidingSwitch
        label={SETTINGS_TABS_LABEL}
        role="tablist"
        count={SETTINGS_TABS.length}
        index={SETTINGS_TABS.findIndex((tab) => tab.key === selected)}
        tone="neutral"
        listRef={list}
      >
        {SETTINGS_TABS.map((tab, index) => (
          <SettingsTabButton
            key={tab.key}
            tab={tab}
            active={tab.key === selected}
            changed={unsaved[tab.key] === true}
            missing={tab.key === 'integrations' && noToken}
            props={props}
            onKeyDown={(event) => {
              onKeyDown(event, index);
            }}
          />
        ))}
      </SlidingSwitch>
    </div>
  );
}

export type SettingsTabPanels = Pick<
  SettingsTabRoute,
  'tab' | 'idOf' | 'panelIdOf'
>;

export function SettingsTabPanel({
  tab,
  panels,
  pair = false,
  children,
}: {
  tab: SettingsTab;
  panels: SettingsTabPanels;
  pair?: boolean;
  children: ReactNode;
}): ReactElement {
  return (
    <div
      role="tabpanel"
      id={panels.panelIdOf(tab)}
      aria-labelledby={panels.idOf(tab)}
      hidden={tab !== panels.tab}
      className="fd-project-settings-panel"
      data-layout={pair ? 'pair' : 'single'}
    >
      {children}
    </div>
  );
}

export function settingsTabList(
  view: ProjectsView | undefined,
  project: ListedProject | undefined,
  route: SettingsTabRoute,
  unsaved: UnsavedTabs,
): ReactElement | undefined {
  if (view !== undefined && (view.status !== 'ok' || project === undefined)) {
    return undefined;
  }
  const shown = view !== undefined;
  return (
    <ProjectSettingsTabs
      selected={route.tab}
      idOf={route.idOf}
      panelIdOf={shown ? route.panelIdOf : undefined}
      unsaved={shown ? unsaved : undefined}
      noToken={shown && hasNoGitHostToken(project)}
      onSelect={route.onSelect}
    />
  );
}
