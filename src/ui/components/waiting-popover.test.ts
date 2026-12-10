import { describe, expect, it } from 'vitest';
import { placePopover } from './waiting-popover.ts';

const WINDOW = { width: 1280, height: 800 };

function badge(left: number, top: number, bottom: number) {
  return { left, right: left + 120, top, bottom, width: 120 };
}

describe('placePopover', () => {
  it('opens under the badge, 360px wide, aligned with its left edge', () => {
    expect(placePopover(badge(200, 100, 120), 150, WINDOW)).toEqual({
      below: true,
      left: 200,
      width: 360,
      top: 124,
      bottom: undefined,
      maxHeight: 320,
    });
  });

  it('opens above the badge when there is not room below', () => {
    expect(placePopover(badge(200, 700, 720), 200, WINDOW)).toEqual({
      below: false,
      left: 200,
      width: 360,
      top: undefined,
      bottom: 104,
      maxHeight: 320,
    });
  });

  it('stays under the badge when there is less room above', () => {
    const placement = placePopover(badge(200, 250, 270), 600, {
      width: 1280,
      height: 600,
    });
    expect(placement).toMatchObject({ below: true, top: 274, maxHeight: 310 });
  });

  it('never grows past 320px however long the list', () => {
    expect(placePopover(badge(0, 10, 30), 2000, WINDOW).maxHeight).toBe(320);
  });

  it('is the window width less 32px on a narrow window, kept inside it', () => {
    expect(
      placePopover(badge(300, 100, 120), 100, {
        width: 320,
        height: 640,
      }),
    ).toMatchObject({ width: 288, left: 16 });
  });

  it('moves left to stay inside the window near its right edge', () => {
    expect(placePopover(badge(1200, 100, 120), 100, WINDOW).left).toBe(904);
  });
});
