import { type FakeLinearIssue, at, paged } from './fake-linear-issues.ts';
import type { FakeLinear } from './fake-linear.ts';
import { teamListData } from './fake-linear-teams.ts';

export const closeStatesData = teamListData(
  (team) =>
    team.states.map(({ id, name, type }, position) => ({
      id,
      name,
      type,
      position,
    })),
  'states',
);

function numberOf(issue: FakeLinearIssue): number {
  return Number(issue.identifier.slice(issue.identifier.lastIndexOf('-') + 1));
}

function stateNode(data: FakeLinear, issue: FakeLinearIssue) {
  const team = data.teams.find(({ key }) => key === issue.team);
  const state = team?.states.find(({ name }) => name === issue.state);
  return {
    id: state?.id ?? `${issue.team}-${issue.state}`,
    name: issue.state,
    type: state?.type ?? 'unstarted',
  };
}

export function closeTicketsData(
  data: FakeLinear,
  variables: Record<string, unknown>,
): Record<string, unknown> {
  const team = at(variables['filter'], 'team', 'key', 'eq');
  const numbers = at(variables['filter'], 'number', 'in');
  const found = data.issues.filter(
    (issue) =>
      issue.archivedAt === null &&
      issue.team === team &&
      Array.isArray(numbers) &&
      numbers.includes(numberOf(issue)),
  );
  return {
    issues: {
      nodes: paged(found, variables).nodes.map((issue) => ({
        id: issue.id,
        identifier: issue.identifier,
        state: stateNode(data, issue),
      })),
    },
  };
}
