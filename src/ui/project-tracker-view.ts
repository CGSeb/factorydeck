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
export const USE_GIT_HOST = 'Use the git host';
export const SWITCHING = 'Switching…';
export const REMOVES_TICKETS =
  'Collected Linear tickets are removed from FactoryDeck.';
export const REMOVES_OWN_KEY = "The project's own Linear key is removed.";
export const FACTORY_NOT_LINEAR = `${FACTORY_FILE} does not set tracker.kind to linear.`;
export const FACTORY_LINEAR_ON_GIT_HOST = `${FACTORY_FILE} sets tracker.kind to linear, but this project reads its git host's issues.`;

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
): StateLine[] {
  const names =
    states === undefined ? undefined : new Set(states.map(({ name }) => name));
  const lines = FLOW_ORDER.map((key) =>
    lineOf(key, FLOW_LABELS[key], factory.states[key], names),
  );
  if (factory.done !== null) {
    lines.push(lineOf('done', 'Done', factory.done, names));
  } else if (
    states !== undefined &&
    !states.some(({ type }) => type === 'completed')
  ) {
    lines.push({
      key: 'done',
      text: `Done → ${FIRST_COMPLETED}`,
      missing: true,
    });
  }
  return lines;
}

export function missingIn(team: string): string {
  return `Missing in ${team}`;
}

export function addStatuses(team: string): string {
  return `Add these statuses to the Linear team ${team}, or change ${FACTORY_FILE}.`;
}

export function optionsFailed(message: string): string {
  return `Could not check the statuses with Linear: ${message}`;
}

export function factoryValues(
  factory: ProjectTrackerFactory,
): { term: string; value: string }[] {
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

function linkedWarnings(
  tracker: ProjectTracker,
  factory: ProjectTrackerFactory,
): string[] {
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
    return factory.kind === 'linear' ? [FACTORY_LINEAR_ON_GIT_HOST] : [];
  }
  return linkedWarnings(tracker, factory);
}

export function missingWarning(
  lines: readonly StateLine[],
  team: string,
): string | undefined {
  return lines.some(({ missing }) => missing) ? addStatuses(team) : undefined;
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
