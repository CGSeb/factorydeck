import { describe, expect, it } from 'vitest';
import { CHECK_QUERY } from '../trackers/linear.ts';
import { BLOCKED_BY_QUERY, BLOCKS_QUERY } from '../trackers/linear-blockers.ts';
import { CYCLES_QUERY } from '../trackers/linear-cycles.ts';
import { LINEAR_PAGE_SIZE } from '../trackers/linear-client.ts';
import {
  INLINE_HISTORY_SIZE,
  ISSUES_AGAIN_QUERY,
  ISSUES_QUERY,
  ISSUE_HISTORY_QUERY,
} from '../trackers/linear-issues.ts';
import {
  OPTIONS_PAGE_SIZE,
  TEAMS_QUERY,
  TEAM_LABELS_QUERY,
  TEAM_PROJECTS_QUERY,
  TEAM_STATES_QUERY,
} from '../trackers/linear-options.ts';
import { PROJECT_CHECK_QUERY } from '../trackers/linear-project.ts';
import { DEMO_LINEAR, fakeLinear } from './fake-linear.ts';
import {
  LINEAR_MAX_COMPLEXITY,
  linearComplexity,
} from './fake-linear-complexity.ts';

const PAGE = { first: LINEAR_PAGE_SIZE, history: INLINE_HISTORY_SIZE };

describe('linearComplexity', () => {
  it('counts 0.1 per property and 1 per object', () => {
    expect(linearComplexity('query Q { viewer { id name } }', {})).toBe(1.2);
  });

  it('multiplies the nodes of a connection by first, from a literal or a variable', () => {
    expect(
      linearComplexity(
        'query Q($first: Int!) { teams(first: $first) { nodes { key } pageInfo { hasNextPage } } }',
        { first: 10 },
      ),
    ).toBeCloseTo(1 + 10 * 1.1 + 1.1);
    expect(
      linearComplexity('query Q { teams(first: 3) { nodes { key } } }', {}),
    ).toBeCloseTo(1 + 3 * 1.1);
  });

  it('takes 50 for a connection without first, and skips arguments and directives', () => {
    expect(
      linearComplexity(
        'query Q($on: Boolean!) { teams(filter: { key: { eq: "ENG" } }) @include(if: $on) { nodes { key } } }',
        { on: true },
      ),
    ).toBeCloseTo(1 + 50 * 1.1);
  });

  it('refuses issues pages carrying 100 labels and 50 history entries each', () => {
    const heavy = ISSUES_QUERY.replace(
      /labels\(first: \d+\)/,
      'labels(first: 100)',
    );
    expect(linearComplexity(heavy, { first: 50, history: 50 })).toBeGreaterThan(
      LINEAR_MAX_COMPLEXITY,
    );
  });

  it.each([
    ['issues', ISSUES_QUERY, PAGE],
    ['issue history', ISSUE_HISTORY_QUERY, PAGE],
    ['issues again', ISSUES_AGAIN_QUERY, PAGE],
    ['blocked by', BLOCKED_BY_QUERY, PAGE],
    ['blocks', BLOCKS_QUERY, PAGE],
    ['cycles', CYCLES_QUERY, PAGE],
    ['check', CHECK_QUERY, {}],
    ['project check', PROJECT_CHECK_QUERY, { withProject: true }],
    ['teams', TEAMS_QUERY, { first: OPTIONS_PAGE_SIZE }],
    ['team projects', TEAM_PROJECTS_QUERY, { first: OPTIONS_PAGE_SIZE }],
    ['team states', TEAM_STATES_QUERY, { first: OPTIONS_PAGE_SIZE }],
    ['team labels', TEAM_LABELS_QUERY, { first: OPTIONS_PAGE_SIZE }],
  ])('keeps the %s query within Linear limit', (_name, query, variables) => {
    expect(linearComplexity(query, variables)).toBeLessThanOrEqual(
      LINEAR_MAX_COMPLEXITY,
    );
  });
});

describe('fakeLinear complexity', () => {
  it('refuses a query over 10,000 points, as Linear does', async () => {
    const answer = await fakeLinear(DEMO_LINEAR)({
      key: DEMO_LINEAR.key,
      query: ISSUES_QUERY,
      variables: { filter: {}, first: 50, history: 250 },
      signal: new AbortController().signal,
    });
    expect(answer.status).toBe(400);
    expect(JSON.stringify(answer.body)).toContain('Query too complex');
  });
});
