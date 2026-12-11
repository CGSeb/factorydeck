// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REDUCED_MOTION_QUERY } from '../design/motion.ts';
import { SKELETON_FADE_MS, Skeleton, SkeletonSwap } from './Skeleton.tsx';

const css = readFileSync(join(import.meta.dirname, 'skeleton.css'), 'utf8');

function reduceMotion(reduce: boolean): void {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: query === REDUCED_MOTION_QUERY && reduce,
        media: query,
      }) as MediaQueryList,
  );
}

const shapes = (
  <Skeleton>
    <Skeleton.Line width="40%" />
    <Skeleton.Row columns={['30%', '10%']} />
    <Skeleton.Card />
    <Skeleton.Bar width="60%" />
  </Skeleton>
);

function swap(ready: boolean) {
  return (
    <SkeletonSwap ready={ready} skeleton={shapes}>
      <p>Loaded content</p>
    </SkeletonSwap>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Skeleton', () => {
  it('is one Loading status whose shapes are hidden from assistive technology', () => {
    const { container } = render(shapes);
    expect(screen.getAllByRole('status', { name: 'Loading' })).toHaveLength(1);
    const drawn = container.querySelectorAll('.fd-skeleton-shape');
    expect(drawn).toHaveLength(5);
    for (const shape of container.querySelectorAll('.fd-skeleton > *')) {
      expect(shape.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('shimmers from the second surface towards the border, and stays still under reduced motion', () => {
    expect(css).toContain('animation: fd-skeleton-shimmer 1.4s ease infinite;');
    expect(css).toMatch(/var\(--fd-surface-2\) 25%,\s*var\(--fd-border\) 37%/);
    const reduced = css.slice(
      css.indexOf('@media (prefers-reduced-motion: reduce)'),
    );
    expect(reduced).toMatch(
      /\.fd-skeleton-shape \{\s*background: var\(--fd-surface-2\);\s*animation: none;/,
    );
  });
});

describe('SkeletonSwap', () => {
  it('shows the skeleton until ready, then the content at once under a fading skeleton removed after 200 ms', () => {
    reduceMotion(false);
    const { container, rerender } = render(swap(false));
    expect(screen.getByRole('status', { name: 'Loading' })).toBeTruthy();
    expect(screen.queryByText('Loaded content')).toBeNull();

    rerender(swap(true));
    const content = screen.getByText('Loaded content');
    expect(content.parentElement?.className).toBe('fd-skeleton-swap');
    const leaving = container.querySelector('.fd-skeleton-leaving');
    expect(leaving?.getAttribute('aria-hidden')).toBe('true');
    expect(leaving?.querySelector('.fd-skeleton')).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(SKELETON_FADE_MS - 1);
    });
    expect(container.querySelector('.fd-skeleton-leaving')).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(container.querySelector('.fd-skeleton-leaving')).toBeNull();
    expect(container.querySelector('.fd-skeleton')).toBeNull();
    expect(screen.getByText('Loaded content')).toBe(content);
  });

  it('removes the skeleton at once under reduced motion', () => {
    reduceMotion(true);
    const { container, rerender } = render(swap(false));
    rerender(swap(true));
    expect(screen.getByText('Loaded content')).toBeTruthy();
    expect(container.querySelector('.fd-skeleton')).toBeNull();
  });

  it('shows no skeleton when the content is ready from the start', () => {
    reduceMotion(false);
    const { container } = render(swap(true));
    expect(screen.getByText('Loaded content')).toBeTruthy();
    expect(container.querySelector('.fd-skeleton')).toBeNull();
  });

  it('fades the leaving skeleton over the state duration and positions it over the content', () => {
    expect(css).toMatch(
      /\.fd-skeleton-leaving \{[^}]*position: absolute;[^}]*inset: 0;[^}]*animation: fd-skeleton-out var\(--fd-motion-state\)/,
    );
    expect(css).toMatch(/\.fd-skeleton-swap \{\s*position: relative;/);
  });
});
