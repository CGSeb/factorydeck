import { describe, expect, it } from 'vitest';
import { failureMessage } from './types.ts';

function message(reason: string): string {
  return failureMessage({
    name: 'app',
    gitHost: 'github',
    tracker: null,
    reason,
  });
}

describe('failureMessage', () => {
  it('names the tracker, the git host or neither', () => {
    expect(
      failureMessage({
        name: 'app',
        gitHost: null,
        tracker: 'jira',
        reason: 'down',
      }),
    ).toBe('Could not read Jira for app: down.');
    expect(
      failureMessage({
        name: 'app',
        gitHost: null,
        tracker: null,
        reason: 'down',
      }),
    ).toBe('Could not read the git host for app: down.');
  });

  it('ends the reason with one full stop', () => {
    expect(message('gh not found on the server')).toBe(
      'Could not read GitHub for app: gh not found on the server.',
    );
    expect(message('Bad credentials...')).toBe(
      'Could not read GitHub for app: Bad credentials.',
    );
    expect(message('v1.2 is too old.')).toBe(
      'Could not read GitHub for app: v1.2 is too old.',
    );
  });

  it('keeps a long run of dots that a character ends', () => {
    const reason = `${'.'.repeat(10_000)}x`;
    expect(message(reason)).toBe(`Could not read GitHub for app: ${reason}.`);
  });
});
