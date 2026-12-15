import { describe, expect, it } from 'vitest';
import {
  hasNoGitHostToken,
  isWithin,
  panelScroll,
  settingsTabOf,
  settingsTabPath,
  unsavedTabs,
} from './project-settings-tabs.ts';
import { opensUnderWelcome } from './welcome-routes.ts';

describe('settingsTabOf', () => {
  it.each([
    [undefined, 'general'],
    ['', 'general'],
    ['/', 'general'],
    ['rules', 'rules'],
    ['rules/', 'rules'],
    ['integrations', 'integrations'],
    ['automation', 'automation'],
    ['notifications', 'notifications'],
  ])('opens the tab of %s exactly', (rest, tab) => {
    expect(settingsTabOf(rest)).toEqual({ tab, exact: true });
  });

  it.each([
    'Rules',
    'RULES',
    'nope',
    'rules/x',
    'general',
    'rules//',
    ' rules',
  ])('falls back to General for %s', (rest) => {
    expect(settingsTabOf(rest)).toEqual({ tab: 'general', exact: false });
  });
});

describe('settingsTabPath', () => {
  it('puts General at the base and every other tab under it', () => {
    expect(settingsTabPath('/projects/atlas', 'general')).toBe(
      '/projects/atlas',
    );
    expect(settingsTabPath('/projects/atlas', 'integrations')).toBe(
      '/projects/atlas/integrations',
    );
  });
});

describe('isWithin', () => {
  it('keeps the same slug only', () => {
    expect(isWithin('/projects/atlas', '/projects/atlas')).toBe(true);
    expect(isWithin('/projects/atlas/rules', '/projects/atlas')).toBe(true);
    expect(isWithin('/projects/atlas/', '/projects/atlas')).toBe(true);
    expect(isWithin('/projects/atlas-2', '/projects/atlas')).toBe(false);
    expect(isWithin('/projects/Atlas/rules', '/projects/atlas')).toBe(false);
    expect(isWithin('/projects', '/projects/atlas')).toBe(false);
  });
});

describe('panelScroll', () => {
  it('scrolls the panel up to just under the header only when it starts above it', () => {
    expect(panelScroll(-400, 180)).toBe(-580);
    expect(panelScroll(100, 180)).toBe(-80);
    expect(panelScroll(180, 180)).toBeUndefined();
    expect(panelScroll(500, 180)).toBeUndefined();
    expect(panelScroll(-20, 0)).toBe(-20);
  });
});

describe('unsavedTabs', () => {
  it('maps each tracked change to the tab of its card', () => {
    expect(unsavedTabs({}, false)).toEqual({
      general: false,
      rules: false,
      integrations: false,
      automation: false,
      notifications: false,
    });
    expect(
      unsavedTabs({ workItemRules: true, tracker: true, webhook: true }, true),
    ).toEqual({
      general: true,
      rules: true,
      integrations: true,
      automation: false,
      notifications: true,
    });
    expect(
      unsavedTabs({ rules: true, gitHost: true, automation: true }, false),
    ).toMatchObject({ rules: true, integrations: true, automation: true });
  });
});

describe('hasNoGitHostToken', () => {
  it('is true only without a token of its own and without a stand-in', () => {
    expect(hasNoGitHostToken({ tokenSet: false, tokenSource: null })).toBe(
      true,
    );
    expect(hasNoGitHostToken({ tokenSet: false, tokenSource: 'default' })).toBe(
      false,
    );
    expect(hasNoGitHostToken({ tokenSet: false, tokenSource: 'app' })).toBe(
      false,
    );
    expect(hasNoGitHostToken({ tokenSet: true, tokenSource: 'project' })).toBe(
      false,
    );
    expect(hasNoGitHostToken({ tokenSet: false })).toBe(false);
    expect(hasNoGitHostToken(undefined)).toBe(false);
  });
});

describe('the welcome screen', () => {
  it.each([
    '/projects/atlas',
    '/projects/atlas/',
    '/projects/atlas/rules',
    '/projects/atlas/integrations',
    '/projects/atlas/nope',
    '/projects/atlas/rules/x',
  ])('opens %s under it', (path) => {
    expect(opensUnderWelcome(path)).toBe(true);
  });
});
