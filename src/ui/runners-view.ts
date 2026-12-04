import { formatCount } from './format.ts';
import type { RunnerItem } from './runners-api.ts';
import { SOURCE_URL } from './source-url.ts';

export const RUNNERS_TITLE = 'Runners';
export const RUNNERS_PATH = '/runners';
export const ONLINE = 'Online';
export const NOT_RESPONDING = 'Not responding';
export const NO_AGENT = 'None';
export const NO_RUNNER = 'No runner yet.';
export const START_ONE = 'Start one in a container or a virtual machine with:';
export const OR_IN_DOCKER = 'Or run it in Docker: see ';
export const RUNNER_GUIDE = 'Running a runner in Docker';
export const RUNNER_GUIDE_URL = `${SOURCE_URL}/blob/main/docs/runner.md`;
export const REMOVE = 'Remove';
export const REMOVING = 'Removing…';
export const REMOVE_TEXT = 'It comes back if it asks for work again.';

export function runnersSummary(runners: readonly RunnerItem[]): string {
  const online = runners.filter((runner) => runner.online).length;
  const total = runners.length;
  return `${formatCount(online)} online · ${formatCount(total)} runner${total === 1 ? '' : 's'}`;
}

export function slotsText({ busy, slots }: RunnerItem): string {
  return `${formatCount(busy)} / ${formatCount(slots)}`;
}

export function removable(runner: RunnerItem): boolean {
  return !runner.online && runner.busy === 0;
}

export function removeTitle(name: string): string {
  return `Remove ${name}?`;
}

export function runnerStartCommand(origin: string): string {
  return `factorydeck runner start ${origin}`;
}
