import {
  DATABASE_UNREACHABLE,
  OFFLINE,
  SERVER_UNREACHABLE,
  failed,
  fetchAdminView,
  isRecord,
  send,
} from './api-client.ts';
import { PROJECTS_URL } from './projects-api.ts';

const MISSING_RETRY_SECONDS = 10;

export type RulesView<Rule> =
  | { status: 'ok'; refreshSeconds: number; rules: Rule[]; builtIn: Rule[] }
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
  if (!isRecord(body)) return failed();
  const { error, field, rule } = body;
  const message =
    typeof error === 'string' && error !== '' ? error : SERVER_UNREACHABLE;
  if (field === 'rules') {
    return { status: 'invalid', field, rule: undefined, message };
  }
  const known = endpoint.fields.find((name) => name === field);
  if (known === undefined) return failed(message);
  if (typeof rule !== 'number' || !Number.isInteger(rule) || rule < 0) {
    return failed(message);
  }
  return { status: 'invalid', field: known, rule, message };
}

function missingOn404<Rule>(status: number): RulesView<Rule> | undefined {
  return status === 404
    ? { status: 'missing', refreshSeconds: MISSING_RETRY_SECONDS }
    : undefined;
}

export function rulesLoader<Rule>(
  endpoint: RulesEndpoint<Rule, string>,
  fetchImpl: typeof fetch,
): LoadRules<Rule> {
  return (projectId) =>
    fetchAdminView(
      fetchImpl,
      rulesUrl(endpoint.kind, projectId),
      (body, refreshSeconds): RulesView<Rule> | undefined => {
        const rules = rulesOf(endpoint, body);
        const builtIn = rulesOf(endpoint, body, 'builtIn');
        if (body['status'] !== 'ok' || rules === undefined) return undefined;
        if (builtIn === undefined) return undefined;
        return { status: 'ok', refreshSeconds, rules, builtIn };
      },
      { early: (status) => missingOn404<Rule>(status) },
    );
}

export function rulesSaver<Rule, F extends string>(
  endpoint: RulesEndpoint<Rule, F>,
  fetchImpl: typeof fetch,
): SaveRules<Rule, F> {
  return async (projectId, rules) => {
    const reply = await send(fetchImpl, rulesUrl(endpoint.kind, projectId), {
      method: 'PUT',
      json: { rules },
    });
    if (reply === OFFLINE) return failed();
    const saved = rulesOf(endpoint, reply.body);
    if (reply.status === 200 && saved !== undefined) {
      return { status: 'saved', rules: saved };
    }
    if (reply.status === 404) return { status: 'missing' };
    if (reply.status === 503) return failed(DATABASE_UNREACHABLE);
    if (reply.status === 400) return refusalOf(endpoint, reply.body);
    return failed();
  };
}
