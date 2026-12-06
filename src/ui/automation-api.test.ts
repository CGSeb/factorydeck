import { describe, expect, it } from 'vitest';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import { automationSaver } from './automation-api.ts';
import { automationOff } from './automation-fixtures.ts';

function answering(status: number, body?: unknown): typeof fetch {
  return () =>
    Promise.resolve(
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
    );
}

const settings = {
  autoBuild: true,
  autoFix: false,
  milestone: '2.1',
  maxRunning: null,
  runnerLabels: ['GPU'],
  priorityLabels: ['P0', 'P1'],
  model: 'opus',
  effort: 'medium' as const,
};

describe('automationSaver', () => {
  it('sends the five settings with PUT to the project automation', async () => {
    const calls: [string, RequestInit | undefined][] = [];
    const fetchImpl: typeof fetch = (input, init) => {
      calls.push([
        input instanceof Request ? input.url : input.toString(),
        init,
      ]);
      return answering(200, automationOff)(input, init);
    };
    await automationSaver(fetchImpl)(7, settings);
    const [url, init] = calls[0] ?? [];
    expect(url).toBe('/api/admin/projects/7/automation');
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(typeof init?.body === 'string' ? init.body : '')).toEqual(
      settings,
    );
  });

  it('reads the automation of a 200', async () => {
    await expect(
      automationSaver(answering(200, automationOff))(1, settings),
    ).resolves.toEqual({ status: 'saved', automation: automationOff });
  });

  it('reads a 400 refusal under its field', async () => {
    await expect(
      automationSaver(
        answering(400, { error: 'Labels refused', field: 'runnerLabels' }),
      )(1, settings),
    ).resolves.toEqual({
      status: 'invalid',
      field: 'runnerLabels',
      message: 'Labels refused',
    });
  });

  it('reads 404 as missing and 503 as the database unreachable', async () => {
    await expect(
      automationSaver(answering(404, { error: 'Not found' }))(1, settings),
    ).resolves.toEqual({ status: 'missing' });
    await expect(
      automationSaver(answering(503, { status: 'unreachable' }))(1, settings),
    ).resolves.toEqual({ status: 'failed', message: DATABASE_UNREACHABLE });
  });

  it('shows the message of any other failure, or Could not reach the server', async () => {
    await expect(
      automationSaver(answering(403, { error: 'Managers only' }))(1, settings),
    ).resolves.toEqual({ status: 'failed', message: 'Managers only' });
    await expect(
      automationSaver(answering(400, { error: 'Odd', field: 'other' }))(
        1,
        settings,
      ),
    ).resolves.toEqual({ status: 'failed', message: 'Odd' });
    await expect(
      automationSaver(answering(200, { autoBuild: 'yes' }))(1, settings),
    ).resolves.toEqual({ status: 'failed', message: SERVER_UNREACHABLE });
    await expect(
      automationSaver(() => Promise.reject(new Error('offline')))(1, settings),
    ).resolves.toEqual({ status: 'failed', message: SERVER_UNREACHABLE });
  });
});
