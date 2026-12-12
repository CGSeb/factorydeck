import { useEffect, useState } from 'react';
import type { ReadyCounts } from '../sidebar/types.ts';
import { fetchJson } from './skills-api.ts';

export interface SidebarCounts {
  ready?: ReadyCounts | undefined;
  running?: number | undefined;
  yourMove?: number | undefined;
}

export interface RunningJobs {
  project: string | undefined;
  running: number;
}

export interface SidebarState extends SidebarCounts {
  runningJobs?: RunningJobs | undefined;
}

export type LoadSidebar = (
  project: string | undefined,
) => Promise<SidebarCounts | undefined>;

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

export function readyOf(body: unknown): ReadyCounts | undefined {
  if (typeof body !== 'object' || body === null || !('ready' in body)) {
    return undefined;
  }
  const { ready } = body;
  if (typeof ready !== 'object' || ready === null) return undefined;
  const feature = 'feature' in ready ? ready.feature : undefined;
  const bug = 'bug' in ready ? ready.bug : undefined;
  return isCount(feature) && isCount(bug) ? { feature, bug } : undefined;
}

export function runningOf(body: unknown): number | undefined {
  if (typeof body !== 'object' || body === null || !('jobs' in body)) {
    return undefined;
  }
  const { jobs } = body;
  if (typeof jobs !== 'object' || jobs === null || !('running' in jobs)) {
    return undefined;
  }
  return isCount(jobs.running) ? jobs.running : undefined;
}

export function yourMoveOf(body: unknown): number | undefined {
  if (typeof body !== 'object' || body === null || !('yourMove' in body)) {
    return undefined;
  }
  return isCount(body.yourMove) ? body.yourMove : undefined;
}

export function sidebarLoader(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): LoadSidebar {
  return async (project) => {
    const query = new URLSearchParams();
    if (project !== undefined) query.set('project', project);
    const search = query.toString();
    const body = await fetchJson(
      fetchImpl,
      search === '' ? '/api/sidebar' : `/api/sidebar?${search}`,
    );
    const ready = readyOf(body);
    const running = runningOf(body);
    const yourMove = yourMoveOf(body);
    return ready === undefined &&
      running === undefined &&
      yourMove === undefined
      ? undefined
      : { ready, running, yourMove };
  };
}

export function useSidebarCounts(
  load: LoadSidebar | undefined,
  project: string | undefined,
  refreshSeconds: number,
  version: number,
): SidebarState {
  const [counts, setCounts] = useState<SidebarState>({});
  useEffect(() => {
    if (load === undefined) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function poll(loader: LoadSidebar): Promise<void> {
      const next = await loader(project);
      if (!active) return;
      if (next !== undefined) {
        const { running } = next;
        setCounts((last) => ({
          ready: next.ready ?? last.ready,
          running: running ?? last.running,
          yourMove: next.yourMove ?? last.yourMove,
          runningJobs:
            running === undefined ? last.runningJobs : { project, running },
        }));
      }
      timer = setTimeout(() => void poll(loader), refreshSeconds * 1000);
    }
    void poll(load);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [load, project, refreshSeconds, version]);
  return counts;
}
