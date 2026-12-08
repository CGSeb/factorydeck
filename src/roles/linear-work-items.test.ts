import { describe, expect, it } from 'vitest';
import { workItemOf } from './config.ts';
import {
  compiledWorkItemRule,
  defaultWorkItemRules,
} from './default-work-items.ts';

function workItemsOf(team: string | null) {
  return {
    roles: [],
    workItems: defaultWorkItemRules(team).map(compiledWorkItemRule),
  };
}

describe('the default work item rules of a project', () => {
  it('keeps #(\\d+) after the marker rule for a git host project', () => {
    expect(
      defaultWorkItemRules(null).map(({ from, pattern }) => [from, pattern]),
    ).toMatchInlineSnapshot(`
        [
          [
            "marker",
            "^Work item: (?:#(?=\\d)|(?=[A-Z]))(\\d+|[A-Z][A-Z0-9]{0,9}-[1-9][0-9]{0,8})(?: \\((?<role>[a-z][a-z0-9-]*)\\))?$",
          ],
          [
            "description",
            "#(\\d+)",
          ],
          [
            "title",
            "#(\\d+)",
          ],
        ]
      `);
  });

  it('gives a Linear project the key pattern of its team in description and title', () => {
    const pattern =
      '(?:#(?=\\d)|\\b(?=ENG-))(\\d+|ENG-[1-9][0-9]{0,8}(?![0-9]))';
    expect(defaultWorkItemRules('ENG')).toEqual([
      defaultWorkItemRules(null)[0],
      { from: 'description', pattern },
      { from: 'title', pattern },
    ]);
  });

  it.each([
    [{ description: 'Worker for ENG-123', branch: '' }, 'ENG-123'],
    [{ title: 'ENG-123 export', branch: '' }, 'ENG-123'],
    [{ description: 'Worker for #12', branch: '' }, '12'],
    [{ title: 'Fix #12 now', branch: '' }, '12'],
    [{ description: 'Worker for OPS-4', branch: '' }, null],
    [{ description: 'Worker for eng-123', branch: '' }, null],
    [{ description: 'Worker for ENG-0', branch: '' }, null],
    [{ title: 'ENG-1234567890', branch: '' }, null],
    [{ title: 'XENG-12', branch: '' }, null],
  ])('reads %j as %s for team ENG', (texts, expected) => {
    expect(workItemOf(workItemsOf('ENG'), texts)).toBe(expected);
  });

  it('reads no key with the git host defaults', () => {
    expect(
      workItemOf(workItemsOf(null), {
        description: 'Worker for ENG-123',
        branch: '',
      }),
    ).toBeNull();
  });
});
