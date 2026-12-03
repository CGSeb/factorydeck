import { describe, expect, it } from 'vitest';
import { enteredReady, maxRunningOf } from './dispatch-candidates.ts';

const CREATED = new Date('2026-03-12T10:00:00.000Z');

describe('entering Ready', () => {
  it('is the latest addition of the ready label, ignoring removals', () => {
    expect(
      enteredReady(
        [
          { added: true, at: '2026-03-12T11:00:00Z' },
          { added: true, at: '2026-03-12T13:00:00Z' },
          { added: false, at: '2026-03-12T14:00:00Z' },
          { added: true, at: '2026-03-12T12:00:00Z' },
        ],
        CREATED,
      ),
    ).toEqual(new Date('2026-03-12T13:00:00Z'));
  });

  it('is the creation when no addition is stored', () => {
    expect(enteredReady([], CREATED)).toEqual(CREATED);
    expect(
      enteredReady([{ added: false, at: '2026-03-12T11:00:00Z' }], CREATED),
    ).toEqual(CREATED);
  });
});

describe('the limit', () => {
  it('is max_running, else parallel_workers, else 3', () => {
    expect(maxRunningOf(5, 2)).toBe(5);
    expect(maxRunningOf(null, 2)).toBe(2);
    expect(maxRunningOf(null, null)).toBe(3);
  });
});
