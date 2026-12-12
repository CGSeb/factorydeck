import { describe, expect, it } from 'vitest';
import { figureParts } from './figure-text.ts';

function figures(text: string): string[] {
  return figureParts(text)
    .filter(({ figure }) => figure)
    .map((part) => part.text);
}

describe('figureParts', () => {
  it('keeps a duration with its units as one figure', () => {
    expect(figures('Open for 20 h 00 min')).toEqual(['20 h 00 min']);
    expect(figures('Closed after 3 d 4 h')).toEqual(['3 d 4 h']);
  });

  it('keeps an age with its unit and ago as one figure', () => {
    expect(figures('queued 12 min ago')).toEqual(['12 min ago']);
    expect(figures('1 h ago · 1 h 20 min')).toEqual(['1 h ago', '1 h 20 min']);
  });

  it('keeps a score apart from the words after it', () => {
    expect(figures('72 below threshold')).toEqual(['72']);
  });

  it('keeps decimals and times whole', () => {
    expect(figures('4.2M at 08:00')).toEqual(['4.2', '08:00']);
  });

  it('gives back the text unchanged, in order', () => {
    for (const text of ['Open for 20 h 00 min', 'just now', '', '42']) {
      expect(
        figureParts(text)
          .map((part) => part.text)
          .join(''),
      ).toBe(text);
    }
  });

  it('finds no figure in text without digits', () => {
    expect(figureParts('just now')).toEqual([
      { text: 'just now', figure: false },
    ]);
    expect(figureParts('')).toEqual([]);
  });
});
