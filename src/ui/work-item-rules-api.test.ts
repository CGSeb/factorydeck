import { describe, expect, it } from 'vitest';
import { DATABASE_UNREACHABLE } from './auth-api.ts';
import {
  workItemRulesLoader,
  workItemRulesSaver,
  workItemRulesUrl,
} from './work-item-rules-api.ts';

const rules = [
  { from: 'marker', pattern: '^Work item: #(\\d+)$' },
  { from: 'title', pattern: '#(\\d+)' },
] as const;

const builtIn = [
  { from: 'marker', pattern: '^Work item: #(\\d+)$' },
  { from: 'description', pattern: '#(\\d+)' },
];

function answering(
  status: number,
  body: unknown,
  seen: { url?: string; init?: RequestInit } = {},
): typeof fetch {
  return (input, init) => {
    seen.url = typeof input === 'string' ? input : '';
    if (init !== undefined) seen.init = init;
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
    );
  };
}

describe('workItemRulesLoader', () => {
  it('reads the added and the built-in work item rules of a project in order', async () => {
    const seen: { url?: string } = {};
    const body = { status: 'ok', refreshSeconds: 30, rules, builtIn };
    await expect(
      workItemRulesLoader(answering(200, body, seen))(7),
    ).resolves.toEqual(body);
    expect(seen.url).toBe('/api/admin/projects/7/rules/work_item');
    expect(workItemRulesUrl(7)).toBe(seen.url);
  });

  it('answers nothing without readable built-in rules', async () => {
    for (const malformed of [undefined, [{ from: 'commit', pattern: 'x' }]]) {
      await expect(
        workItemRulesLoader(
          answering(200, {
            status: 'ok',
            refreshSeconds: 30,
            rules,
            builtIn: malformed,
          }),
        )(7),
      ).resolves.toBeUndefined();
    }
  });

  it('keeps only from and pattern of each rule', async () => {
    const body = {
      status: 'ok',
      refreshSeconds: 30,
      rules: [{ from: 'branch', pattern: '^feat/(\\d+)', extra: true }],
      builtIn,
    };
    await expect(workItemRulesLoader(answering(200, body))(1)).resolves.toEqual(
      {
        status: 'ok',
        refreshSeconds: 30,
        rules: [{ from: 'branch', pattern: '^feat/(\\d+)' }],
        builtIn,
      },
    );
  });

  it('answers nothing for a rule of an unknown source or without a pattern', async () => {
    for (const rule of [
      { from: 'commit', pattern: '#(\\d+)' },
      { from: 'title', pattern: null },
      { pattern: '#(\\d+)' },
    ]) {
      await expect(
        workItemRulesLoader(
          answering(200, {
            status: 'ok',
            refreshSeconds: 30,
            rules: [rule],
            builtIn,
          }),
        )(1),
      ).resolves.toBeUndefined();
    }
  });

  it('turns a 503 into unreachable and a 404 into missing', async () => {
    await expect(
      workItemRulesLoader(
        answering(503, { status: 'unreachable', refreshSeconds: 30 }),
      )(1),
    ).resolves.toEqual({ status: 'unreachable', refreshSeconds: 30 });
    await expect(
      workItemRulesLoader(answering(404, { error: 'Not found' }))(1),
    ).resolves.toEqual({ status: 'missing', refreshSeconds: 10 });
  });
});

describe('workItemRulesSaver', () => {
  it('puts the rules and answers the rules saved', async () => {
    const seen: { url?: string; init?: RequestInit } = {};
    const save = workItemRulesSaver(answering(200, { rules }, seen));
    await expect(save(3, [...rules])).resolves.toEqual({
      status: 'saved',
      rules,
    });
    expect(seen.url).toBe('/api/admin/projects/3/rules/work_item');
    expect(seen.init?.method).toBe('PUT');
    expect(
      JSON.parse(typeof seen.init?.body === 'string' ? seen.init.body : ''),
    ).toEqual({ rules });
  });

  it('reads a refusal of from, of pattern and of the whole list', async () => {
    for (const field of ['from', 'pattern'] as const) {
      await expect(
        workItemRulesSaver(answering(400, { error: 'Bad', rule: 1, field }))(
          3,
          [...rules],
        ),
      ).resolves.toEqual({
        status: 'invalid',
        field,
        rule: 1,
        message: 'Bad',
      });
    }
    await expect(
      workItemRulesSaver(
        answering(400, { error: 'At most 50 rules', field: 'rules' }),
      )(3, [...rules]),
    ).resolves.toEqual({
      status: 'invalid',
      field: 'rules',
      rule: undefined,
      message: 'At most 50 rules',
    });
  });

  it('shows a role rule field or a failure under the section', async () => {
    await expect(
      workItemRulesSaver(
        answering(400, { error: 'Odd', rule: 0, field: 'name' }),
      )(3, []),
    ).resolves.toEqual({ status: 'failed', message: 'Odd' });
    await expect(
      workItemRulesSaver(answering(503, {}))(3, [...rules]),
    ).resolves.toEqual({ status: 'failed', message: DATABASE_UNREACHABLE });
    await expect(
      workItemRulesSaver(answering(404, {}))(3, [...rules]),
    ).resolves.toEqual({ status: 'missing' });
  });
});
