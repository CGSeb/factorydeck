import { at, paged } from './fake-linear-issues.ts';
import type { FakeLinear } from './fake-linear.ts';

function stringsOf(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

export function projectCheckData(
  data: FakeLinear,
  variables: Record<string, unknown>,
): Record<string, unknown> {
  const wanted = stringsOf(variables['states']);
  return {
    viewer: { id: data.viewer.id },
    teams: {
      nodes: data.teams
        .filter((team) => team.key === variables['team'])
        .map((team) => ({
          key: team.key,
          ...(variables['withProject'] === true
            ? {
                projects: {
                  nodes: team.projects.filter(
                    ({ id }) => id === variables['project'],
                  ),
                },
              }
            : {}),
          states: {
            nodes: team.states
              .filter(({ name }) => wanted.includes(name))
              .map(({ name }) => ({ name })),
          },
        })),
    },
    ...(variables['withLabel'] === true
      ? {
          issueLabels: {
            nodes: data.labels
              .filter(({ name }) => name === variables['label'])
              .map(({ name, team }) => ({
                name,
                team: team === null ? null : { key: team },
              })),
          },
        }
      : {}),
  };
}

export function checkData(
  data: FakeLinear,
  variables: Record<string, unknown>,
): Record<string, unknown> {
  return {
    viewer: { id: data.viewer.id },
    organization: { urlKey: data.organization.urlKey },
    teams: {
      nodes: data.teams
        .filter((candidate) => candidate.key === variables['team'])
        .map(({ key: teamKey }) => ({ key: teamKey })),
    },
  };
}

export function teamsData(
  data: FakeLinear,
  variables: Record<string, unknown>,
): Record<string, unknown> {
  return {
    viewer: { id: data.viewer.id },
    teams: paged(
      data.teams.map(({ key, name }) => ({ key, name })),
      variables,
    ),
  };
}

export function teamListData(
  list: (team: FakeLinear['teams'][number]) => readonly unknown[],
  field: string,
) {
  return (
    data: FakeLinear,
    variables: Record<string, unknown>,
  ): Record<string, unknown> => ({
    viewer: { id: data.viewer.id },
    teams: {
      nodes: data.teams
        .filter((team) => team.key === variables['team'])
        .map((team) => ({
          key: team.key,
          [field]: paged(list(team), variables),
        })),
    },
  });
}

export function teamLabelsData(
  data: FakeLinear,
  variables: Record<string, unknown>,
): Record<string, unknown> {
  return {
    viewer: { id: data.viewer.id },
    issueLabels: paged(
      data.labels
        .filter(({ team }) => team === null || team === variables['team'])
        .map(({ name }) => ({ name })),
      variables,
    ),
  };
}

export function cyclesData(
  data: FakeLinear,
  variables: Record<string, unknown>,
): Record<string, unknown> {
  const team = at(variables['filter'], 'team', 'key', 'eq');
  return {
    cycles: paged(
      data.teams
        .filter(({ key }) => key === team)
        .flatMap(({ cycles }) => cycles),
      variables,
    ),
  };
}
