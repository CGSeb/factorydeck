import { afterEach, describe, expect, it, vi } from 'vitest';
import { LINEAR_NO_ANSWER, LINEAR_READ_TIMEOUT_MS } from './linear-client.ts';
import {
  CloseFailure,
  LINEAR_MOVE_REFUSED,
  closeAsk,
  moveTicket,
  targetState,
} from './linear-close.ts';
import type { LinearTransport } from './linear.ts';

const STATES = [
  { id: 's-review', name: 'In Review', type: 'started', position: 1 },
  { id: 's-closed', name: 'Closed', type: 'completed', position: 4 },
  { id: 's-done', name: 'Done', type: 'completed', position: 3 },
  { id: 's-canceled', name: 'Canceled', type: 'canceled', position: 2 },
];

afterEach(() => {
  vi.useRealTimers();
});

describe('targetState', () => {
  it('takes the completed status with the lowest position', () => {
    expect(targetState(STATES, 'ENG', null)).toMatchObject({ id: 's-done' });
  });

  it('takes tracker.done by its exact name', () => {
    expect(targetState(STATES, 'ENG', 'Canceled')).toMatchObject({
      id: 's-canceled',
    });
    expect(targetState(STATES, 'ENG', 'canceled')).toEqual({
      missing: 'Linear team ENG has no status canceled.',
    });
  });

  it('names a team without a completed status', () => {
    expect(targetState(STATES.slice(0, 1), 'ENG', null)).toEqual({
      missing: 'Linear team ENG has no completed status.',
    });
  });
});

describe('closeAsk', () => {
  it('stops after 30 seconds without an answer', async () => {
    vi.useFakeTimers();
    const hanging: LinearTransport = () => new Promise(() => undefined);
    const asked = closeAsk(hanging, 'lin_api_test')('query X { a }', {});
    const settled = asked.catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(LINEAR_READ_TIMEOUT_MS);
    const error = await settled;
    expect(error).toBeInstanceOf(CloseFailure);
    expect(error).toMatchObject({ message: LINEAR_NO_ANSWER, stops: true });
  });

  it('does not stop on a refusal that concerns one ticket', async () => {
    const refused: LinearTransport = () =>
      Promise.resolve({
        status: 200,
        headers: {},
        body: {
          errors: [
            {
              message: 'Entity not found',
              extensions: { code: 'INVALID_INPUT' },
            },
          ],
        },
      });
    await expect(
      closeAsk(refused, 'lin_api_test')('query X { a }', {}),
    ).rejects.toMatchObject({
      message: 'Linear refused the request: Entity not found.',
      stops: false,
    });
  });
});

describe('moveTicket', () => {
  it('fails a move Linear did not save', async () => {
    const unsaved: LinearTransport = () =>
      Promise.resolve({
        status: 200,
        headers: {},
        body: { data: { issueUpdate: { success: false } } },
      });
    await expect(
      moveTicket(
        closeAsk(unsaved, 'lin_api_test'),
        {
          id: 'issue-1',
          ref: 'ENG-1',
          state: { id: 's-review', name: 'In Review', type: 'started' },
        },
        { id: 's-done', name: 'Done', type: 'completed', position: 3 },
      ),
    ).rejects.toMatchObject({ message: LINEAR_MOVE_REFUSED, stops: false });
  });
});
