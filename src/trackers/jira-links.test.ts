import { describe, expect, it } from 'vitest';
import { jiraBlockedBy } from './jira-links.ts';

function link(
  type: string,
  side: 'inwardIssue' | 'outwardIssue',
  key: string,
): Record<string, unknown> {
  return {
    id: `${type}-${side}-${key}`,
    type: { name: type, inward: 'is blocked by', outward: 'blocks' },
    [side]: { key },
  };
}

describe('the blockers of a Jira ticket', () => {
  it('are the inward issues of its Blocks links, in the order Jira gives them', () => {
    expect(
      jiraBlockedBy(
        [
          link('Blocks', 'inwardIssue', 'ABC-9'),
          link('Blocks', 'outwardIssue', 'ABC-3'),
          link('Relates', 'inwardIssue', 'ABC-4'),
          link('blocks', 'inwardIssue', 'ABC-5'),
          link('Blocks', 'inwardIssue', 'ABC-2'),
        ],
        'ABC-1',
      ),
    ).toEqual(['ABC-9', 'ABC-2']);
  });

  it('drop a link of the ticket to itself, a key listed twice and what is not a key', () => {
    expect(
      jiraBlockedBy(
        [
          link('Blocks', 'inwardIssue', 'ABC-1'),
          link('Blocks', 'inwardIssue', 'ABC-2'),
          link('Blocks', 'inwardIssue', 'ABC-2'),
          link('Blocks', 'inwardIssue', '12'),
          link('Blocks', 'inwardIssue', 'abc 3'),
          { type: { name: 'Blocks' } },
          'not a link',
        ],
        'ABC-1',
      ),
    ).toEqual(['ABC-2']);
  });

  it('are empty without links', () => {
    expect(jiraBlockedBy(undefined, 'ABC-1')).toEqual([]);
    expect(jiraBlockedBy({}, 'ABC-1')).toEqual([]);
  });
});
