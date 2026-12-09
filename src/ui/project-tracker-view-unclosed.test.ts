import { describe, expect, it } from 'vitest';
import {
  gitHostTracker,
  jiraFactory,
  jiraTracker,
  linearTracker,
} from './project-tracker-fixtures.ts';
import type { ProjectTracker } from './project-tracker-api.ts';
import {
  browseUrl,
  unclosedText,
  unclosedWarning,
} from './project-tracker-view.ts';

const SITE = 'https://acme.atlassian.net';

function keysOf(count: number): string[] {
  return Array.from(
    { length: count },
    (_, index) => `ABC-${String(index + 1)}`,
  );
}

function withDone(unclosed: string[], done: string | null): ProjectTracker {
  return jiraTracker({ unclosed, factory: { ...jiraFactory, done } });
}

function textOf(tracker: ProjectTracker): string | undefined {
  const warning = unclosedWarning(tracker);
  return warning === undefined ? undefined : unclosedText(warning);
}

describe('the unclosed Jira tickets warning', () => {
  it('names one key with the singular wording and tracker.done as stored', () => {
    expect(textOf(withDone(['ABC-12'], 'Done'))).toBe(
      'No Jira transition leads to Done for ABC-12: this merged ticket stays open. Add the transition to its workflow; FactoryDeck tries again after each collection.',
    );
    expect(textOf(withDone(['ABC-12'], 'shipped'))).toBe(
      'No Jira transition leads to shipped for ABC-12: this merged ticket stays open. Add the transition to its workflow; FactoryDeck tries again after each collection.',
    );
  });

  it('names several keys in the stored order with the plural wording', () => {
    expect(textOf(withDone(['ABC-12', 'ABC-15'], 'Done'))).toBe(
      'No Jira transition leads to Done for ABC-12, ABC-15: these merged tickets stay open. Add the transition to their workflow; FactoryDeck tries again after each collection.',
    );
    expect(textOf(withDone(['ABC-15', 'ABC-12'], 'Done'))).toContain(
      'for ABC-15, ABC-12:',
    );
  });

  it('reads « a done status » without tracker.done, or before factory.yml is read', () => {
    expect(textOf(withDone(['ABC-12', 'ABC-15'], null))).toBe(
      'No Jira transition leads to a done status for ABC-12, ABC-15: these merged tickets stay open. Add the transition to their workflow; FactoryDeck tries again after each collection.',
    );
    expect(textOf(withDone(['ABC-12'], null))).toBe(
      'No Jira transition leads to a done status for ABC-12: this merged ticket stays open. Add the transition to its workflow; FactoryDeck tries again after each collection.',
    );
    expect(
      textOf(jiraTracker({ unclosed: ['ABC-12'], factory: null })),
    ).toContain('leads to a done status for ABC-12:');
  });

  it('names 5 keys at most, then « and N more »', () => {
    expect(textOf(withDone(keysOf(5), 'Done'))).toBe(
      'No Jira transition leads to Done for ABC-1, ABC-2, ABC-3, ABC-4, ABC-5: these merged tickets stay open. Add the transition to their workflow; FactoryDeck tries again after each collection.',
    );
    expect(textOf(withDone(keysOf(6), 'Done'))).toContain(
      'for ABC-1, ABC-2, ABC-3, ABC-4, ABC-5 and 1 more: these merged tickets',
    );
    const eight = unclosedWarning(withDone(keysOf(8), null));
    expect(eight?.keys.map(({ key }) => key)).toEqual(keysOf(5));
    expect(eight?.more).toBe(3);
    expect(eight === undefined ? undefined : unclosedText(eight)).toBe(
      'No Jira transition leads to a done status for ABC-1, ABC-2, ABC-3, ABC-4, ABC-5 and 3 more: these merged tickets stay open. Add the transition to their workflow; FactoryDeck tries again after each collection.',
    );
  });

  it("links each named key to the ticket on the connection's site", () => {
    expect(
      unclosedWarning(withDone(['ABC-12', 'ABC-15'], 'Done'))?.keys,
    ).toEqual([
      { key: 'ABC-12', href: `${SITE}/browse/ABC-12` },
      { key: 'ABC-15', href: `${SITE}/browse/ABC-15` },
    ]);
    expect(browseUrl(`${SITE}/`, 'ABC-12')).toBe(`${SITE}/browse/ABC-12`);
    expect(browseUrl(`${SITE}//`, 'ABC-12')).toBe(`${SITE}/browse/ABC-12`);
    expect(browseUrl(`${SITE}/jira`, 'ABC-12')).toBe(
      `${SITE}/jira/browse/ABC-12`,
    );
  });

  it('shows nothing for an empty list, a Linear connection or the git host', () => {
    expect(unclosedWarning(withDone([], 'Done'))).toBeUndefined();
    expect(
      unclosedWarning(linearTracker({ unclosed: ['ENG-12'] })),
    ).toBeUndefined();
    expect(
      unclosedWarning({ ...gitHostTracker(), unclosed: ['ABC-12'] }),
    ).toBeUndefined();
  });
});
