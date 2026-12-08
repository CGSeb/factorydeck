import { z } from 'zod';

const PersonSchema = z.object({ name: z.string(), displayName: z.string() });

export const FakeLinearIssueSchema = z.object({
  id: z.string(),
  identifier: z.string(),
  team: z.string(),
  title: z.string(),
  state: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  completedAt: z.string().nullable().default(null),
  canceledAt: z.string().nullable().default(null),
  archivedAt: z.string().nullable().default(null),
  labels: z.array(z.string()).default([]),
  project: z.string().nullable().default(null),
  assignee: PersonSchema.nullable().default(null),
  cycle: z.number().nullable().default(null),
  relations: z
    .array(z.object({ type: z.string(), to: z.string() }))
    .default([]),
  history: z
    .array(
      z.object({
        createdAt: z.string(),
        from: z.string().nullable(),
        to: z.string().nullable(),
      }),
    )
    .default([]),
  comments: z
    .array(
      z.object({
        id: z.string(),
        body: z.string(),
        createdAt: z.string(),
        user: PersonSchema.nullable().default(null),
        parent: z.string().optional(),
      }),
    )
    .default([]),
});

export type FakeLinearIssue = z.infer<typeof FakeLinearIssueSchema>;

export interface FakeState {
  name: string;
  type: string;
  color: string;
}

export interface FakeWorkspace {
  urlKey: string;
  teams: { key: string; states: FakeState[] }[];
  labels: { name: string; color: string }[];
  issues: FakeLinearIssue[];
}

type Variables = Record<string, unknown>;

export class UnknownFilter extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function at(value: unknown, ...path: string[]): unknown {
  let found: unknown = value;
  for (const key of path) found = isRecord(found) ? found[key] : undefined;
  return found;
}

function numberOf(issue: FakeLinearIssue): number {
  return Number(issue.identifier.slice(issue.identifier.lastIndexOf('-') + 1));
}

const FILTERS: Record<
  string,
  (
    issue: FakeLinearIssue,
    filter: Record<string, unknown>,
    workspace: FakeWorkspace,
  ) => boolean
> = {
  state: (issue, filter, workspace) => {
    const types = at(filter, 'state', 'type', 'nin');
    const type = stateOf(workspace, issue.team, issue.state)?.type;
    return Array.isArray(types) && !types.includes(type);
  },
  team: (issue, filter) => issue.team === at(filter, 'team', 'key', 'eq'),
  project: (issue, filter) =>
    issue.project === at(filter, 'project', 'id', 'eq'),
  labels: (issue, filter) =>
    issue.labels.includes(String(at(filter, 'labels', 'some', 'name', 'eq'))),
  updatedAt: (issue, filter) =>
    Date.parse(issue.updatedAt) >=
    Date.parse(String(at(filter, 'updatedAt', 'gte'))),
  number: (issue, filter) => {
    const numbers = at(filter, 'number', 'in');
    return Array.isArray(numbers) && numbers.includes(numberOf(issue));
  },
};

function matching(
  workspace: FakeWorkspace,
  issues: readonly FakeLinearIssue[],
  variables: Variables,
): FakeLinearIssue[] {
  const filter = isRecord(variables['filter']) ? variables['filter'] : {};
  const checks = Object.keys(filter).map((key) => {
    const check = FILTERS[key];
    if (check === undefined) throw new UnknownFilter(key);
    return check;
  });
  return issues.filter((issue) =>
    checks.every((check) => check(issue, filter, workspace)),
  );
}

export function paged<T>(
  items: readonly T[],
  variables: Variables,
): {
  nodes: T[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
} {
  const first = variables['first'];
  const size = typeof first === 'number' && first > 0 ? first : 50;
  const after = variables['after'];
  const start = typeof after === 'string' ? Number(after) : 0;
  const end = Math.min(start + size, items.length);
  return {
    nodes: items.slice(start, end),
    pageInfo: {
      hasNextPage: end < items.length,
      endCursor: end > start ? String(end) : null,
    },
  };
}

function stateOf(
  workspace: FakeWorkspace,
  team: string,
  name: string | null,
): FakeState | null {
  if (name === null) return null;
  const own = workspace.teams.find(({ key }) => key === team);
  const found =
    own?.states.find((state) => state.name === name) ??
    workspace.teams
      .flatMap(({ states }) => states)
      .find((state) => state.name === name);
  return found ?? { name, type: 'unstarted', color: '#95a2b3' };
}

function historyNodes(workspace: FakeWorkspace, issue: FakeLinearIssue) {
  return issue.history.map(({ createdAt, from, to }) => ({
    createdAt,
    fromState: stateOf(workspace, issue.team, from),
    toState: stateOf(workspace, issue.team, to),
  }));
}

function issueNode(
  workspace: FakeWorkspace,
  issue: FakeLinearIssue,
  variables: Variables,
) {
  return {
    id: issue.id,
    identifier: issue.identifier,
    title: issue.title,
    url: `https://linear.app/${workspace.urlKey}/issue/${issue.identifier}`,
    createdAt: issue.createdAt,
    updatedAt: issue.updatedAt,
    completedAt: issue.completedAt,
    canceledAt: issue.canceledAt,
    state: stateOf(workspace, issue.team, issue.state),
    labels: {
      nodes: issue.labels.map((name) => ({
        name,
        color:
          workspace.labels.find((label) => label.name === name)?.color ??
          '#bec2c8',
      })),
    },
    assignee: issue.assignee,
    cycle: issue.cycle === null ? null : { number: issue.cycle },
    history: paged(historyNodes(workspace, issue), {
      first: variables['history'],
    }),
    relations: paged(
      issue.relations.map(({ type, to }) => ({
        type,
        relatedIssue: { identifier: to },
      })),
      {},
    ),
    inverseRelations: paged(
      workspace.issues.flatMap((other) =>
        other.relations
          .filter(({ to }) => to === issue.identifier)
          .map(({ type }) => ({
            type,
            issue: { identifier: other.identifier },
          })),
      ),
      {},
    ),
  };
}

export function issuesData(
  workspace: FakeWorkspace,
  variables: Variables,
): Record<string, unknown> {
  const found = matching(
    workspace,
    workspace.issues.filter(({ archivedAt }) => archivedAt === null),
    variables,
  ).sort((a, b) => Date.parse(a.updatedAt) - Date.parse(b.updatedAt));
  const page = paged(found, variables);
  return {
    issues: {
      nodes: page.nodes.map((issue) => issueNode(workspace, issue, variables)),
      pageInfo: page.pageInfo,
    },
  };
}

export function issuesAgainData(
  workspace: FakeWorkspace,
  variables: Variables,
): Record<string, unknown> {
  const page = paged(
    matching(workspace, workspace.issues, variables),
    variables,
  );
  return {
    issues: {
      nodes: page.nodes.map((issue) => ({
        identifier: issue.identifier,
        archivedAt: issue.archivedAt,
        team: { key: issue.team },
        project: issue.project === null ? null : { id: issue.project },
        labels: { nodes: issue.labels.map((name) => ({ name })) },
      })),
      pageInfo: page.pageInfo,
    },
  };
}

function issueById(
  workspace: FakeWorkspace,
  variables: Variables,
): FakeLinearIssue | undefined {
  const id = variables['id'];
  return workspace.issues.find(
    (issue) => issue.id === id || issue.identifier === id,
  );
}

export function issueHistoryData(
  workspace: FakeWorkspace,
  variables: Variables,
): Record<string, unknown> {
  const issue = issueById(workspace, variables);
  return {
    issue:
      issue === undefined
        ? null
        : { history: paged(historyNodes(workspace, issue), variables) },
  };
}

export function issueCommentsData(
  workspace: FakeWorkspace,
  variables: Variables,
): Record<string, unknown> {
  const issue = issueById(workspace, variables);
  return {
    issue:
      issue === undefined
        ? null
        : {
            comments: paged(
              issue.comments.map((comment) => ({
                ...comment,
                url: `https://linear.app/${workspace.urlKey}/issue/${issue.identifier}#comment-${comment.id}`,
              })),
              variables,
            ),
          },
  };
}
