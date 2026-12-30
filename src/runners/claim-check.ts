import { INSTANCE_ERROR, agentNames, isInstance } from './heartbeat.ts';

const MAX_EXCLUDE = 16;

export interface Claim {
  instance: string;
  exclude: string[];
  skipAgents: string[];
  roleAgents: boolean;
}

export type CheckedClaim =
  { ok: true; claim: Claim } | { ok: false; error: string; field: keyof Claim };

function isSlugList(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= MAX_EXCLUDE &&
    (value as unknown[]).every((slug) => typeof slug === 'string')
  );
}

export function checkClaim(body: Record<string, unknown>): CheckedClaim {
  const { instance, exclude = [], skipAgents = [], roleAgents = false } = body;
  if (!isInstance(instance)) {
    return { ok: false, error: INSTANCE_ERROR, field: 'instance' };
  }
  if (!isSlugList(exclude)) {
    return {
      ok: false,
      error: 'Exclude must be a list of project slugs',
      field: 'exclude',
    };
  }
  const skipped = agentNames(skipAgents);
  if (skipped === undefined) {
    return {
      ok: false,
      error: 'Skip agents must be a list of agent names',
      field: 'skipAgents',
    };
  }
  if (typeof roleAgents !== 'boolean') {
    return {
      ok: false,
      error: 'roleAgents must be a boolean',
      field: 'roleAgents',
    };
  }
  return {
    ok: true,
    claim: { instance, exclude, skipAgents: skipped, roleAgents },
  };
}
