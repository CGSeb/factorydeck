import { compareText } from '../text/compare.ts';
import type { TeamProject } from './project-types.ts';

export function byProjectOrder(left: TeamProject, right: TeamProject): number {
  return (
    compareText(left.name.toLowerCase(), right.name.toLowerCase()) ||
    compareText(left.name, right.name) ||
    left.id - right.id
  );
}
