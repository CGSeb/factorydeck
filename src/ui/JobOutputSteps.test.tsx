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
import { buildStepEvents, runnerStep } from './job-step-fixtures.ts';
import { JobOutput } from './JobOutput.tsx';

const LINE_PX = 20;
const LOG_TOP = 100;

function output(lines: readonly RunEventItem[]) {
  return (
    <JobOutput
      lines={lines}
      dropped={0}
      total={lines.length}
      empty={undefined}
      ended={false}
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

  it('marks no step while none is above the top of the log', () => {
    const lines = [
      event(1, 'text', 'Warming up'),
      event(2, 'text', 'Codex started', runnerStep('agent', 'Agent started')),
    ];
    render(output(lines));
    const log = laidOut(lines);
    log.scrollTop = 0;
    fireEvent.scroll(log);
    expect(current()).toBeNull();
    log.scrollTop = LINE_PX;
    fireEvent.scroll(log);
    expect(current()).toBe('2');
  });
});
