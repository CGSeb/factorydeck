import { describe, expect, it } from 'vitest';
import { workItemOf } from './config.ts';
import {
  compiledWorkItemRule,
  defaultWorkItemRules,
} from './default-work-items.ts';

function workItemsOf(key: string) {
  return {
    roles: [],
    workItems: defaultWorkItemRules(key).map(compiledWorkItemRule),
  };
}

describe('the default work item rules of a Jira project', () => {
  it('give the key pattern of its Jira project in description and title', () => {
    const pattern =
      '(?:#(?=\\d)|\\b(?=ABC-))(\\d+|ABC-[1-9][0-9]{0,8}(?![0-9]))';
    expect(defaultWorkItemRules('ABC')).toEqual([
      defaultWorkItemRules(null)[0],
      { from: 'description', pattern },
      { from: 'title', pattern },
    ]);
  });

  it.each([
    [{ description: 'Worker for ABC-45', branch: '' }, 'ABC-45'],
    [{ title: 'ABC-45 export', branch: '' }, 'ABC-45'],
    [{ description: 'Worker for #12', branch: '' }, '12'],
    [{ description: 'Worker for OPS-4', branch: '' }, null],
    [{ description: 'Worker for abc-45', branch: '' }, null],
    [{ description: 'Worker for ABC-0', branch: '' }, null],
  ])('reads %j as %s for the key ABC', (texts, expected) => {
    expect(workItemOf(workItemsOf('ABC'), texts)).toBe(expected);
  });

  it('reads a key with a digit', () => {
    expect(
      workItemOf(workItemsOf('AB2'), {
        description: 'Worker for AB2-7',
        branch: '',
      }),
    ).toBe('AB2-7');
  });
});
