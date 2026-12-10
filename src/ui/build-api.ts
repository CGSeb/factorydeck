import type { IssueJob } from '../runners/job-types.ts';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import { isJob } from './job-api.ts';
import { JOBS_URL } from './jobs-api.ts';

export interface BuildKey {
  project: string;
  reference: string;
}

export type BuildOutcome =
  | { status: 'queued'; job: IssueJob }
  | { status: 'refused'; message: string; jobId?: number | undefined };

export type BuildIssue = (key: BuildKey) => Promise<BuildOutcome>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const UNREACHED: BuildOutcome = {
  status: 'refused',
  message: SERVER_UNREACHABLE,
};

async function refusalOf(response: Response): Promise<BuildOutcome> {
  if (response.status === 503) {
    return { status: 'refused', message: DATABASE_UNREACHABLE };
  }
  if (response.status < 400 || response.status >= 500) return UNREACHED;
  const body: unknown = await response.json().catch(() => undefined);
  const error = isRecord(body) ? body['error'] : undefined;
  if (typeof error !== 'string' || error === '') return UNREACHED;
  const jobId = isRecord(body) ? body['jobId'] : undefined;
  return {
    status: 'refused',
    message: error,
    ...(response.status === 409 &&
    typeof jobId === 'number' &&
    Number.isSafeInteger(jobId) &&
    jobId > 0
      ? { jobId }
      : {}),
  };
}

export function issueBuilder(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): BuildIssue {
  return async ({ project, reference }) => {
    let response: Response;
    try {
      response = await fetchImpl(JOBS_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ project, issue: reference }),
      });
    } catch {
      return UNREACHED;
    }
    if (response.status !== 201) return refusalOf(response);
    const body: unknown = await response.json().catch(() => undefined);
    if (!isJob(body) || (body.state !== 'queued' && body.state !== 'running')) {
      return UNREACHED;
    }
    return {
      status: 'queued',
      job: {
        id: body.id,
        state: body.state,
        cancelRequested: body.cancelRequested,
        kind: body.kind,
        pausedUntil: body.pausedUntil,
      },
    };
  };
}
