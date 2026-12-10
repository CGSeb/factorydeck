// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from 'vitest';
import type { ListGroup } from './features-list.ts';
import {
  type GroupFoldsConfig,
  groupFoldsKey,
  readGroupFolds,
  useGroupFolds,
  writeGroupFolds,
} from './group-folds.ts';
import {
  ISSUE_GROUP_FOLDS,
  LEGACY_COLLAPSED_GROUPS_KEY,
} from './issue-groups-state.ts';

const KEY = 'factorydeck.features.groups';

function blockStorage(method: 'getItem' | 'setItem'): void {
  const spy = vi.spyOn(window.localStorage, method).mockImplementation(() => {
    throw new Error('blocked');
  });
  onTestFinished(() => {
    spy.mockRestore();
  });
}

function stored(): string | null {
  return window.localStorage.getItem(KEY);
}

function expandedOf(
  foldOf: (group: ListGroup) => { expanded: boolean },
): Record<ListGroup, boolean> {
  return {
    'in-review': foldOf('in-review').expanded,
    working: foldOf('working').expanded,
    ready: foldOf('ready').expanded,
    backlog: foldOf('backlog').expanded,
    merged: foldOf('merged').expanded,
    closed: foldOf('closed').expanded,
    unknown: foldOf('unknown').expanded,
  };
}

function renderFolds(selected: ListGroup | null = null) {
  return renderHook(
    ({ stage }: { stage: ListGroup | null }) =>
      useGroupFolds(ISSUE_GROUP_FOLDS, stage),
    { initialProps: { stage: selected } },
  );
}

function toggle(
  result: { current: (group: ListGroup) => { onToggle?: () => void } },
  group: ListGroup,
): void {
  act(() => {
    result.current(group).onToggle?.();
  });
}

describe('group folds', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  afterEach(cleanup);

  it('names the key after the page', () => {
    expect(groupFoldsKey('features')).toBe(KEY);
    expect(groupFoldsKey('bugs')).toBe('factorydeck.bugs.groups');
  });

  it('folds the ended groups by default and writes nothing', () => {
    const { result } = renderFolds();
    expect(expandedOf(result.current)).toEqual({
      'in-review': true,
      working: true,
      ready: true,
      backlog: true,
      merged: false,
      closed: false,
      unknown: true,
    });
    expect(window.localStorage.length).toBe(0);
  });

  it('remembers each toggled group, in list order', () => {
    const { result } = renderFolds();
    toggle(result, 'merged');
    toggle(result, 'ready');
    expect(stored()).toBe('{"ready":"folded","merged":"open"}');
    expect(result.current('merged').expanded).toBe(true);
    expect(result.current('ready').expanded).toBe(false);
    const reloaded = renderFolds();
    expect(reloaded.result.current('merged').expanded).toBe(true);
    expect(reloaded.result.current('ready').expanded).toBe(false);
    expect(reloaded.result.current('closed').expanded).toBe(false);
  });

  it('keeps a group toggled back to its default and removes the empty key', () => {
    const { result } = renderFolds();
    toggle(result, 'merged');
    toggle(result, 'merged');
    expect(stored()).toBe('{"merged":"folded"}');
    writeGroupFolds(ISSUE_GROUP_FOLDS, {});
    expect(stored()).toBeNull();
  });

  it('shows a selected group as a plain label and keeps its choice', () => {
    const { result, rerender } = renderFolds();
    toggle(result, 'working');
    rerender({ stage: 'working' });
    expect(result.current('working')).toEqual({ expanded: true });
    rerender({ stage: 'merged' });
    expect(result.current('merged')).toEqual({ expanded: true });
    expect(stored()).toBe('{"working":"folded"}');
    rerender({ stage: null });
    expect(result.current('working').expanded).toBe(false);
    expect(result.current('merged').expanded).toBe(false);
  });

  it.each(['not json', '["merged"]', '"merged"', 'null', '3', '{}'])(
    'counts %j as no choice',
    (value) => {
      window.localStorage.setItem(KEY, value);
      expect(readGroupFolds(ISSUE_GROUP_FOLDS)).toEqual({});
    },
  );

  it('keeps the valid entries and drops the others at the next write', () => {
    window.localStorage.setItem(
      KEY,
      '{"sepia":"open","ready":"folded","working":true,"merged":"open","closed":"OPEN"}',
    );
    expect(readGroupFolds(ISSUE_GROUP_FOLDS)).toEqual({
      ready: 'folded',
      merged: 'open',
    });
    const { result } = renderFolds();
    expect(result.current('closed').expanded).toBe(false);
    toggle(result, 'unknown');
    expect(stored()).toBe(
      '{"ready":"folded","merged":"open","unknown":"folded"}',
    );
  });

  it('ignores inherited keys of the stored object', () => {
    window.localStorage.setItem(KEY, '{"__proto__":{"ready":"folded"}}');
    expect(readGroupFolds(ISSUE_GROUP_FOLDS)).toEqual({});
  });

  describe('migration from the folded list', () => {
    it('turns each valid group into a folded choice', () => {
      window.localStorage.setItem(
        LEGACY_COLLAPSED_GROUPS_KEY,
        '["merged","sepia",3,"ready"]',
      );
      expect(readGroupFolds(ISSUE_GROUP_FOLDS)).toEqual({
        ready: 'folded',
        merged: 'folded',
      });
      expect(stored()).toBe('{"ready":"folded","merged":"folded"}');
      expect(
        window.localStorage.getItem(LEGACY_COLLAPSED_GROUPS_KEY),
      ).toBeNull();
    });

    it('keeps the new key when both exist', () => {
      window.localStorage.setItem(KEY, '{"merged":"open"}');
      window.localStorage.setItem(LEGACY_COLLAPSED_GROUPS_KEY, '["ready"]');
      expect(readGroupFolds(ISSUE_GROUP_FOLDS)).toEqual({ merged: 'open' });
      expect(stored()).toBe('{"merged":"open"}');
      expect(
        window.localStorage.getItem(LEGACY_COLLAPSED_GROUPS_KEY),
      ).toBeNull();
    });

    it.each(['not json', '{"ready":true}', '"ready"', '[]', '["sepia"]'])(
      'removes %j and counts it as no choice',
      (value) => {
        window.localStorage.setItem(LEGACY_COLLAPSED_GROUPS_KEY, value);
        expect(readGroupFolds(ISSUE_GROUP_FOLDS)).toEqual({});
        expect(window.localStorage.length).toBe(0);
      },
    );

    it('needs a legacy key to migrate', () => {
      const config: GroupFoldsConfig<ListGroup> = {
        page: 'features',
        groups: ISSUE_GROUP_FOLDS.groups,
        folded: ISSUE_GROUP_FOLDS.folded,
      };
      window.localStorage.setItem(LEGACY_COLLAPSED_GROUPS_KEY, '["ready"]');
      expect(readGroupFolds(config)).toEqual({});
      expect(window.localStorage.getItem(LEGACY_COLLAPSED_GROUPS_KEY)).toBe(
        '["ready"]',
      );
    });

    it('keeps the old key and applies it when the new one cannot be written', () => {
      window.localStorage.setItem(LEGACY_COLLAPSED_GROUPS_KEY, '["ready"]');
      blockStorage('setItem');
      expect(readGroupFolds(ISSUE_GROUP_FOLDS)).toEqual({ ready: 'folded' });
      expect(window.localStorage.getItem(LEGACY_COLLAPSED_GROUPS_KEY)).toBe(
        '["ready"]',
      );
    });
  });

  describe('without storage', () => {
    it('starts from the defaults when it cannot be read', () => {
      window.localStorage.setItem(KEY, '{"merged":"open"}');
      blockStorage('getItem');
      const { result } = renderFolds();
      expect(result.current('merged').expanded).toBe(false);
      toggle(result, 'merged');
      expect(result.current('merged').expanded).toBe(true);
    });

    it('still toggles while the page stays open when it cannot be written', () => {
      blockStorage('setItem');
      const { result } = renderFolds();
      toggle(result, 'merged');
      toggle(result, 'ready');
      expect(result.current('merged').expanded).toBe(true);
      expect(result.current('ready').expanded).toBe(false);
      expect(window.localStorage.length).toBe(0);
    });
  });
});
