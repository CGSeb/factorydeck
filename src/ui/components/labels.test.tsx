// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { RoundsBadge } from './RoundsBadge.tsx';
import { SerenityBadge } from './SerenityBadge.tsx';
import { StageBadge } from './StageBadge.tsx';

afterEach(cleanup);

describe('labels', () => {
  it('draws a stage badge as a 12 px bold pill that does not wrap', () => {
    render(<StageBadge stage="needs-spec" />);
    const { style } = screen.getByText('Needs spec');
    expect({
      borderRadius: style.borderRadius,
      fontSize: style.fontSize,
      fontWeight: style.fontWeight,
      padding: style.padding,
      whiteSpace: style.whiteSpace,
      background: style.background,
      color: style.color,
    }).toEqual({
      borderRadius: 'var(--fd-radius-pill)',
      fontSize: 'var(--fd-text-xs)',
      fontWeight: '700',
      padding: '3px 10px',
      whiteSpace: 'nowrap',
      background: 'var(--fd-warning-bg)',
      color: 'var(--fd-warning)',
    });
  });

  it.each([
    ['ready', 'Ready', 'var(--fd-pill-ready-bg)', 'var(--fd-pill-ready)'],
    [
      'working',
      'Working',
      'var(--fd-pill-working-bg)',
      'var(--fd-pill-working)',
    ],
    [
      'in-review',
      'In review',
      'var(--fd-pill-review-bg)',
      'var(--fd-pill-review)',
    ],
    ['merged', 'Merged', 'var(--fd-pill-merged-bg)', 'var(--fd-pill-merged)'],
    [
      'merged-by-person',
      'Merged by a person',
      'var(--fd-pill-merged-bg)',
      'var(--fd-pill-merged)',
    ],
    [
      'merged-after-person',
      'Merged after a person',
      'var(--fd-pill-merged-bg)',
      'var(--fd-pill-merged)',
    ],
    [
      'closed',
      'Closed without merge',
      'var(--fd-neutral-bg)',
      'var(--fd-neutral)',
    ],
    ['blocked', 'Blocked', 'var(--fd-danger-bg)', 'var(--fd-danger)'],
    ['open', 'Open', 'var(--fd-neutral-bg)', 'var(--fd-neutral)'],
  ] as const)(
    'draws the %s stage badge in the colours of the mockups',
    (stage, text, background, color) => {
      render(<StageBadge stage={stage} />);
      const { style } = screen.getByText(text);
      expect({ background: style.background, color: style.color }).toEqual({
        background,
        color,
      });
    },
  );

  it('renders no serenity badge without a report', () => {
    const { container } = render(<SerenityBadge report={null} />);
    expect(container.innerHTML).toBe('');
  });

  it('counts a score equal to its threshold as passing', () => {
    render(<SerenityBadge report={{ score: 80, threshold: 80 }} />);
    expect(screen.getByText('serenity 80').dataset['tone']).toBe('success');
  });

  it('renders no rounds badge with no rounds known, in review or not', () => {
    const { container } = render(
      <>
        <RoundsBadge rounds={null} />
        <RoundsBadge rounds={null} inReview />
      </>,
    );
    expect(container.innerHTML).toBe('');
  });
});
