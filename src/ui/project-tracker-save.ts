import { SERVER_UNREACHABLE } from './auth-api.ts';
import {
  type FlowState,
  type ProjectTracker,
  answerMessage,
  isProjectTracker,
  trackerUrl,
} from './project-tracker-api.ts';

export type TrackerFormField =
  'connection' | 'team' | 'project' | 'label' | 'token';

export interface TrackerBody {
  connection: number;
  team: string | null;
  project: string | null;
  label: string | null;
  token?: string | null;
}

export type MissingKey = FlowState | 'done';

export type SaveTrackerChoice =
  | { status: 'saved'; tracker: ProjectTracker }
  | { status: 'missing' }
  | { status: 'invalid'; field: TrackerFormField; message: string }
  | { status: 'failed'; message: string; missing: MissingKey[] };

export type SaveProjectTracker = (
  id: number,
  body: TrackerBody,
) => Promise<SaveTrackerChoice>;

const FIELDS: readonly TrackerFormField[] = [
  'connection',
  'team',
  'project',
  'label',
  'token',
];

const MISSING_KEYS: readonly MissingKey[] = [
  'ready',
  'working',
  'needs_spec',
  'review',
  'blocked',
  'done',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fieldOf(value: unknown): TrackerFormField | undefined {
  return FIELDS.find((field) => field === value);
}

function missingOf(body: Record<string, unknown>): MissingKey[] {
  const missing = body['missing'];
  if (body['error'] !== 'MISSING_STATES' || !Array.isArray(missing)) return [];
  return missing.flatMap((item): MissingKey[] => {
    const key: unknown = isRecord(item) ? item['key'] : undefined;
    return MISSING_KEYS.filter((known) => known === key);
  });
}

function refusalOf(status: number, body: unknown): SaveTrackerChoice {
  const record = isRecord(body) ? body : {};
  const message = answerMessage(status, body);
  const field = fieldOf(record['field']);
  if (status === 400 && field !== undefined) {
    return { status: 'invalid', field, message };
  }
  if (status === 404 && typeof record['message'] !== 'string') {
    return { status: 'missing' };
  }
  return { status: 'failed', message, missing: missingOf(record) };
}

export function projectTrackerSaver(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): SaveProjectTracker {
  return async (id, body) => {
    let response: Response;
    try {
      response = await fetchImpl(trackerUrl(id), {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch {
      return { status: 'failed', message: SERVER_UNREACHABLE, missing: [] };
    }
    const answer: unknown = await response.json().catch(() => undefined);
    if (response.status === 200 && isProjectTracker(answer)) {
      return { status: 'saved', tracker: answer };
    }
    return refusalOf(response.status, answer);
  };
}
