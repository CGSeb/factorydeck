// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MILESTONE_KEY,
  PROJECT_KEY,
  forgetStoredProject,
  restoredProjectOf,
  restoredSearch,
  staleStoredProject,
  storeMilestone,
  storeProject,
  storedSelection,
} from './selection-store.ts';

const BOTH = { project: 'shop', milestone: '2.0' };

describe('restoredSearch', () => {
  it.each([
    ['/', '', '?project=shop&milestone=2.0'],
    ['/features', '?period=7d', '?period=7d&project=shop&milestone=2.0'],
    ['/features/', '?', '?project=shop&milestone=2.0'],
    ['/bugs', '', '?project=shop'],
    ['/stats', '?period=all', '?period=all&project=shop'],
    ['/stats/skills', '', '?project=shop'],
    ['/stats/jobs', '', '?project=shop'],
    ['/frictions', '', '?project=shop'],
    ['/sessions', '?state=waiting', '?state=waiting&project=shop'],
    ['/jobs', '', '?project=shop'],
    ['/runners', '', '?project=shop'],
    ['/team', '', '?project=shop'],
    ['/projects', '', '?project=shop'],
    ['/trackers', '', '?project=shop'],
    ['/account/cli', '', '?project=shop'],
  ])('restores on the list page %s%s', (pathname, search, restored) => {
    expect(restoredSearch(pathname, search, BOTH)).toBe(restored);
  });

  it.each([
    '/features/7',
    '/bugs/3',
    '/sessions/abc',
    '/jobs/12',
    '/stats/skills/review',
    '/projects/shop',
    '/cli',
    '/sign-in',
    '/setup',
  ])('never restores on %s', (pathname) => {
    expect(restoredSearch(pathname, '', BOTH)).toBeUndefined();
  });

  it('lets a parameter of the URL win, empty included', () => {
    expect(restoredSearch('/features', '?project=&milestone=', BOTH)).toBe(
      undefined,
    );
    expect(restoredSearch('/features', '?project=blog', BOTH)).toBe(
      '?project=blog&milestone=2.0',
    );
    expect(restoredSearch('/', '?milestone=none', BOTH)).toBe(
      '?milestone=none&project=shop',
    );
  });

  it('restores nothing from an empty store', () => {
    expect(
      restoredSearch('/features', '', {
        project: undefined,
        milestone: undefined,
      }),
    ).toBeUndefined();
  });

  it('encodes the stored values', () => {
    expect(
      restoredSearch('/', '', { project: 'a b&c', milestone: 'v 2.0' }),
    ).toBe('?project=a+b%26c&milestone=v+2.0');
  });
});

describe('the store', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('writes a choice and removes it on All', () => {
    storeProject('shop');
    storeMilestone('none');
    expect(window.localStorage.getItem(PROJECT_KEY)).toBe('shop');
    expect(window.localStorage.getItem(MILESTONE_KEY)).toBe('none');
    expect(storedSelection()).toEqual({ project: 'shop', milestone: 'none' });
    storeProject(undefined);
    storeMilestone(null);
    expect(window.localStorage.getItem(PROJECT_KEY)).toBeNull();
    expect(window.localStorage.getItem(MILESTONE_KEY)).toBeNull();
  });

  it('trims a milestone and keeps its letter case', () => {
    storeMilestone('  Release 2.0 ');
    expect(storedSelection().milestone).toBe('Release 2.0');
  });

  it('reads a missing, empty or blank value as nothing', () => {
    expect(storedSelection()).toEqual({
      project: undefined,
      milestone: undefined,
    });
    window.localStorage.setItem(PROJECT_KEY, '');
    window.localStorage.setItem(MILESTONE_KEY, '   ');
    expect(storedSelection()).toEqual({
      project: undefined,
      milestone: undefined,
    });
  });

  it('reads nothing and ignores a write when the storage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('Storage disabled');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Storage disabled');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('Storage disabled');
    });
    expect(storedSelection()).toEqual({
      project: undefined,
      milestone: undefined,
    });
    expect(() => {
      storeProject('shop');
      storeMilestone(null);
      forgetStoredProject('shop');
    }).not.toThrow();
  });

  it('forgets the stored project only when it is the one removed', () => {
    storeProject('shop');
    forgetStoredProject('blog');
    expect(storedSelection().project).toBe('shop');
    forgetStoredProject('shop');
    expect(storedSelection().project).toBeUndefined();
  });

  it('names the stored slug that no project of the list has', () => {
    const projects = [{ project: 'shop' }, { project: 'blog' }];
    expect(staleStoredProject(projects)).toBeUndefined();
    storeProject('shop');
    expect(staleStoredProject(projects)).toBeUndefined();
    storeProject('gone');
    expect(staleStoredProject(projects)).toBe('gone');
    expect(staleStoredProject([])).toBe('gone');
  });
});

describe('restoredProjectOf', () => {
  it('reads the project a restore put in the history state', () => {
    expect(restoredProjectOf({ restoredProject: 'shop' })).toBe('shop');
    expect(restoredProjectOf(null)).toBeUndefined();
    expect(restoredProjectOf('shop')).toBeUndefined();
    expect(restoredProjectOf({ restoredProject: 3 })).toBeUndefined();
  });
});
