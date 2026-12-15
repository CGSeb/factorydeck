import { describe, expect, it } from 'vitest';
import { compareText } from './compare.ts';

describe('compareText', () => {
  it('puts upper case before lower case', () => {
    expect(compareText('B', 'a')).toBe(-1);
    expect(compareText('a', 'B')).toBe(1);
  });

  it('orders digits before letters and by character', () => {
    expect(compareText('1', 'a')).toBe(-1);
    expect(compareText('10', '9')).toBe(-1);
  });

  it('returns 0 for equal strings', () => {
    expect(compareText('abc', 'abc')).toBe(0);
    expect(compareText('', '')).toBe(0);
  });

  it('puts a prefix before the longer string', () => {
    expect(compareText('ab', 'abc')).toBe(-1);
  });

  it('orders non-ASCII characters by code unit', () => {
    expect(compareText('z', 'é')).toBe(-1);
    expect(compareText('é', 'z')).toBe(1);
    expect(['é', 'z', 'E', 'e'].sort(compareText)).toEqual([
      'E',
      'e',
      'z',
      'é',
    ]);
  });
});
