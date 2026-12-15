import type {
  AutomationField,
  AutomationSettings,
  ProjectAutomation,
} from '../team/project-types.ts';
import {
  DATABASE_UNREACHABLE,
  OFFLINE,
  defaultFetch,
  errorOf,
  failed,
  isRecord,
  send,
} from './api-client.ts';
import { isAutomation } from './automation-shape.ts';
import { PROJECTS_URL } from './projects-api.ts';

export type { AutomationField, AutomationSettings };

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
  fetchImpl: typeof fetch = defaultFetch,
): SaveAutomation {
  return async (id, settings) => {
    const reply = await send(
      fetchImpl,
      `${PROJECTS_URL}/${String(id)}/automation`,
      { method: 'PUT', json: settings },
    );
    if (reply === OFFLINE) return failed();
    const { status, body } = reply;
    if (status === 200 && isAutomation(body)) {
      return { status: 'saved', automation: body };
    }
    if (status === 404) return { status: 'missing' };
    if (status === 503) return failed(DATABASE_UNREACHABLE);
    const message = errorOf(body);
    const field = automationFieldOf(body);
    if (status === 400 && message !== undefined && field !== undefined) {
      return { status: 'invalid', field, message };
    }
    return failed(message);
  };
}
