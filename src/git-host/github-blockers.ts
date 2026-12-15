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
import { graphqlArgs, searchTime } from './github-timeline.ts';
import { field, list, positive, text } from './parse.ts';

const FIELD = 'blockedBy';

type States = 'OPEN' | 'CLOSED' | null;

function blockersQuery(states: States): string {
  const filter = states === null ? '' : `, states: [${states}]`;
  return `query($owner: String!, $name: String!, $since: DateTime, $after: String) {
  repository(owner: $owner, name: $name) {
    id
    issues(first: ${String(BLOCKER_PAGE)}, after: $after, orderBy: {field: CREATED_AT, direction: ASC}, filterBy: {since: $since}${filter}) {
      nodes {
        number
        ${FIELD}(first: ${String(MAX_BLOCKERS)}) { nodes { number repository { id } } }
      }
      pageInfo { hasNextPage endCursor }
    }
  }
}`;
}

interface Pages {
  run: RunCli;
  repository: string;
  states: States;
  since: Date | null;
}

async function readPages(
  { run, repository, states, since }: Pages,
  found: Blockers,
): Promise<void> {
  let after: string | null = null;
  for (;;) {
    const data = graphqlData(
      await run(
        graphqlArgs({ run, repository }, blockersQuery(states), {
          since: since === null ? null : searchTime(since),
          after,
        }),
      ),
      FIELD,
    );
    const repo = field(data, 'repository');
    const id = text(field(repo, 'id'));
    const issues = field(repo, 'issues');
    for (const node of list(field(issues, 'nodes'))) {
      const number = positive(node['number']);
      if (number === undefined) continue;
      found.set(
        number,
        blockerNumbers(
          field(node[FIELD], 'nodes'),
          number,
          (blocker) => positive(blocker['number']),
          (blocker) =>
            id !== '' && text(field(blocker['repository'], 'id')) === id,
        ),
      );
    }
    after = pageCursor(issues);
    if (after === null) return;
  }
}

export function githubBlockers(
  run: RunCli,
  repository: string,
  { since, closedUpdated }: BlockerRead,
): Promise<Blockers | null> {
  return withoutBlockerField(FIELD, async () => {
    const found: Blockers = new Map();
    if (since === null) {
      await readPages({ run, repository, states: null, since: null }, found);
    } else {
      await readPages({ run, repository, states: 'OPEN', since: null }, found);
      if (closedUpdated) {
        await readPages({ run, repository, states: 'CLOSED', since }, found);
      }
    }
    return found;
  });
}
