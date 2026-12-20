// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RunEventItem } from './job-api.ts';
import { event } from './job-fixtures.ts';
import {
  newStepEvent,
  runningStepEvents,
  subagentStep,
} from './job-step-fixtures.ts';
import { JobOutput } from './JobOutput.tsx';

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

function current(): string | null {
  const nav = screen.getByRole('navigation', { name: 'Steps' });
  return (
    nav.querySelector('[aria-current="step"]')?.getAttribute('data-step-row') ??
    null
  );
}

describe('the steps menu of JobOutput', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(cleanup);

  it('scrolls the current row into view inside the menu on first render and on a new step, but not while scrolled up', () => {
    const rowPx = 30;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: HTMLElement) {
        const scroller = this.closest<HTMLElement>('.fd-job-steps-scroll');
        if (this.classList.contains('fd-job-steps-scroll'))
          return DOMRect.fromRect({ x: 0, y: 0, width: 100, height: 60 });
        const row = this.dataset['stepRow'];
        if (row === undefined || scroller === null)
          return DOMRect.fromRect({ x: 0, y: 0, width: 100, height: 0 });
        const rows = [...scroller.querySelectorAll('[data-step-row]')];
        const index = rows.findIndex(
          (found) => found.getAttribute('data-step-row') === row,
        );
        return DOMRect.fromRect({
          x: 0,
          y: index * rowPx - scroller.scrollTop,
          width: 100,
          height: rowPx,
        });
      },
    );
    const { rerender } = render(output(runningStepEvents));
    const scroller = screen
      .getByRole('navigation', { name: 'Steps' })
      .querySelector<HTMLElement>('.fd-job-steps-scroll');
    if (scroller === null) throw new Error('No menu scroller');
    expect(scroller.scrollTop).toBe(5 * rowPx + 8 - 60);
    rerender(output([...runningStepEvents, newStepEvent]));
    expect(current()).toBe('23');
    expect(scroller.scrollTop).toBe(6 * rowPx + 8 - 60);
    const log = screen.getByRole('log');
    Object.defineProperty(log, 'scrollHeight', {
      configurable: true,
      value: 1000,
    });
    log.scrollTop = 0;
    fireEvent.scroll(log);
    const scrolled = scroller.scrollTop;
    const more = [
      ...runningStepEvents,
      newStepEvent,
      event(
        24,
        'action',
        'Start a subagent: Ship #12',
        subagentStep('shipper'),
      ),
    ];
    rerender(output(more));
    expect(scroller.scrollTop).toBe(scrolled);
  });
});
