import { FactorySettingsError } from '../factory/settings.ts';

export const ROLE_AGENTS = ['claude-code', 'codex'] as const;
const ROLES = ['worker', 'reviewer', 'shipper'] as const;
const SHOWN_LENGTH = 40;

function isRoleAgent(value: unknown): value is string {
  return ROLE_AGENTS.some((agent) => agent === value);
}

function shown(value: string): string {
  const text = JSON.stringify(value);
  return text.length > SHOWN_LENGTH
    ? `${text.slice(0, SHOWN_LENGTH - 1)}…`
    : text;
}

function invalid(reason: string): FactorySettingsError {
  return new FactorySettingsError(`Invalid agents.by_role: ${reason}`);
}

function mappingOf(byRole: unknown): Map<string, unknown> {
  if (typeof byRole !== 'object' || byRole === null || Array.isArray(byRole)) {
    throw invalid('it must be a mapping of worker, reviewer and shipper');
  }
  const mapping = new Map<string, unknown>(Object.entries(byRole));
  for (const key of mapping.keys()) {
    if (!ROLES.some((role) => role === key)) {
      throw invalid(`unknown key ${shown(key)}`);
    }
  }
  return mapping;
}

export function roleAgentsOf(
  byRole: unknown,
  used: readonly unknown[] | undefined,
): string[] {
  if (byRole === undefined) return [];
  const mapping = mappingOf(byRole);
  const explicit: string[] = [];
  for (const role of ROLES) {
    if (!mapping.has(role)) continue;
    const agent = mapping.get(role);
    if (!isRoleAgent(agent)) {
      throw invalid(`${role} must be claude-code or codex`);
    }
    if (!(used ?? []).includes(agent)) {
      throw invalid(`${role} ${agent} is not in agents.used`);
    }
    explicit.push(agent);
  }
  if (explicit.length === 0) return [];
  const orchestrator = used?.[0];
  if (!isRoleAgent(orchestrator)) {
    throw invalid(
      'the first agent of agents.used must be claude-code or codex',
    );
  }
  return [...new Set([orchestrator, ...explicit])];
}

export function isClaimedRoleAgents(
  value: unknown,
  agent: string,
): value is string[] {
  if (!Array.isArray(value)) return false;
  const list = value as unknown[];
  if (list.length === 0) return true;
  return (
    list.length <= ROLE_AGENTS.length &&
    list[0] === agent &&
    list.every(isRoleAgent) &&
    new Set(list).size === list.length
  );
}
