import type {
  AutomationField,
  AutomationSettings,
  ProjectAutomation,
} from '../team/project-types.ts';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import { isAutomation } from './automation-shape.ts';
import { PROJECTS_URL, errorOf } from './projects-api.ts';

export type { AutomationField, AutomationSettings };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export type SaveAutomationOutcome =
  | { status: 'saved'; automation: ProjectAutomation }
  | { status: 'invalid'; field: AutomationField; message: string }
  | { status: 'missing' }
  | { status: 'failed'; message: string };

export type SaveAutomation = (
  id: number,
  settings: AutomationSettings,
) => Promise<SaveAutomationOutcome>;

function isAutomationField(value: unknown): value is AutomationField {
  return (
    value === 'autoBuild' ||
    value === 'autoFix' ||
    value === 'milestone' ||
    value === 'maxRunning' ||
    value === 'runnerLabels' ||
    value === 'priorityLabels' ||
    value === 'model' ||
    value === 'effort'
  );
}

function automationFieldOf(body: unknown): AutomationField | undefined {
  const field = isRecord(body) ? body['field'] : undefined;
  return isAutomationField(field) ? field : undefined;
}

export function automationSaver(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): SaveAutomation {
  return async (id, settings) => {
    let response: Response;
    try {
      response = await fetchImpl(`${PROJECTS_URL}/${String(id)}/automation`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(settings),
      });
    } catch {
      return { status: 'failed', message: SERVER_UNREACHABLE };
    }
    const body: unknown = await response.json().catch(() => undefined);
    if (response.status === 200 && isAutomation(body)) {
      return { status: 'saved', automation: body };
    }
    if (response.status === 404) return { status: 'missing' };
    if (response.status === 503) {
      return { status: 'failed', message: DATABASE_UNREACHABLE };
    }
    const message = errorOf(body);
    const field = automationFieldOf(body);
    if (
      response.status === 400 &&
      message !== undefined &&
      field !== undefined
    ) {
      return { status: 'invalid', field, message };
    }
    return { status: 'failed', message: message ?? SERVER_UNREACHABLE };
  };
}
