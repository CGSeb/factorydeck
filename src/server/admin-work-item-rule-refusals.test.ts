import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_WORK_ITEM_RULES } from '../roles/default-work-items.ts';
import { type AuthHarness, authHarness } from '../test/auth-app.ts';
import { roleRuleClient } from '../test/role-rule-client.ts';

let h: AuthHarness;

beforeEach(async () => {
  h = await authHarness({ linkRoots: false });
});

afterEach(async () => {
  await h.close();
});

const {
  manager,
  added,
  stored,
  put,
  refusal: answer,
} = roleRuleClient(() => h, 'work_item');

function rule(from: unknown, pattern?: unknown): Record<string, unknown> {
  return pattern === undefined ? { from } : { from, pattern };
}

const SOURCE = 'Use marker, description, branch or title';
const NAMED = 'The only named group allowed is "role"';

describe('PUT /api/admin/projects/<id>/rules/work_item refusals', () => {
  it.each([
    [[{ pattern: '#(\\d+)' }], SOURCE, 'from'],
    [[rule(null, '#(\\d+)')], SOURCE, 'from'],
    [[rule('body', '#(\\d+)')], SOURCE, 'from'],
    [[rule('Title', '#(\\d+)')], SOURCE, 'from'],
    [[rule('body', '(')], SOURCE, 'from'],
    [['title'], SOURCE, 'from'],
    [[rule('title')], 'Pattern is required', 'pattern'],
    [[rule('title', null)], 'Pattern is required', 'pattern'],
    [[rule('title', '')], 'Pattern is required', 'pattern'],
    [[rule('title', 5)], 'Not a valid regular expression: not text', 'pattern'],
    [[rule('title', '('.repeat(501))], 'At most 500 characters', 'pattern'],
    [
      [rule('title', '#\\d+')],
      'Needs exactly one capture group, found 0',
      'pattern',
    ],
    [
      [rule('branch', '(#)(\\d+)')],
      'Needs exactly one capture group, found 2',
      'pattern',
    ],
    [[rule('description', '#(?<issue>\\d+)')], NAMED, 'pattern'],
    [
      [rule('title', '#(?<role>\\d+)')],
      'Only a marker rule may have a "role" group',
      'pattern',
    ],
    [
      [rule('marker', 'Work item: #\\d+')],
      'Needs exactly one unnamed capture group, found 0',
      'pattern',
    ],
    [
      [rule('marker', '#(\\d+) (\\w+)')],
      'Needs exactly one unnamed capture group, found 2',
      'pattern',
    ],
    [
      [rule('marker', '#(?<role>\\d+)')],
      'Needs exactly one unnamed capture group, found 0',
      'pattern',
    ],
    [[rule('marker', '#(\\d+) (?<agent>\\w+)')], NAMED, 'pattern'],
    [
      [rule('marker', '#(\\d+) (?<é>\\w+)')],
      'Its capture groups could not be read',
      'pattern',
    ],
    [
      [rule('title', '#(?<é>\\d+)')],
      'Its capture groups could not be read',
      'pattern',
    ],
  ])('refuses %j with %s on %s', async (rules, error, field) => {
    const cookie = await manager();
    const id = await added(cookie);
    expect(await answer(id, { rules }, cookie)).toEqual({
      error,
      rule: 0,
      field,
    });
    expect(await stored(cookie, id)).toEqual(DEFAULT_WORK_ITEM_RULES);
  });

  it('refuses a pattern that does not compile with its reason', async () => {
    const cookie = await manager();
    const id = await added(cookie);
    const refused = await answer(id, { rules: [rule('title', '(')] }, cookie);
    expect(refused).toMatchObject({ rule: 0, field: 'pattern' });
    expect(JSON.stringify(refused)).toMatch(
      /"error":"Not a valid regular expression: [^"]*Unterminated group"/,
    );
  });

  it('accepts a pattern of 500 characters', async () => {
    const cookie = await manager();
    const id = await added(cookie);
    const pattern = `#(\\d+)${'x'.repeat(494)}`;
    expect(pattern).toHaveLength(500);
    const response = await put(id, { rules: [rule('title', pattern)] }, cookie);
    expect(response.status).toBe(200);
  });

  it('names the first failing rule in list order, and its first failing field', async () => {
    const cookie = await manager();
    const id = await added(cookie);
    const rules = [
      rule('title', '#(\\d+)'),
      rule('body', '('),
      rule('title', '#\\d+'),
    ];
    expect(await answer(id, { rules }, cookie)).toEqual({
      error: SOURCE,
      rule: 1,
      field: 'from',
    });
    expect(
      await answer(
        id,
        { rules: [rule('title', '#(\\d+)'), rule('title', '(#)(\\d+)')] },
        cookie,
      ),
    ).toEqual({
      error: 'Needs exactly one capture group, found 2',
      rule: 1,
      field: 'pattern',
    });
  });

  it.each([
    [{}, 'Give a list of rules'],
    [{ rules: null }, 'Give a list of rules'],
    [{ rules: 'title' }, 'Give a list of rules'],
    [{ rules: { from: 'title' } }, 'Give a list of rules'],
    ['[]', 'Give a list of rules'],
    [
      { rules: Array.from({ length: 51 }, () => rule('title', '#(\\d+)')) },
      'At most 50 rules',
    ],
  ])('refuses the body %j on rules, with no rule', async (body, error) => {
    const cookie = await manager();
    const id = await added(cookie);
    expect(await answer(id, body, cookie)).toEqual({ error, field: 'rules' });
    expect(await stored(cookie, id)).toEqual(DEFAULT_WORK_ITEM_RULES);
  });

  it('accepts 50 rules', async () => {
    const cookie = await manager();
    const id = await added(cookie);
    const rules = Array.from({ length: 50 }, () => rule('title', '#(\\d+)'));
    const response = await put(id, { rules }, cookie);
    expect(response.status).toBe(200);
    expect(await stored(cookie, id)).toHaveLength(50);
  });
});
