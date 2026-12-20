import { describe, expect, it } from 'vitest';
import { messageReset } from './runner/codex-message-time.ts';

describe('the reset time written in a Codex message', () => {
  const local = (...parts: [number, number, number, number, number]) =>
    new Date(...parts).getTime();
  const exit = local(2026, 0, 2, 10, 0);

  it.each([
    ['try again at 2:36 PM.', local(2026, 0, 2, 14, 37)],
    ['try again at 12:00 AM.', undefined],
    ['try again at 12:00 PM.', local(2026, 0, 2, 12, 1)],
    ['Try again at Jan 3rd, 2026 8:00 AM.', local(2026, 0, 3, 8, 1)],
    ['try again at Feb 1st, 2026 11:59 PM', local(2026, 1, 2, 0, 0)],
    ['try again at 9:15 AM', undefined],
    ['try again at 13:00 PM', undefined],
    ['try again at 2:75 PM', undefined],
    ['try again at Foo 3rd, 2026 8:00 AM', undefined],
    ['try again at Feb 30th, 2026 8:00 AM', undefined],
    ['try again at Jan 1st, 2026 8:00 AM', undefined],
    ['try again later.', undefined],
    ['', undefined],
  ])('reads %j', (message, expected) => {
    expect(messageReset(message, exit)).toBe(expected);
  });
});
