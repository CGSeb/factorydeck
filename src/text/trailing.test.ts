import { describe, expect, it } from 'vitest';
import { DIGITS, trailingLength, withoutTrailing } from './trailing.ts';

const LONG = 10_000;

describe('trailingLength', () => {
  it('counts the characters of the set at the end of the value', () => {
    expect(trailingLength('a//', '/')).toBe(2);
    expect(trailingLength('a/b', '/')).toBe(0);
    expect(trailingLength('', '/')).toBe(0);
    expect(trailingLength('///', '/')).toBe(3);
    expect(trailingLength('id-12', DIGITS)).toBe(2);
    expect(trailingLength('a. -', '.- ')).toBe(3);
  });

  it('stops at the first character outside the set on a long run', () => {
    expect(trailingLength(`x${'/'.repeat(LONG)}`, '/')).toBe(LONG);
    expect(trailingLength(`${'/'.repeat(LONG)}x`, '/')).toBe(0);
  });
});

describe('withoutTrailing', () => {
  it('removes the characters of the set at the end only', () => {
    expect(withoutTrailing('/a/b//', '/')).toBe('/a/b');
    expect(withoutTrailing('done...', '.')).toBe('done');
    expect(withoutTrailing('...', '.')).toBe('');
    expect(withoutTrailing('a.b', '.')).toBe('a.b');
  });

  it('keeps a long run of the set that a character ends', () => {
    const value = `${'-'.repeat(LONG)}x`;
    expect(withoutTrailing(value, '-')).toBe(value);
  });
});
