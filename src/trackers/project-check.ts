import type { TrackerRefusal } from './connection-types.ts';
import { type LinearTeam, readLinearProject } from './linear-project.ts';
import { type LinearTransport, noLinearTeam } from './linear.ts';
import {
  FACTORY_NOT_LINEAR,
  FLOW_STATES,
  type MissingState,
  type ProjectTrackerFactory,
  labelMismatch,
  missingStates,
  noLabel,
  noProject,
  projectMismatch,
  teamMismatch,
} from './project-tracker-types.ts';

export interface CheckedChoice {
  team: string;
  project: string | null;
  label: string | null;
}

export type ProjectCheck =
  | { status: 'ok'; project: { id: string; name: string } | null }
  | { status: 'refused'; refusal: TrackerRefusal }
  | { status: 'unreachable'; refusal: TrackerRefusal };

function refused(refusal: TrackerRefusal): ProjectCheck {
  return { status: 'refused', refusal };
}

export function wantedStates(factory: ProjectTrackerFactory): MissingState[] {
  const flow = FLOW_STATES.flatMap((key) => {
    const name = factory.states[key];
    return name === null ? [] : [{ key, name }];
  });
  return factory.done === null
    ? flow
    : [...flow, { key: 'done', name: factory.done }];
}

function factoryRefusal(
  factory: ProjectTrackerFactory,
  { team, label }: CheckedChoice,
): TrackerRefusal | undefined {
  if (factory.kind !== 'linear') return FACTORY_NOT_LINEAR;
  if (
    factory.team !== null &&
    factory.team.toUpperCase() !== team.toUpperCase()
  ) {
    return teamMismatch(factory.team, team);
  }
  if (factory.label !== null && factory.label !== label) {
    return labelMismatch(factory.label, label);
  }
  return undefined;
}

function linearRefusal(
  team: LinearTeam,
  factory: ProjectTrackerFactory,
  choice: CheckedChoice,
  wanted: MissingState[],
): TrackerRefusal | undefined {
  if (choice.project !== null && team.project === null) {
    return noProject(choice.team, choice.project);
  }
  const projectName = team.project?.name ?? null;
  if (factory.project !== null && factory.project !== projectName) {
    return projectMismatch(factory.project, projectName);
  }
  if (choice.label !== null && !team.label) return noLabel(choice.label);
  const missing = wanted.filter(({ name }) => !team.states.includes(name));
  return missing.length > 0 ? missingStates(choice.team, missing) : undefined;
}

export async function checkProjectTracker(
  transport: LinearTransport,
  key: string,
  factory: ProjectTrackerFactory,
  choice: CheckedChoice,
): Promise<ProjectCheck> {
  const before = factoryRefusal(factory, choice);
  if (before !== undefined) return refused(before);
  const wanted = wantedStates(factory);
  const read = await readLinearProject(transport, key, {
    ...choice,
    states: [...new Set(wanted.map(({ name }) => name))],
  });
  if (read.status !== 'ok') {
    const refusal = { error: read.error, message: read.message };
    return read.status === 'refused'
      ? refused(refusal)
      : { status: 'unreachable', refusal };
  }
  const { team } = read;
  if (team === null) {
    return refused({ error: 'NO_TEAM', message: noLinearTeam(choice.team) });
  }
  const refusal = linearRefusal(team, factory, choice, wanted);
  return refusal === undefined
    ? { status: 'ok', project: team.project }
    : refused(refusal);
}
