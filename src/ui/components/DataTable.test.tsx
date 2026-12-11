// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GROUPS, Grouped, rowsOf, toggle } from '../../test/grouped-table.tsx';
import { REDUCED_MOTION_QUERY } from '../design/motion.ts';
import { FOLDING_CLASS, FOLD_CLOSE_MS, FOLD_OPEN_MS } from './fold-motion.ts';

function reduceMotion(reduce: boolean): void {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: query === REDUCED_MOTION_QUERY && reduce,
        media: query,
      }) as MediaQueryList,
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  reduceMotion(false);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('folding a group', () => {
  it('sets the fold at the press, hides the folding rows, then removes them', () => {
    render(<Grouped />);
    const button = toggle('Working');
    button.focus();
    fireEvent.click(button);
    expect(button?.getAttribute('aria-expanded')).toBe('false');
    const rows = rowsOf('Working');
    expect(rows?.getAttribute('data-fold')).toBe('closing');
    expect(rows?.getAttribute('aria-hidden')).toBe('true');
    expect(rows?.hasAttribute('inert')).toBe(true);
    expect(screen.queryByRole('rowheader', { name: 'Import' })).toBeNull();
    expect(document.activeElement).toBe(button);
    act(() => {
      vi.advanceTimersByTime(FOLD_CLOSE_MS - 1);
    });
    expect(rowsOf('Working')).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(rowsOf('Working')).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('opens a group with its rows at once and ends the motion after the open time', () => {
    render(<Grouped />);
    fireEvent.click(toggle('Merged'));
    act(() => {
      vi.advanceTimersByTime(FOLD_CLOSE_MS);
    });
    fireEvent.click(toggle('Merged'));
    expect(toggle('Merged')?.getAttribute('aria-expanded')).toBe('true');
    expect(rowsOf('Merged')?.getAttribute('data-fold')).toBe('opening');
    expect(rowsOf('Merged')?.hasAttribute('aria-hidden')).toBe(false);
    expect(screen.getByRole('rowheader', { name: 'Search' }).isConnected).toBe(
      true,
    );
    act(() => {
      vi.advanceTimersByTime(FOLD_OPEN_MS);
    });
    expect(rowsOf('Merged')?.hasAttribute('data-fold')).toBe(false);
  });

  it('ignores a press on the header during its motion', () => {
    render(<Grouped />);
    fireEvent.click(toggle('Working'));
    fireEvent.click(toggle('Working'));
    expect(toggle('Working')?.getAttribute('aria-expanded')).toBe('false');
    act(() => {
      vi.advanceTimersByTime(FOLD_CLOSE_MS);
    });
    expect(rowsOf('Working')).toBeNull();
    fireEvent.click(toggle('Working'));
    expect(toggle('Working')?.getAttribute('aria-expanded')).toBe('true');
  });

  it('lets another group fold during the motion of the first', () => {
    render(<Grouped />);
    fireEvent.click(toggle('Working'));
    fireEvent.click(toggle('Merged'));
    expect(toggle('Merged')?.getAttribute('aria-expanded')).toBe('false');
  });

  it('keeps the table clipped until the last of two overlapping motions ends', () => {
    render(<Grouped />);
    const scroll = screen.getByRole('region', { name: 'Issues' });
    fireEvent.click(toggle('Working'));
    act(() => {
      vi.advanceTimersByTime(100);
    });
    fireEvent.click(toggle('Merged'));
    act(() => {
      vi.advanceTimersByTime(FOLD_CLOSE_MS - 100);
    });
    expect(rowsOf('Working')).toBeNull();
    expect(scroll.classList.contains(FOLDING_CLASS)).toBe(true);
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(scroll.classList.contains(FOLDING_CLASS)).toBe(false);
  });

  it('ends the motion at the rows a refresh brings', () => {
    const { rerender } = render(<Grouped />);
    fireEvent.click(toggle('Merged'));
    act(() => {
      vi.advanceTimersByTime(FOLD_CLOSE_MS);
    });
    fireEvent.click(toggle('Merged'));
    rerender(<Grouped groups={{ ...GROUPS, Merged: ['Search', 'Sort'] }} />);
    expect(rowsOf('Merged')?.getAttribute('data-fold')).toBe('opening');
    act(() => {
      vi.advanceTimersByTime(FOLD_OPEN_MS);
    });
    const rows = rowsOf('Merged');
    expect(rows?.hasAttribute('data-fold')).toBe(false);
    expect(
      within(rows ?? document.body)
        .getAllByRole('rowheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Search', 'Sort']);
  });

  it('folds and opens at once under reduced motion', () => {
    reduceMotion(true);
    render(<Grouped />);
    fireEvent.click(toggle('Working'));
    expect(rowsOf('Working')).toBeNull();
    fireEvent.click(toggle('Working'));
    expect(rowsOf('Working')?.hasAttribute('data-fold')).toBe(false);
    expect(screen.getByRole('rowheader', { name: 'Import' }).isConnected).toBe(
      true,
    );
  });

  it('applies a fold that changes without a press at once', () => {
    const { rerender } = render(<Grouped selected="Working" />);
    expect(rowsOf('Merged')).not.toBeNull();
    fireEvent.click(toggle('Merged'));
    rerender(<Grouped selected="Merged" />);
    const merged = screen.getByText('Merged').closest('tbody');
    const rows = merged?.nextElementSibling;
    expect(rows?.hasAttribute('data-fold')).toBe(false);
    expect(rows?.hasAttribute('aria-hidden')).toBe(false);
    expect(screen.getByRole('rowheader', { name: 'Search' }).isConnected).toBe(
      true,
    );
  });
});
