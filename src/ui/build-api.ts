import type { IssueJob } from '../runners/job-types.ts';
import {
  DATABASE_UNREACHABLE,
  OFFLINE,
  type Reply,
  SERVER_UNREACHABLE,
  defaultFetch,
  isRecord,
  send,
} from './api-client.ts';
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

const UNREACHED: BuildOutcome = {
  status: 'refused',
  message: SERVER_UNREACHABLE,
};

function refusalOf({ status, body }: Reply): BuildOutcome {
  if (status === 503) {
    return { status: 'refused', message: DATABASE_UNREACHABLE };
  }
  if (status < 400 || status >= 500) return UNREACHED;
  const error = isRecord(body) ? body['error'] : undefined;
  if (typeof error !== 'string' || error === '') return UNREACHED;
  const jobId = isRecord(body) ? body['jobId'] : undefined;
  return {
    status: 'refused',
    message: error,
    ...(status === 409 &&
    typeof jobId === 'number' &&
    Number.isSafeInteger(jobId) &&
    jobId > 0
      ? { jobId }
      : {}),
  };
}

export function issueBuilder(
  fetchImpl: typeof fetch = defaultFetch,
): BuildIssue {
  return async ({ project, reference }) => {
    const reply = await send(fetchImpl, JOBS_URL, {
      method: 'POST',
      json: { project, issue: reference },
    });
    if (reply === OFFLINE) return UNREACHED;
    if (reply.status !== 201) return refusalOf(reply);
    const { body } = reply;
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
