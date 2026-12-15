import {
  BLOCKER_PAGE,
  type BlockerRead,
  type Blockers,
  MAX_BLOCKERS,
  blockerNumbers,
  graphqlData,
  pageCursor,
  withoutBlockerField,
} from './blockers.ts';
import type { RunCli } from './command.ts';
import { DIGITS, trailingLength } from '../text/trailing.ts';
import { type Json, field, list, positive, text } from './parse.ts';

const FIELD = 'blockedByIssues';

type State = 'opened' | 'closed' | 'all';

function blockersQuery(state: State): string {
  return `query($path: ID!, $since: Time, $after: String) {
  project(fullPath: $path) {
    id
    issues(first: ${String(BLOCKER_PAGE)}, after: $after, state: ${state}, updatedAfter: $since, sort: CREATED_ASC) {
      nodes {
        iid
        ${FIELD}(first: ${String(MAX_BLOCKERS)}) { nodes { iid projectId } }
      }
      pageInfo { hasNextPage endCursor }
    }
  }
}`;
}

function iidOf(node: Json): number | undefined {
  const iid = node['iid'];
  return positive(typeof iid === 'string' ? Number(iid) : iid);
}

function projectIdOf(value: unknown): number | undefined {
  if (typeof value === 'number') return positive(value);
  const id = text(value);
  const digits = trailingLength(id, DIGITS);
  return digits === 0 ? undefined : positive(Number(id.slice(-digits)));
}

function args(
  state: State,
  repository: string,
  since: Date | null,
  after: string | null,
): string[] {
  const result = ['api', 'graphql', '-f', `query=${blockersQuery(state)}`];
  result.push('-f', `path=${repository}`);
  if (since !== null) result.push('-f', `since=${since.toISOString()}`);
  if (after !== null) result.push('-f', `after=${after}`);
  return result;
}

interface Pages {
  run: RunCli;
  repository: string;
  state: State;
  since: Date | null;
}

async function readPages(
  { run, repository, state, since }: Pages,
  found: Blockers,
): Promise<void> {
  let after: string | null = null;
  for (;;) {
    const data = graphqlData(
      await run(args(state, repository, since, after)),
      FIELD,
    );
    const project = field(data, 'project');
    const id = projectIdOf(field(project, 'id'));
    const issues = field(project, 'issues');
    for (const node of list(field(issues, 'nodes'))) {
      const number = iidOf(node);
      if (number === undefined) continue;
      found.set(
        number,
        blockerNumbers(
          field(node[FIELD], 'nodes'),
          number,
          iidOf,
          (blocker) =>
            id !== undefined && projectIdOf(blocker['projectId']) === id,
        ),
      );
    }
    after = pageCursor(issues);
    if (after === null) return;
  }
}

export function gitlabBlockers(
  run: RunCli,
  repository: string,
  { since, closedUpdated }: BlockerRead,
): Promise<Blockers | null> {
  return withoutBlockerField(FIELD, async () => {
    const found: Blockers = new Map();
    if (since === null) {
      await readPages({ run, repository, state: 'all', since: null }, found);
    } else {
      await readPages({ run, repository, state: 'opened', since: null }, found);
      if (closedUpdated) {
        await readPages({ run, repository, state: 'closed', since }, found);
      }
    }
    return found;
  });
}
