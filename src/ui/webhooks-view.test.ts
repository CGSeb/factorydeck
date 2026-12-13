import { describe, expect, it } from 'vitest';
import { KINDS } from '../notifications/types.ts';
import { opsHook, teamChannel } from './webhooks-fixtures.ts';
import {
  deliveryLine,
  deliveryText,
  eventsText,
  kindLabel,
} from './webhooks-view.ts';

const NOW = new Date('2026-05-20T12:00:00.000Z');

describe('kindLabel and eventsText', () => {
  it('names each kind', () => {
    expect(KINDS.map((kind) => kindLabel(kind))).toEqual([
      'Slack',
      'Discord',
      'Generic webhook',
    ]);
  });

  it('writes the events in their fixed order, whatever the answer order', () => {
    expect(
      eventsText(['waiting', 'merged', 'merge-refused', 'job-failed']),
    ).toBe(
      'Job failed, Pull request merged, Merge refused, Waiting for a person',
    );
    expect(eventsText(['merged'])).toBe('Pull request merged');
    expect(eventsText([])).toBe('');
  });
});

describe('deliveryLine', () => {
  it('says no message was sent when both times are empty', () => {
    const line = deliveryLine({
      ...teamChannel,
      lastSuccessAt: null,
      lastFailureAt: null,
    });
    expect(line).toEqual({ tone: 'muted', text: 'No message sent yet.' });
  });

  it('shows the last success when it is the later one', () => {
    const line = deliveryLine({
      ...teamChannel,
      lastSuccessAt: '2026-05-20T11:57:00.000Z',
      lastFailureAt: '2026-05-20T11:00:00.000Z',
      lastFailure: 'HTTP 500',
    });
    expect(line.tone).toBe('normal');
    expect(deliveryText(line, NOW)).toBe('Last sent 3 min ago');
  });

  it('shows the last failure when it is the later one', () => {
    const line = deliveryLine(opsHook);
    expect(line.tone).toBe('danger');
    expect(deliveryText(line, NOW)).toBe(
      'Last delivery failed 2 d ago: HTTP 500',
    );
  });

  it('shows the failure when both times are equal', () => {
    const at = '2026-05-20T11:57:00.000Z';
    const line = deliveryLine({
      ...teamChannel,
      lastSuccessAt: at,
      lastFailureAt: at,
      lastFailure: 'Timed out',
    });
    expect(deliveryText(line, NOW)).toBe(
      'Last delivery failed 3 min ago: Timed out',
    );
  });

  it('shows a failure alone, and one without a message', () => {
    const line = deliveryLine({
      ...teamChannel,
      lastSuccessAt: null,
      lastFailureAt: '2026-05-20T11:57:00.000Z',
      lastFailure: null,
    });
    expect(deliveryText(line, NOW)).toBe('Last delivery failed 3 min ago');
  });
});
