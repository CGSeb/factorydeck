import { withoutTrailing } from '../text/trailing.ts';
import type { TrackerKind } from '../trackers/connection-types.ts';
import type { GitHostKind } from './git-host-token-api.ts';
import { HOST_LABELS } from './git-host-view.ts';
import type {
  FlowState,
  LinearOptions,
  ProjectTracker,
  ProjectTrackerFactory,
} from './project-tracker-api.ts';
import { kindLabel } from './trackers-view.ts';

export const ISSUE_TRACKER = 'Issue tracker';
export const FACTORY_FILE = 'docs/agents/factory.yml';
export const FROM_FACTORY = `From ${FACTORY_FILE}`;
export const NOT_READ = `FactoryDeck has not read ${FACTORY_FILE} yet.`;
export const NOT_SET = 'Not set';
export const ANY = 'Any';
export const FIRST_COMPLETED = "The team's first completed status";
export const CONNECTION_KEY = "Uses the connection's key";
export const DONE_CATEGORY = 'A status of the Done category';
export const JIRA_CREDENTIALS = "Uses the connection's email and API token";
export const JIRA_PROJECT = 'Jira project';
export const USE_GIT_HOST = 'Use the git host';
export const SWITCHING = 'Switching…';
export const REMOVES_TICKETS =
  'Collected Linear tickets are removed from FactoryDeck.';
export const REMOVES_JIRA_TICKETS =
  'Collected Jira tickets are removed from FactoryDeck.';
export const REMOVES_OWN_KEY = "The project's own Linear key is removed.";
export const FACTORY_NOT_LINEAR = `${FACTORY_FILE} does not set tracker.kind to linear.`;
export const FACTORY_LINEAR_ON_GIT_HOST = `${FACTORY_FILE} sets tracker.kind to linear, but this project reads its git host's issues.`;
export const FACTORY_NOT_JIRA = `${FACTORY_FILE} does not set tracker.kind to jira.`;
export const FACTORY_JIRA_ON_GIT_HOST = `${FACTORY_FILE} sets tracker.kind to jira, but this project reads its git host's issues.`;
export const JIRA_HAS_NO_PROJECT = `${FACTORY_FILE} sets tracker.project, which Jira trackers do not use.`;

export function trackerKind(tracker: ProjectTracker): TrackerKind {
  return tracker.connection?.kind ?? 'linear';
}

export function gitHostTickets(host: GitHostKind | null | undefined): string {
  const where =
    host === null || host === undefined
      ? "the project's git host"
      : HOST_LABELS[host];
  return `Tickets are the issues of ${where}.`;
}

export function switchQuestion(host: GitHostKind | null | undefined): string {
  const where =
    host === null || host === undefined
      ? "the git host's issues"
      : `${HOST_LABELS[host]} issues`;
  return `Collect tickets from ${where} again?`;
}

export function switchText(tracker: ProjectTracker): string {
  if (trackerKind(tracker) === 'jira') return REMOVES_JIRA_TICKETS;
  return tracker.ownToken === null
    ? REMOVES_TICKETS
    : `${REMOVES_TICKETS} ${REMOVES_OWN_KEY}`;
}

export function connectionLine({
  connection,
}: ProjectTracker): string | undefined {
  if (connection === null) return undefined;
  return `${connection.name} · ${kindLabel(connection.kind)} · ${connection.site}`;
}

export function teamLine({ team, effectiveTeam }: ProjectTracker): string {
  const key = effectiveTeam ?? '';
  return team === null ? `${key}, the connection's default` : key;
}

export const FLOW_LABELS: Readonly<Record<FlowState, string>> = {
  ready: 'Ready',
  working: 'Working',
  needs_spec: 'Needs spec',
  review: 'Review',
  blocked: 'Blocked',
};

const FLOW_ORDER: readonly FlowState[] = [
  'ready',
  'working',
  'needs_spec',
  'review',
  'blocked',
];

export interface StateLine {
  key: FlowState | 'done';
  text: string;
  missing: boolean;
}

function lineOf(
  key: FlowState | 'done',
  label: string,
  status: string | null,
  names: ReadonlySet<string> | undefined,
): StateLine {
  return {
    key,
    text: `${label} → ${status ?? NOT_SET}`,
    missing: names !== undefined && (status === null || !names.has(status)),
  };
}

export function stateLines(
  factory: ProjectTrackerFactory,
  states: LinearOptions['states'] | undefined,
  kind: TrackerKind = 'linear',
): StateLine[] {
  const doneType = kind === 'jira' ? 'done' : 'completed';
  const names =
    states === undefined ? undefined : new Set(states.map(({ name }) => name));
  const lines = FLOW_ORDER.map((key) =>
    lineOf(key, FLOW_LABELS[key], factory.states[key], names),
  );
  if (factory.done !== null) {
    lines.push(lineOf('done', 'Done', factory.done, names));
  } else if (
    states !== undefined &&
    !states.some(({ type }) => type === doneType)
  ) {
    lines.push({
      key: 'done',
      text: `Done → ${kind === 'jira' ? DONE_CATEGORY : FIRST_COMPLETED}`,
      missing: true,
    });
  }
  return lines;
}

export function missingIn(team: string): string {
  return `Missing in ${team}`;
}

export function teamOf(kind: TrackerKind, team: string): string {
  return kind === 'jira' ? `Jira project ${team}` : `Linear team ${team}`;
}

export function addStatuses(
  team: string,
  kind: TrackerKind = 'linear',
): string {
  return `Add these statuses to the ${teamOf(kind, team)}, or change ${FACTORY_FILE}.`;
}

export function optionsFailed(
  message: string,
  kind: TrackerKind = 'linear',
): string {
  return `Could not check the statuses with ${kindLabel(kind)}: ${message}`;
}

export function factoryValues(
  factory: ProjectTrackerFactory,
  kind: TrackerKind = 'linear',
): { term: string; value: string }[] {
  if (kind === 'jira') {
    return [
      { term: JIRA_PROJECT, value: factory.team ?? NOT_SET },
      { term: 'Label', value: factory.label ?? NOT_SET },
      { term: 'Done status', value: factory.done ?? DONE_CATEGORY },
    ];
  }
  return [
    { term: 'Team', value: factory.team ?? NOT_SET },
    { term: 'Linear project', value: factory.project ?? NOT_SET },
    { term: 'Label', value: factory.label ?? NOT_SET },
    { term: 'Done status', value: factory.done ?? FIRST_COMPLETED },
  ];
}

function mismatch(
  key: 'team' | 'project' | 'label',
  written: string | null,
  chosen: string,
  same: boolean,
): string[] {
  if (written === null || same) return [];
  return [`${FACTORY_FILE} sets tracker.${key} to ${written}, not ${chosen}.`];
}

function jiraWarnings(
  tracker: ProjectTracker,
  factory: ProjectTrackerFactory,
): string[] {
  const team = tracker.effectiveTeam ?? '';
  return [
    ...(factory.kind === 'jira' ? [] : [FACTORY_NOT_JIRA]),
    ...mismatch(
      'team',
      factory.team,
      team,
      factory.team?.toUpperCase() === team.toUpperCase(),
    ),
    ...(factory.project === null ? [] : [JIRA_HAS_NO_PROJECT]),
    ...mismatch(
      'label',
      factory.label,
      tracker.label ?? 'any label',
      factory.label === tracker.label,
    ),
  ];
}

function linkedWarnings(
  tracker: ProjectTracker,
  factory: ProjectTrackerFactory,
): string[] {
  if (trackerKind(tracker) === 'jira') return jiraWarnings(tracker, factory);
  const team = tracker.effectiveTeam ?? '';
  const project = tracker.project?.name ?? null;
  return [
    ...(factory.kind === 'linear' ? [] : [FACTORY_NOT_LINEAR]),
    ...mismatch(
      'team',
      factory.team,
      team,
      factory.team?.toUpperCase() === team,
    ),
    ...mismatch(
      'project',
      factory.project,
      project ?? 'any project',
      factory.project === project,
    ),
    ...mismatch(
      'label',
      factory.label,
      tracker.label ?? 'any label',
      factory.label === tracker.label,
    ),
  ];
}

export function trackerWarnings(tracker: ProjectTracker): string[] {
  const { factory } = tracker;
  if (factory === null) return [];
  if (tracker.connection === null) {
    if (factory.kind === 'linear') return [FACTORY_LINEAR_ON_GIT_HOST];
    return factory.kind === 'jira' ? [FACTORY_JIRA_ON_GIT_HOST] : [];
  }
  return linkedWarnings(tracker, factory);
}

export function missingWarning(
  lines: readonly StateLine[],
  team: string,
  kind: TrackerKind = 'linear',
): string | undefined {
  return lines.some(({ missing }) => missing)
    ? addStatuses(team, kind)
    : undefined;
}

export const UNCLOSED_NAMED = 5;
export const A_DONE_STATUS = 'a done status';

export interface UnclosedWarning {
  target: string;
  keys: { key: string; href: string }[];
  more: number;
  plural: boolean;
}

export function browseUrl(site: string, key: string): string {
  return `${withoutTrailing(site, '/')}/browse/${encodeURIComponent(key)}`;
}

export function unclosedWarning(
  tracker: ProjectTracker,
): UnclosedWarning | undefined {
  const { connection, unclosed, factory } = tracker;
  if (connection?.kind !== 'jira' || unclosed.length === 0) return undefined;
  const named = unclosed.slice(0, UNCLOSED_NAMED);
  return {
    target: factory?.done ?? A_DONE_STATUS,
    keys: named.map((key) => ({ key, href: browseUrl(connection.site, key) })),
    more: unclosed.length - named.length,
    plural: unclosed.length > 1,
  };
}

export function unclosedLead({ target }: UnclosedWarning): string {
  return `No Jira transition leads to ${target} for `;
}

export function unclosedMore({ more }: UnclosedWarning): string {
  return more > 0 ? ` and ${String(more)} more` : '';
}

export function unclosedTail({ plural }: UnclosedWarning): string {
  const stays = plural
    ? 'these merged tickets stay open. Add the transition to their workflow'
    : 'this merged ticket stays open. Add the transition to its workflow';
  return `: ${stays}; FactoryDeck tries again after each collection.`;
}

export function unclosedText(warning: UnclosedWarning): string {
  return `${unclosedLead(warning)}${warning.keys.map(({ key }) => key).join(', ')}${unclosedMore(warning)}${unclosedTail(warning)}`;
}

export function optionsKey(id: number, tracker: ProjectTracker): string {
  const { connection, factory, effectiveTeam } = tracker;
  if (connection === null || factory === null || effectiveTeam === null) {
    return '';
  }
  return JSON.stringify([
    id,
    connection.id,
    effectiveTeam,
    FLOW_ORDER.map((key) => factory.states[key]),
    factory.done,
  ]);
}
