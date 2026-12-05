// @vitest-environment happy-dom
import { blockStorage } from '../test/blocked-storage.ts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BUG_TICKETS_KEY,
  storeBugTickets,
  storedBugTickets,
} from './bug-tickets-state.ts';

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('stored bug tickets', () => {
  it('keeps the slugs and forgets an empty list', () => {
    storeBugTickets(['app']);
    expect(storedBugTickets()).toEqual(['app']);
    storeBugTickets([]);
    expect(window.localStorage.getItem(BUG_TICKETS_KEY)).toBeNull();
    expect(storedBugTickets()).toEqual([]);
  });

  it.each(['not json', '{"a":1}', '[1,"app"]'])(
    'reads %s as what it can',
    (value) => {
      window.localStorage.setItem(BUG_TICKETS_KEY, value);
      expect(storedBugTickets()).toEqual(value.startsWith('[') ? ['app'] : []);
    },
  );

  it('ignores a stored list of roots', () => {
    window.localStorage.setItem(
      BUG_TICKETS_KEY,
      '["/work/app","C:\\\\work\\\\lib","shop-app"]',
    );
    expect(storedBugTickets()).toEqual(['shop-app']);
  });

  it('reads nothing when localStorage throws', () => {
    blockStorage('getItem');
    expect(storedBugTickets()).toEqual([]);
    blockStorage('setItem');
    expect(() => {
      storeBugTickets(['/work/app']);
    }).not.toThrow();
  });
});
