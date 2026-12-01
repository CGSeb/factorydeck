export const DEFAULT_AGENT = 'claude-code';
const AGENT_NAME = /^[a-z0-9-]{1,40}$/;

export function agentName(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const name = value.trim().toLowerCase();
  return AGENT_NAME.test(name) ? name : undefined;
}

export function projectAgentOf(used: unknown[] | undefined): string {
  return agentName(used?.[0]) ?? DEFAULT_AGENT;
}
