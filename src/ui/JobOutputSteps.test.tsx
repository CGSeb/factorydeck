// @vitest-environment happy-dom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RunEventItem } from './job-api.ts';
import { event } from './job-fixtures.ts';
import {
  buildStepEvents,
  newStepEvent,
  plainEvents,
  runnerStep,
  runningStepEvents,
} from './job-step-fixtures.ts';
import { JobOutput } from './JobOutput.tsx';

const LINE_PX = 20;
const LOG_TOP = 100;

function output(
  lines: readonly RunEventItem[],
  { ended = false, dropped = 0 }: { ended?: boolean; dropped?: number } = {},
) {
  return (
    <JobOutput
      lines={lines}
      dropped={dropped}
      total={dropped + lines.length}
      empty={undefined}
      ended={ended}
      labelledBy="heading"
    />
  );
}

function laidOut(lines: readonly RunEventItem[]): HTMLElement {
  const log = screen.getByRole('log');
  Object.defineProperty(log, 'scrollHeight', {
    configurable: true,
    get: () => lines.length * LINE_PX,
  });
  Object.defineProperty(log, 'clientHeight', {
    configurable: true,
    value: 200,
  });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: HTMLElement) {
      const top =
        this === log
          ? LOG_TOP
          : this.dataset['step'] === undefined
            ? 0
            : LOG_TOP +
              lines.findIndex(
                ({ sequence }) => String(sequence) === this.dataset['step'],
              ) *
                LINE_PX -
              log.scrollTop;
      return DOMRect.fromRect({ x: 0, y: top, width: 100, height: LINE_PX });
    },
  );
  return log;
}

function current(): string | null {
  const nav = screen.getByRole('navigation', { name: 'Steps' });
  return (
    nav.querySelector('[aria-current="step"]')?.getAttribute('data-step-row') ??
    null
  );
}

describe('the steps of JobOutput', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(cleanup);

  it('scrolls the log to the step, focuses its banner, marks it current and stops following new lines', () => {
    const { rerender } = render(output(buildStepEvents));
    const log = laidOut(buildStepEvents);
    const nav = screen.getByRole('navigation', { name: 'Steps' });
    fireEvent.click(
      within(nav).getByRole('button', { name: /^reviewer · #12 \(2\)/ }),
    );
    expect(log.scrollTop).toBe(16 * LINE_PX);
    const banner = log.querySelector('[data-step="17"]');
    expect(document.activeElement).toBe(banner);
    expect(banner?.getAttribute('data-highlight')).not.toBeNull();
    expect(current()).toBe('17');
    fireEvent.scroll(log);
    expect(current()).toBe('17');
    const more = [...buildStepEvents, event(35, 'text', 'After the end')];
    rerender(output(more));
    expect(log.scrollTop).toBe(16 * LINE_PX);
    expect(screen.getByRole('button', { name: 'New output ↓' })).toBeTruthy();
  });

  it('keeps the chosen step current while the log follows new lines after a jump to its end', () => {
    const running = buildStepEvents.slice(0, 33);
    const { rerender } = render(output(running));
    let lines = running;
    const log = laidOut(running);
    Object.defineProperty(log, 'scrollHeight', {
      configurable: true,
      get: () => lines.length * LINE_PX,
    });
    let top = 0;
    Object.defineProperty(log, 'scrollTop', {
      configurable: true,
      get: () => top,
      set: (value: number) => {
        top = Math.max(0, Math.min(value, log.scrollHeight - log.clientHeight));
      },
    });
    const nav = screen.getByRole('navigation', { name: 'Steps' });
    fireEvent.click(within(nav).getByRole('button', { name: /^shipper/ }));
    expect(log.scrollTop).toBe(23 * LINE_PX);
    expect(current()).toBe('29');
    for (const sequence of [34, 35]) {
      lines = [...lines, event(sequence, 'text', 'Shipping')];
      rerender(output(lines));
      expect(log.scrollTop).toBe(lines.length * LINE_PX - 200);
      fireEvent.scroll(log);
      expect(current()).toBe('29');
    }
    expect(screen.queryByRole('button', { name: 'New output ↓' })).toBeNull();
    lines = [
      ...lines,
      event(36, 'summary', 'Finished', runnerStep('ended', 'Ended')),
    ];
    rerender(output(lines));
    expect(current()).toBe('36');
    fireEvent.scroll(log);
    expect(current()).toBe('36');
    log.scrollTop = 20 * LINE_PX;
    fireEvent.scroll(log);
    expect(current()).toBe('17');
  });

  it('marks the last step at or above the top of the log while the reader scrolls', () => {
    render(output(buildStepEvents));
    const log = laidOut(buildStepEvents);
    log.scrollTop = 150;
    fireEvent.scroll(log);
    expect(current()).toBe('4');
    log.scrollTop = 200;
    fireEvent.scroll(log);
    expect(current()).toBe('11');
  });

  it('marks no step while the reader is scrolled up and none is above the top of the log', () => {
    const lines = [
      ...plainEvents,
      event(7, 'text', 'Codex started', runnerStep('agent', 'Agent started')),
      ...Array.from({ length: 20 }, (_, index) =>
        event(8 + index, 'text', `Line ${String(index)}`),
      ),
    ];
    render(output(lines));
    const log = laidOut(lines);
    log.scrollTop = 0;
    fireEvent.scroll(log);
    expect(current()).toBeNull();
    log.scrollTop = 6 * LINE_PX;
    fireEvent.scroll(log);
    expect(current()).toBe('7');
  });

  it('marks the last step current as soon as the lines are shown, for a running and an ended run', () => {
    render(output(runningStepEvents));
    expect(current()).toBe('17');
    cleanup();
    render(output(buildStepEvents, { ended: true }));
    expect(current()).toBe('34');
  });

  it('marks the last step current in a log too short to scroll, wherever its banner is', () => {
    const lines = [
      event(1, 'text', 'Codex started', runnerStep('agent', 'Agent started')),
      event(2, 'action', 'Start the stack', runnerStep('stack', 'Test stack')),
      event(3, 'text', 'Warming up'),
    ];
    render(output(lines));
    expect(current()).toBe('2');
    const log = laidOut(lines);
    fireEvent.scroll(log);
    expect(current()).toBe('2');
  });

  it('marks the last step at the end of the log even when its banner is below the top, and the step at the top 25 px above the end', () => {
    render(output(buildStepEvents, { ended: true }));
    const log = laidOut(buildStepEvents);
    const end = buildStepEvents.length * LINE_PX - 200;
    log.scrollTop = end;
    fireEvent.scroll(log);
    expect(current()).toBe('34');
    log.scrollTop = end - 25;
    fireEvent.scroll(log);
    expect(current()).toBe('23');
    log.scrollTop = end - 24;
    fireEvent.scroll(log);
    expect(current()).toBe('34');
  });

  it('makes a new step current as soon as it arrives while the log follows new lines', () => {
    const { rerender } = render(output(runningStepEvents));
    laidOut([...runningStepEvents, newStepEvent]);
    expect(current()).toBe('17');
    rerender(output([...runningStepEvents, newStepEvent]));
    expect(current()).toBe('23');
  });

  it('keeps the current step while scrolled up as new steps arrive, and makes the last one current with New output', () => {
    const { rerender } = render(output(runningStepEvents));
    const log = laidOut([...runningStepEvents, newStepEvent]);
    log.scrollTop = 150;
    fireEvent.scroll(log);
    expect(current()).toBe('4');
    rerender(output([...runningStepEvents, newStepEvent]));
    expect(current()).toBe('4');
    fireEvent.click(screen.getByRole('button', { name: 'New output ↓' }));
    expect(current()).toBe('23');
  });

  it('marks no step when the current one is no longer shown while scrolled up, and the last one shown at the end', () => {
    const { rerender } = render(output(buildStepEvents));
    const log = laidOut(buildStepEvents);
    log.scrollTop = 150;
    fireEvent.scroll(log);
    expect(current()).toBe('4');
    const kept = [...buildStepEvents.slice(5), event(35, 'text', 'Done')];
    rerender(output(kept, { dropped: 5 }));
    expect(current()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'New output ↓' }));
    expect(current()).toBe('34');
  });

  it('marks the last step shown when the chosen one is no longer shown after a jump to the end', () => {
    const running = buildStepEvents.slice(0, 33);
    const { rerender } = render(output(running));
    let lines = running;
    const log = laidOut(running);
    Object.defineProperty(log, 'scrollHeight', {
      configurable: true,
      get: () => lines.length * LINE_PX,
    });
    Object.defineProperty(log, 'clientHeight', {
      configurable: true,
      value: 400,
    });
    let top = 0;
    Object.defineProperty(log, 'scrollTop', {
      configurable: true,
      get: () => top,
      set: (value: number) => {
        top = Math.max(0, Math.min(value, log.scrollHeight - log.clientHeight));
      },
    });
    const nav = screen.getByRole('navigation', { name: 'Steps' });
    fireEvent.click(
      within(nav).getByRole('button', { name: /^reviewer · #12 \(2\)/ }),
    );
    expect(log.scrollTop).toBe(lines.length * LINE_PX - 400);
    expect(current()).toBe('17');
    lines = [...running.slice(20), event(34, 'text', 'Shipping')];
    rerender(output(lines, { dropped: 20 }));
    expect(current()).toBe('29');
    fireEvent.scroll(log);
    expect(current()).toBe('29');
  });

  it('keeps a step chosen in the middle current when a new step arrives', () => {
    const { rerender } = render(output(runningStepEvents));
    laidOut([...runningStepEvents, newStepEvent]);
    const nav = screen.getByRole('navigation', { name: 'Steps' });
    fireEvent.click(within(nav).getByRole('button', { name: /^builder/ }));
    expect(current()).toBe('4');
    rerender(output([...runningStepEvents, newStepEvent]));
    expect(current()).toBe('4');
  });

  it('marks no row current and keeps the empty text for a run with no step', () => {
    render(output(plainEvents));
    expect(current()).toBeNull();
    expect(screen.getByRole('navigation', { name: 'Steps' }).textContent).toBe(
      'No steps yet.',
    );
    cleanup();
    render(output(plainEvents, { ended: true }));
    expect(current()).toBeNull();
    expect(screen.getByRole('navigation', { name: 'Steps' }).textContent).toBe(
      'No steps.',
    );
  });
});
