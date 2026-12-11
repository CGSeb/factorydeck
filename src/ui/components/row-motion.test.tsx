// @vitest-environment happy-dom
import { act, cleanup, render } from '@testing-library/react';
import { type ReactElement, StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { REDUCED_MOTION_QUERY } from '../design/motion.ts';
import { MotionTimerContext, heldMotionTimer } from './motion-timer.ts';
import {
  ROW_ARRIVE_CLASS,
  ROW_LEAVE_CLASS,
  type RowMotion,
  RowMotionContext,
  createRowMotion,
  useLeavingHold,
  useRowMotion,
} from './row-motion.ts';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function reduceMotion(): void {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: query === REDUCED_MOTION_QUERY,
        media: query,
      }) as MediaQueryList,
  );
}

function Row({ name }: { name: string }): ReactElement {
  return (
    <tr ref={useRowMotion(name)}>
      <td>{name}</td>
    </tr>
  );
}

function Rows({ names }: { names: readonly string[] }): ReactElement {
  const holding = useLeavingHold(names);
  return (
    <table data-holding={holding}>
      <tbody>
        {names.map((name) => (
          <Row key={name} name={name} />
        ))}
      </tbody>
    </table>
  );
}

function setup(motion: RowMotion) {
  const held = heldMotionTimer();
  const page = (names: readonly string[]): ReactElement => (
    <MotionTimerContext value={held.timer}>
      <RowMotionContext value={motion}>
        <Rows names={names} />
      </RowMotionContext>
    </MotionTimerContext>
  );
  return { held, page };
}

function rowOf(container: HTMLElement, name: string): Element | undefined {
  return [...container.querySelectorAll('tr')].find(
    (row) => row.textContent === name,
  );
}

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

describe('rows that arrive and leave', () => {
  it('fades in only the row the person added, the first time it shows', async () => {
    const motion = createRowMotion();
    const { held, page } = setup(motion);
    const { container, rerender } = render(page(['a']));
    motion.arrive('b');
    rerender(page(['a', 'b', 'c']));
    expect(rowOf(container, 'b')?.classList.contains(ROW_ARRIVE_CLASS)).toBe(
      true,
    );
    expect(rowOf(container, 'c')?.classList.contains(ROW_ARRIVE_CLASS)).toBe(
      false,
    );
    act(() => {
      held.release();
    });
    expect(rowOf(container, 'b')?.classList.contains(ROW_ARRIVE_CLASS)).toBe(
      false,
    );
    await settle();
    expect(motion.arriving.size).toBe(0);
    rerender(page(['a']));
    await settle();
    rerender(page(['a', 'b']));
    expect(rowOf(container, 'b')?.classList.contains(ROW_ARRIVE_CLASS)).toBe(
      false,
    );
  });

  it('fades in an added row under StrictMode, which mounts it twice', async () => {
    const motion = createRowMotion();
    const { page } = setup(motion);
    const { container, rerender } = render(
      <StrictMode>{page(['a'])}</StrictMode>,
    );
    motion.arrive('b');
    rerender(<StrictMode>{page(['a', 'b'])}</StrictMode>);
    expect(rowOf(container, 'b')?.classList.contains(ROW_ARRIVE_CLASS)).toBe(
      true,
    );
    await settle();
    expect(motion.arriving.size).toBe(0);
  });

  it('keeps a removed row as an inert, hidden ghost until its fade ends', async () => {
    const motion = createRowMotion();
    const { held, page } = setup(motion);
    const { container, rerender } = render(page(['a', 'b', 'c']));
    motion.leave('b');
    rerender(page(['a', 'c']));
    await settle();
    const ghost = container.querySelector(`tr.${ROW_LEAVE_CLASS}`);
    expect(ghost?.textContent).toBe('b');
    expect(ghost?.getAttribute('aria-hidden')).toBe('true');
    expect(ghost?.hasAttribute('inert')).toBe(true);
    expect(ghost?.previousElementSibling?.textContent).toBe('a');
    act(() => {
      held.release();
    });
    expect(container.querySelector(`tr.${ROW_LEAVE_CLASS}`)).toBeNull();
  });

  it('drops a row a refresh removed with no motion', async () => {
    const motion = createRowMotion();
    const { page } = setup(motion);
    const { container, rerender } = render(page(['a', 'b']));
    rerender(page(['a']));
    await settle();
    expect(container.querySelectorAll('tr')).toHaveLength(1);
  });

  it('holds an emptied list until the last removed row has faded', async () => {
    const motion = createRowMotion();
    const { held, page } = setup(motion);
    const { container, rerender } = render(page(['a']));
    motion.leave('a');
    rerender(page([]));
    await settle();
    const table = container.querySelector('table');
    expect(table?.getAttribute('data-holding')).toBe('true');
    expect(container.querySelector(`tr.${ROW_LEAVE_CLASS}`)).not.toBeNull();
    act(() => {
      held.release();
    });
    expect(table?.getAttribute('data-holding')).toBe('false');
  });

  it('does not hold a list a refresh emptied', () => {
    const motion = createRowMotion();
    const { page } = setup(motion);
    const { container, rerender } = render(page(['a']));
    rerender(page([]));
    expect(container.querySelector('table')?.getAttribute('data-holding')).toBe(
      'false',
    );
  });

  it('arrives and leaves at once under reduced motion', async () => {
    reduceMotion();
    const motion = createRowMotion();
    const { page } = setup(motion);
    const { container, rerender } = render(page(['a']));
    motion.arrive('b');
    rerender(page(['a', 'b']));
    expect(rowOf(container, 'b')?.classList.contains(ROW_ARRIVE_CLASS)).toBe(
      false,
    );
    motion.leave('b');
    rerender(page([]));
    await settle();
    expect(container.querySelectorAll('tr')).toHaveLength(0);
    expect(container.querySelector('table')?.getAttribute('data-holding')).toBe(
      'false',
    );
  });
});
