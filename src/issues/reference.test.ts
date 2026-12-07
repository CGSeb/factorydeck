import { describe, expect, it } from 'vitest';
import {
  compareReferences,
  displayReference,
  numberOf,
  numberReferences,
  parseReference,
  referenceOf,
} from './reference.ts';

describe('parseReference', () => {
  it.each(['1', '12', '2147483647', 'ENG-123', 'A-1', 'AB12CD34EF-999999999'])(
    'accepts %s',
    (text) => {
      expect(parseReference(text)).toBe(text);
    },
  );

  it.each([
    '',
    '0',
    '012',
    '#12',
    '-12',
    '12.0',
    ' 12',
    '12 ',
    '2147483648',
    '99999999999',
    'eng-123',
    'Eng-123',
    'ENG-0',
    'ENG-012',
    'ENG-1234567890',
    'ENG123',
    'ENG-',
    '-123',
    '1ENG-12',
    'ABCDEFGHIJK-1',
    'ENG_123',
    'ENG-12-3',
  ])('refuses %j', (text) => {
    expect(parseReference(text)).toBeNull();
  });
});

describe('referenceOf', () => {
  it('writes a number as its digits', () => {
    expect(referenceOf(12)).toBe('12');
    expect(referenceOf(2147483647)).toBe('2147483647');
  });

  it.each([0, -1, 1.5, 2147483648])(
    'gives %d a text that is not a reference',
    (number) => {
      expect(parseReference(referenceOf(number))).toBeNull();
    },
  );
});

describe('numberReferences', () => {
  it('keeps the order and drops numbers no reference can hold', () => {
    expect(numberReferences([15, 3, 0, 99999999999, 1.5, 12])).toEqual([
      '15',
      '3',
      '12',
    ]);
    expect(numberReferences([])).toEqual([]);
  });
});

describe('numberOf', () => {
  it('gives the number of a number reference and null for a key', () => {
    expect(numberOf('12')).toBe(12);
    expect(numberOf('ENG-123')).toBeNull();
    expect(numberOf('2147483648')).toBeNull();
    expect(numberOf('012')).toBeNull();
  });
});

describe('displayReference', () => {
  it('shows a number reference with a hash and a key as it is', () => {
    expect(displayReference('12')).toBe('#12');
    expect(displayReference('ENG-123')).toBe('ENG-123');
  });
});

describe('compareReferences', () => {
  it('puts numbers first by value, then keys by prefix then by number', () => {
    const shuffled = [
      'ENG-10',
      'B-2',
      '15',
      'ENG-9',
      '3',
      'A-100',
      'AB-1',
      'A9-1',
      '100',
    ];
    expect(shuffled.toSorted(compareReferences)).toEqual([
      '3',
      '15',
      '100',
      'A-100',
      'A9-1',
      'AB-1',
      'B-2',
      'ENG-9',
      'ENG-10',
    ]);
  });

  it('reverses into a descending order', () => {
    expect(
      ['3', 'ENG-2', '15'].toSorted((a, b) => compareReferences(b, a)),
    ).toEqual(['ENG-2', '15', '3']);
  });

  it('orders numbers as numbers', () => {
    expect(compareReferences('9', '10')).toBeLessThan(0);
    expect(compareReferences('12', '12')).toBe(0);
    expect(compareReferences('ENG-1', 'ENG-1')).toBe(0);
    expect(compareReferences('2147483647', '99999999999')).toBeLessThan(0);
    expect(compareReferences('99999999999', 'A-1')).toBeLessThan(0);
  });
});
