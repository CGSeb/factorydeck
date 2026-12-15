import type { ListedProject } from './projects-api.ts';
import type { Unsaved } from './SettingsLeavePrompt.tsx';

export type SettingsTab =
  'general' | 'rules' | 'integrations' | 'automation' | 'notifications';

export interface SettingsTabInfo {
  key: SettingsTab;
  label: string;
  segment: string;
}

export const SETTINGS_TABS_LABEL = 'Project settings';

export const SETTINGS_TABS: readonly SettingsTabInfo[] = [
  { key: 'general', label: 'General', segment: '' },
  { key: 'rules', label: 'Rules', segment: 'rules' },
  { key: 'integrations', label: 'Integrations', segment: 'integrations' },
  { key: 'automation', label: 'Automation', segment: 'automation' },
  { key: 'notifications', label: 'Notifications', segment: 'notifications' },
];

const UNSAVED_SIGN = ', unsaved changes';
const NO_TOKEN_SIGN = ', no git host token';

export function tabName(
  label: string,
  unsaved: boolean,
  noToken: boolean,
): string {
  return `${label}${unsaved ? UNSAVED_SIGN : ''}${noToken ? NO_TOKEN_SIGN : ''}`;
}

export function settingsTabOf(rest: string | undefined): {
  tab: SettingsTab;
  exact: boolean;
} {
  const segment = (rest ?? '').replace(/\/$/, '');
  const found = SETTINGS_TABS.find((tab) => tab.segment === segment);
  return found === undefined
    ? { tab: 'general', exact: false }
    : { tab: found.key, exact: true };
}

export function settingsTabPath(base: string, tab: SettingsTab): string {
  const segment = SETTINGS_TABS.find(({ key }) => key === tab)?.segment ?? '';
  return segment === '' ? base : `${base}/${segment}`;
}

export function isWithin(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

export function panelScroll(
  panelTop: number,
  headerBottom: number,
): number | undefined {
  return panelTop < headerBottom ? panelTop - headerBottom : undefined;
}

export type UnsavedTabs = Partial<Record<SettingsTab, boolean>>;

export function unsavedTabs(unsaved: Unsaved, general: boolean): UnsavedTabs {
  return {
    general,
    rules: unsaved.rules === true || unsaved.workItemRules === true,
    integrations: unsaved.gitHost === true || unsaved.tracker === true,
    automation: unsaved.automation === true,
    notifications: unsaved.webhook === true,
  };
}

export function hasNoGitHostToken(
  project: Pick<ListedProject, 'tokenSet' | 'tokenSource'> | undefined,
): boolean {
  return (
    project !== undefined && !project.tokenSet && project.tokenSource === null
  );
}
