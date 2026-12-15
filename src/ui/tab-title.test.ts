import { describe, expect, it } from 'vitest';
import {
  APP_TITLE,
  issueTabName,
  pathTitle,
  screenTitle,
  tabTitle,
} from './tab-title.ts';

describe('the tab title of a path', () => {
  it.each([
    ['/', 'Overview'],
    ['/features', 'Features'],
    ['/bugs', 'Bugs'],
    ['/frictions', 'Frictions'],
    ['/sessions', 'Sessions'],
    ['/jobs', 'Jobs'],
    ['/runners', 'Runners'],
    ['/team', 'Team'],
    ['/projects', 'Projects'],
    ['/trackers', 'Issue trackers'],
    ['/account/cli', 'CLI connections'],
    ['/stats', 'Stats'],
    ['/stats/skills', 'Stats: Skills'],
    ['/stats/jobs', 'Stats: Jobs'],
    ['/features/12', '#12'],
    ['/bugs/7/', '#7'],
    ['/jobs/3', 'Job'],
    ['/sessions/abc', 'Session'],
    ['/stats/skills/kit%3Areview', 'kit:review'],
    ['/stats/skills/100%25', '100%'],
    ['/stats/skills/bad%E0', 'bad%E0'],
    ['/projects/atlas', 'atlas'],
    ['/projects/atlas/rules', 'atlas'],
    ['/projects/atlas/rules/x', 'atlas'],
  ])('names %s %s', (path, name) => {
    expect(pathTitle(path)).toBe(name);
  });

  it.each(['/nowhere', '/stats/other', '/features/1/more', '/setup'])(
    'names no page for %s',
    (path) => {
      expect(pathTitle(path)).toBeUndefined();
    },
  );

  it('puts the name before FactoryDeck, with a middle dot', () => {
    expect(tabTitle('Jobs')).toBe('Jobs · FactoryDeck');
    expect(tabTitle(undefined)).toBe(APP_TITLE);
    expect(tabTitle('')).toBe(APP_TITLE);
  });

  it('keeps a heading that already names FactoryDeck whole', () => {
    expect(screenTitle('Sign in to FactoryDeck')).toBe(
      'Sign in to FactoryDeck',
    );
    expect(screenTitle('Choose a new password')).toBe(
      'Choose a new password · FactoryDeck',
    );
  });

  it('puts the number before a trimmed issue title, and nothing for an empty one', () => {
    expect(issueTabName('12', '  Export button ')).toBe('#12 Export button');
    expect(issueTabName('12', '   ')).toBeUndefined();
    expect(issueTabName('12', null)).toBeUndefined();
  });

  it('keeps a long title whole', () => {
    const long = 'A'.repeat(400);
    expect(tabTitle(issueTabName('5', long))).toBe(`#5 ${long} · FactoryDeck`);
  });

  it('keeps markup as plain text', () => {
    expect(tabTitle(issueTabName('5', '<b>Bold</b> &amp;'))).toBe(
      '#5 <b>Bold</b> &amp; · FactoryDeck',
    );
  });
});
