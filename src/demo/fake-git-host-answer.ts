import { fakeBlockersAnswer } from './fake-git-host-blockers.ts';
import { githubIssueAnswer, githubPullAnswer } from './fake-git-host-issues.ts';
import { type FakeGitHostData, fakeFactoryAnswer } from './fake-git-host.ts';

type Row = Record<string, unknown>;

/** What the fake `gh` or `glab` answers to one call: its exit code and output, or no answer at all. */
export type FakeCliAnswer =
  { code: 0; stdout: string } | { code: 1; stderr: string } | { hang: true };

class Exit extends Error {
  readonly stderr: string;

  constructor(stderr: string) {
    super(stderr);
    this.stderr = stderr;
  }
}

function fail(message: string): never {
  throw new Exit(`${message}\nmore detail on a second line\n`);
}

function httpFail(status: number, reason: string): never {
  throw new Exit(`${reason} (HTTP ${String(status)})\n`);
}

/** The call's arguments without the `--hostname <host>` pair the server adds. */
export function withoutHostnameArgs(given: readonly string[]): string[] {
  const hostname = given.indexOf('--hostname');
  return hostname === -1
    ? [...given]
    : given.filter((_, index) => index !== hostname && index !== hostname + 1);
}

function updatedOf(row: Row): string {
  const value = row['updatedAt'] ?? row['updated_at'];
  return typeof value === 'string' ? value : '';
}

function byUpdate(rows: Row[]): Row[] {
  return [...rows].sort((a, b) =>
    updatedOf(a) < updatedOf(b) ? -1 : updatedOf(a) > updatedOf(b) ? 1 : 0,
  );
}

function gitlabPage(query: URLSearchParams, rows: Row[]): Row[] {
  const size = Number(query.get('per_page') ?? '20');
  const start = (Number(query.get('page') ?? '1') - 1) * size;
  const since = query.get('updated_after');
  const updated =
    since === null
      ? rows
      : byUpdate(rows).filter(
          (row) =>
            new Date(updatedOf(row)).getTime() >= new Date(since).getTime(),
        );
  return updated.slice(start, start + size);
}

interface Call {
  data: FakeGitHostData;
  args: readonly string[];
}

function option({ args }: Call, name: string): string | undefined {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
}

function graphqlField({ args }: Call, name: string): string | undefined {
  const prefix = `${name}=`;
  return args.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
}

function blockers(call: Call): unknown {
  const found = fakeBlockersAnswer(call.data, (name) =>
    graphqlField(call, name),
  );
  if ('fail' in found) fail(found.fail);
  return found.answer;
}

function labelEventsPage(call: Call, number: unknown, query: string): Row {
  const size = Number(/timelineItems\(first: (\d+)/.exec(query)?.[1] ?? '100');
  const start = Number(graphqlField(call, 'events') ?? '0');
  const events = call.data.labelEvents?.[String(number)] ?? [];
  return {
    nodes: events.slice(start, start + size),
    pageInfo: {
      hasNextPage: start + size < events.length,
      endCursor: String(start + size),
    },
  };
}

function stateEventsPage({ data }: Call, number: unknown, query: string): Row {
  const size = Number(
    /stateEvents: timelineItems\(first: (\d+)/.exec(query)?.[1] ?? '100',
  );
  const events = data.stateEvents?.[String(number)] ?? [];
  return {
    nodes: events.slice(0, size).map((event) => ({
      __typename: event.state === 'closed' ? 'ClosedEvent' : 'ReopenedEvent',
      createdAt: event.at,
    })),
  };
}

function githubIssuesPage(call: Call, query: string): Row {
  const size = Number(/first: (\d+)/.exec(query)?.[1] ?? '100');
  const since = graphqlField(call, 'since');
  const start = Number(graphqlField(call, 'after') ?? '0');
  const rows = byUpdate(call.data.issues).filter(
    (row) =>
      since === undefined ||
      new Date(updatedOf(row)).getTime() >= new Date(since).getTime(),
  );
  const page = rows.slice(start, start + size);
  return {
    nodes: page.map((row) => ({
      number: row['number'],
      stateEvents: stateEventsPage(call, row['number'], query),
      labelEvents: labelEventsPage(call, row['number'], query),
    })),
    pageInfo: {
      hasNextPage: start + size < rows.length,
      endCursor: String(start + size),
    },
  };
}

function githubGraphql(call: Call): unknown {
  const query = graphqlField(call, 'query') ?? '';
  const owner = graphqlField(call, 'owner') ?? '';
  if (`${owner}/${graphqlField(call, 'name') ?? ''}` !== call.data.repository) {
    fail('GraphQL: Could not resolve to a Repository with the name.');
  }
  if (query.includes('blockedBy(')) return blockers(call);
  const issue = graphqlField(call, 'number');
  if (issue !== undefined) {
    return {
      data: {
        repository: {
          issue: { labelEvents: labelEventsPage(call, issue, query) },
        },
      },
    };
  }
  return { data: { repository: { issues: githubIssuesPage(call, query) } } };
}

function githubMilestones({ data }: Call, endpoint: string): unknown {
  const url = new URL(endpoint, 'https://github.invalid/');
  if (url.pathname !== `/repos/${data.repository}/milestones`) {
    httpFail(404, 'Not Found');
  }
  return gitlabPage(url.searchParams, data.milestones ?? []);
}

function githubList(call: Call, rows: Row[]): Row[] {
  const search = option(call, '--search') ?? '';
  const match = /updated:(>=|>)(\S+)/.exec(search);
  const limit = Number(option(call, '--limit') ?? '30');
  const found = byUpdate(rows).filter((row) => {
    if (match === null) return true;
    const updated = new Date(updatedOf(row)).getTime();
    const since = new Date(match[2] ?? '').getTime();
    return match[1] === '>=' ? updated >= since : updated > since;
  });
  return found.slice(0, limit);
}

function githubApi(call: Call): unknown {
  const { data, args } = call;
  if (args[1] === 'graphql') return githubGraphql(call);
  return (
    githubIssueAnswer(data, args) ??
    githubPullAnswer(data, args) ??
    githubMilestones(call, args[1] ?? '')
  );
}

function viewedNumber(args: readonly string[]): string | undefined {
  const second = args[2];
  return second?.startsWith('--') === true ? args.at(-1) : second;
}

function github(call: Call): unknown {
  const { data, args } = call;
  if (args[0] === 'api') return githubApi(call);
  if (option(call, '--repo') !== data.repository) {
    fail(
      `GraphQL: Could not resolve to a Repository with the name '${option(call, '--repo') ?? ''}'.`,
    );
  }
  const [kind, verb] = args;
  const number = viewedNumber(args);
  const rows = kind === 'issue' ? data.issues : data.requests;
  if (verb !== 'view') return githubList(call, rows);
  const row = rows.find((candidate) => String(candidate['number']) === number);
  if (row === undefined) fail(`no pull requests found for ${number ?? ''}`);
  return row;
}

function stateEvents(data: FakeGitHostData, iid: string | undefined): Row[] {
  return (data.stateEvents?.[iid ?? ''] ?? []).map((event) => ({
    state: event.state,
    created_at: event.at,
  }));
}

function issueAnswer(
  data: FakeGitHostData,
  [iid, sub]: (string | undefined)[],
  query: URLSearchParams,
): unknown {
  if (iid === undefined) return gitlabPage(query, byUpdate(data.issues));
  return sub === 'resource_label_events'
    ? gitlabPage(query, data.labelEvents?.[iid] ?? [])
    : gitlabPage(query, stateEvents(data, iid));
}

function requestAnswer(
  data: FakeGitHostData,
  [iid, sub]: (string | undefined)[],
  query: URLSearchParams,
): unknown {
  if (iid === undefined) return gitlabPage(query, byUpdate(data.requests));
  const request = data.requests.find((row) => String(row['iid']) === iid);
  if (request === undefined) fail('404 Not found');
  if (sub === 'notes') return gitlabPage(query, data.notes?.[iid] ?? []);
  return sub === 'closes_issues'
    ? gitlabPage(query, data.closes?.[iid] ?? [])
    : request;
}

function gitlab({ data, args }: Call): unknown {
  const [verb, endpoint = ''] = args;
  if (verb !== 'api') fail(`unknown command "${verb ?? ''}" for "glab"`);
  if (endpoint === 'graphql') return blockers({ data, args });
  const url = new URL(endpoint, 'https://gitlab.invalid/');
  const prefix = `/projects/${encodeURIComponent(data.repository)}/`;
  if (!url.pathname.startsWith(prefix)) fail('404 Project Not Found');
  const [name, ...rest] = url.pathname.slice(prefix.length).split('/');
  const query = url.searchParams;
  if (name === 'issues') return issueAnswer(data, rest, query);
  if (name === 'labels') return gitlabPage(query, data.labels ?? []);
  if (name === 'milestones') return gitlabPage(query, data.milestones ?? []);
  return requestAnswer(data, rest, query);
}

/**
 * Answers one call to the fake `gh` or `glab` of a fake git host whose data file sits in `root`,
 * as the spawned fake CLI does, so tests that only read what a collection stores can skip the process.
 */
export function fakeCliAnswer(
  data: FakeGitHostData,
  root: string,
  given: readonly string[],
): FakeCliAnswer {
  const args = withoutHostnameArgs(given);
  const head = given.includes('--include') ? 'HTTP/2.0 200 OK\r\n\r\n' : '';
  try {
    const factory = fakeFactoryAnswer(data, root, args);
    if (factory !== undefined) {
      if (factory.status !== 200) httpFail(factory.status, 'Not Found');
      return { code: 0, stdout: head + factory.text };
    }
    if (data.fail !== undefined) fail(data.fail);
    if (data.hang === true) return { hang: true };
    const call = { data, args };
    const value = data.host === 'github' ? github(call) : gitlab(call);
    return { code: 0, stdout: JSON.stringify(value) };
  } catch (error) {
    if (error instanceof Exit) return { code: 1, stderr: error.stderr };
    throw error;
  }
}
