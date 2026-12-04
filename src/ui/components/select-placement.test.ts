import { describe, expect, it } from 'vitest';
import { place } from './select-placement.ts';

const WINDOW = { width: 1000, height: 800 };
const LIST = { width: 120, height: 150 };

function anchorAt(top: number, left = 100): Parameters<typeof place>[0] {
  return { left, right: left + 200, top, bottom: top + 36, width: 200 };
}

describe('place', () => {
  it('opens below when the list fits there', () => {
    const placement = place(anchorAt(100), LIST, WINDOW, 'start');
    expect(placement).toMatchObject({ below: true, top: 140, left: 100 });
  });

  it('opens above when it does not fit below and there is more room above', () => {
    const placement = place(anchorAt(700), LIST, WINDOW, 'start');
    expect(placement).toMatchObject({ below: false, bottom: 104 });
    expect(placement.top).toBeUndefined();
  });

  it('stays below when it does not fit anywhere and below has more room', () => {
    const placement = place(
      anchorAt(300),
      { ...LIST, height: 900 },
      WINDOW,
      'start',
    );
    expect(placement.below).toBe(true);
    expect(placement.maxHeight).toBe(320);
  });

  it('limits the height to the room of the chosen side', () => {
    const placement = place(
      anchorAt(600),
      { ...LIST, height: 400 },
      WINDOW,
      'start',
    );
    expect(placement.below).toBe(false);
    expect(placement.maxHeight).toBe(320);
    const tight = place(
      anchorAt(60),
      { ...LIST, height: 400 },
      { ...WINDOW, height: 260 },
      'start',
    );
    expect(tight.maxHeight).toBeLessThanOrEqual(320);
    expect(tight.maxHeight).toBeGreaterThanOrEqual(64);
  });

  it('keeps the list inside the window sides', () => {
    expect(place(anchorAt(100, 950), LIST, WINDOW, 'start').left).toBe(784);
    expect(place(anchorAt(100, 0), LIST, WINDOW, 'start').left).toBe(16);
  });

  it('aligns the end of the list with the end of the field', () => {
    const placement = place(
      anchorAt(100, 400),
      { width: 300, height: 100 },
      WINDOW,
      'end',
    );
    expect(placement.left).toBe(300);
  });

  it('is no wider than the window less its side margins', () => {
    const placement = place(
      anchorAt(100, 0),
      { width: 900, height: 100 },
      { width: 360, height: 800 },
      'start',
    );
    expect(placement.left).toBe(16);
  });
});
