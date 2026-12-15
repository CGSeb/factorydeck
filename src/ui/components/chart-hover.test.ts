// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { nextHovered, useColumnHover } from './chart-hover.ts';

describe('column hover', () => {
  it('hovers the column the pointer enters', () => {
    expect(nextHovered(null, 2, true)).toBe(2);
    expect(nextHovered(1, 2, true)).toBe(2);
  });

  it('clears the hovered column when the pointer leaves it', () => {
    expect(nextHovered(2, 2, false)).toBeNull();
  });

  it('keeps the next column when the previous one reports its leave late', () => {
    expect(nextHovered(3, 2, false)).toBe(3);
    expect(nextHovered(null, 2, false)).toBeNull();
  });

  it('dims every column but the hovered one', () => {
    const { result } = renderHook(() => useColumnHover());
    expect(result.current(0)).toMatchObject({ hovered: false, dimmed: false });
    act(() => {
      result.current(1).onHover(true);
    });
    expect(result.current(1)).toMatchObject({ hovered: true, dimmed: false });
    expect(result.current(0)).toMatchObject({ hovered: false, dimmed: true });
    act(() => {
      result.current(2).onHover(true);
      result.current(1).onHover(false);
    });
    expect(result.current(2)).toMatchObject({ hovered: true, dimmed: false });
    act(() => {
      result.current(2).onHover(false);
    });
    expect(result.current(1)).toMatchObject({ hovered: false, dimmed: false });
  });
});
