import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import { PROJECTS_URL } from './projects-api.ts';

const MISSING_RETRY_SECONDS = 10;

export type RulesView<Rule> =
  | { status: 'ok'; refreshSeconds: number; rules: Rule[]; defaults?: Rule[] }
  | { status: 'unreachable'; refreshSeconds: number }
  | { status: 'missing'; refreshSeconds: number };

export type LoadRules<Rule> = (
  projectId: number,
) => Promise<RulesView<Rule> | undefined>;

export type SaveRulesOutcome<Rule, F extends string> =
  | { status: 'saved'; rules: Rule[] }
  | {
      status: 'invalid';
      field: F | 'rules';
      rule: number | undefined;
      message: string;
    }
  | { status: 'missing' }
  | { status: 'failed'; message: string };

export type SaveRules<Rule, F extends string> = (
  projectId: number,
  rules: Rule[],
) => Promise<SaveRulesOutcome<Rule, F>>;

export interface RulesEndpoint<Rule, F extends string> {
  kind: string;
  fields: readonly F[];
  ruleOf: (value: Record<string, unknown>) => Rule | undefined;
}

export function rulesUrl(kind: string, projectId: number): string {
  return `${PROJECTS_URL}/${String(projectId)}/rules/${kind}`;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function rulesOf<Rule>(
  endpoint: RulesEndpoint<Rule, string>,
  body: unknown,
  field = 'rules',
): Rule[] | undefined {
  const rules = isRecord(body) ? body[field] : undefined;
  if (!Array.isArray(rules)) return undefined;
  const read: Rule[] = [];
  for (const value of rules) {
    const rule = isRecord(value) ? endpoint.ruleOf(value) : undefined;
    if (rule === undefined) return undefined;
    read.push(rule);
  }
  return read;
}

function refusalOf<Rule, F extends string>(
  endpoint: RulesEndpoint<Rule, F>,
  body: unknown,
): SaveRulesOutcome<Rule, F> {
  if (!isRecord(body)) return { status: 'failed', message: SERVER_UNREACHABLE };
  const { error, field, rule } = body;
  const message =
    typeof error === 'string' && error !== '' ? error : SERVER_UNREACHABLE;
  if (field === 'rules') {
    return { status: 'invalid', field, rule: undefined, message };
  }
  const known = endpoint.fields.find((name) => name === field);
  if (known === undefined) return { status: 'failed', message };
  if (typeof rule !== 'number' || !Number.isInteger(rule) || rule < 0) {
    return { status: 'failed', message };
  }
  return { status: 'invalid', field: known, rule, message };
}

export function rulesLoader<Rule>(
  endpoint: RulesEndpoint<Rule, string>,
  fetchImpl: typeof fetch,
): LoadRules<Rule> {
  return async (projectId) => {
    try {
      const response = await fetchImpl(rulesUrl(endpoint.kind, projectId));
      if (response.status === 404) {
        return { status: 'missing', refreshSeconds: MISSING_RETRY_SECONDS };
      }
      if (response.status !== 200 && response.status !== 503) return undefined;
      const body: unknown = await response.json();
      if (!isRecord(body) || typeof body['refreshSeconds'] !== 'number') {
        return undefined;
      }
      const refreshSeconds = body['refreshSeconds'];
      if (body['status'] === 'unreachable') {
        return { status: 'unreachable', refreshSeconds };
      }
      const rules = rulesOf(endpoint, body);
      if (body['status'] !== 'ok' || rules === undefined) return undefined;
      const defaults = rulesOf(endpoint, body, 'defaults');
      return {
        status: 'ok',
        refreshSeconds,
        rules,
        ...(defaults === undefined ? {} : { defaults }),
      };
    } catch {
      return undefined;
    }
  };
}

export function rulesSaver<Rule, F extends string>(
  endpoint: RulesEndpoint<Rule, F>,
  fetchImpl: typeof fetch,
): SaveRules<Rule, F> {
  return async (projectId, rules) => {
    let response: Response;
    try {
      response = await fetchImpl(rulesUrl(endpoint.kind, projectId), {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ rules }),
      });
    } catch {
      return { status: 'failed', message: SERVER_UNREACHABLE };
    }
    const body: unknown = await response.json().catch(() => undefined);
    const saved = rulesOf(endpoint, body);
    if (response.status === 200 && saved !== undefined) {
      return { status: 'saved', rules: saved };
    }
    if (response.status === 404) return { status: 'missing' };
    if (response.status === 503) {
      return { status: 'failed', message: DATABASE_UNREACHABLE };
    }
    if (response.status === 400) return refusalOf(endpoint, body);
    return { status: 'failed', message: SERVER_UNREACHABLE };
  };
}
