// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { event } from './job-fixtures.ts';
import { JobOutput } from './JobOutput.tsx';

const lines = Array.from({ length: 30 }, (_, index) =>
  event(index + 1, 'text', `Line ${String(index + 1)}`),
);

function output(count: number) {
  return (
    <JobOutput
      lines={lines.slice(0, count)}
      dropped={0}
      total={count}
      empty={undefined}
      ended={false}
      labelledBy="heading"
    />
  );
}

function sized(log: HTMLElement, scrollHeight: number): void {
  Object.defineProperty(log, 'scrollHeight', {
    configurable: true,
    value: scrollHeight,
  });
  Object.defineProperty(log, 'clientHeight', {
    configurable: true,
    value: 480,
  });
}

describe('JobOutput', () => {
  afterEach(cleanup);

  it('keeps the scroll position when new events arrive while scrolled up', () => {
    const { rerender } = render(output(20));
    const log = screen.getByRole('log');
    sized(log, 1000);
    log.scrollTop = 100;
    fireEvent.scroll(log);
    sized(log, 1200);
    rerender(output(25));
    expect(log.scrollTop).toBe(100);
    fireEvent.click(screen.getByRole('button', { name: 'New output ↓' }));
    expect(log.scrollTop).toBe(1200);
    expect(screen.queryByRole('button', { name: 'New output ↓' })).toBeNull();
  });

  it('stays at the bottom when the reader is within 24 px of it', () => {
    const { rerender } = render(output(20));
    const log = screen.getByRole('log');
    sized(log, 1000);
    log.scrollTop = 500;
    fireEvent.scroll(log);
    sized(log, 1200);
    rerender(output(25));
    expect(log.scrollTop).toBe(1200);
    expect(screen.queryByRole('button', { name: 'New output ↓' })).toBeNull();
  });
});
