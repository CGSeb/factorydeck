import type { FakeLinear, FakeLinearData } from './fake-linear.ts';
import type { FakeLinearIssue } from './fake-linear-issues.ts';

type Variables = Record<string, unknown>;

type InputIssue = NonNullable<FakeLinearData['issues']>[number];

export class FakeEntityNotFound extends Error {}

export function teamStatusesData(
  data: FakeLinear,
  variables: Variables,
): Record<string, unknown> {
  return {
    teams: {
      nodes: data.teams
        .filter((team) => team.key === variables['team'])
        .map((team) => ({
          states: {
            nodes: team.states.map(({ id, name }) => ({ id, name })),
          },
        })),
    },
  };
}

function sameIssue(id: unknown) {
  return (issue: { id: string; identifier: string }) =>
    issue.id === id || issue.identifier === id;
}

function issueOf(
  data: FakeLinear,
  input: FakeLinearData,
  id: unknown,
): { issue: FakeLinearIssue; raw: InputIssue } {
  const issue = data.issues.find(sameIssue(id));
  const raw = input.issues?.find(sameIssue(id));
  if (issue === undefined || raw === undefined) {
    throw new FakeEntityNotFound('Entity not found: Issue');
  }
  return { issue, raw };
}

export function commentCreateData(
  data: FakeLinear,
  input: FakeLinearData,
  variables: Variables,
  now: string,
): Record<string, unknown> {
  const { issue, raw } = issueOf(data, input, variables['issue']);
  const id = `posted-${String(issue.comments.length + 1)}`;
  raw.comments = [
    ...(raw.comments ?? []),
    {
      id,
      body: typeof variables['body'] === 'string' ? variables['body'] : '',
      createdAt: now,
      user: { name: data.viewer.name, displayName: data.viewer.name },
    },
  ];
  raw.updatedAt = now;
  return {
    commentCreate: {
      success: true,
      comment: {
        url: `https://linear.app/${data.organization.urlKey}/issue/${issue.identifier}#comment-${id}`,
      },
    },
  };
}

export function issueStateData(
  data: FakeLinear,
  input: FakeLinearData,
  variables: Variables,
  now: string,
): Record<string, unknown> {
  const { issue, raw } = issueOf(data, input, variables['id']);
  const state = data.teams
    .find((team) => team.key === issue.team)
    ?.states.find(({ id }) => id === variables['state']);
  if (state === undefined) {
    throw new FakeEntityNotFound('Entity not found: WorkflowState');
  }
  raw.history = [
    ...(raw.history ?? []),
    { createdAt: now, from: issue.state, to: state.name },
  ];
  raw.state = state.name;
  raw.updatedAt = now;
  if (state.type === 'completed') raw.completedAt = now;
  if (state.type === 'canceled') raw.canceledAt = now;
  return { issueUpdate: { success: true } };
}
