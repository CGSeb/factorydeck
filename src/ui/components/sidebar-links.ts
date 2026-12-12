import type { IconName } from './Icon.tsx';

export interface SidebarBadge {
  count: number;
  tone: 'neutral' | 'warning' | 'danger';
  unit?: string;
}

export interface SidebarLink {
  label: string;
  href: string;
  current: boolean;
  icon: IconName;
  badge?: SidebarBadge | undefined;
  group?: string | undefined;
}

export function linkGroups(
  links: readonly SidebarLink[],
): readonly SidebarLink[][] {
  const groups: SidebarLink[][] = [];
  for (const link of links) {
    const last = groups.at(-1);
    if (last !== undefined && last[0]?.group === link.group) last.push(link);
    else groups.push([link]);
  }
  return groups;
}

const BADGE_LIMIT = 99;

export function badgeText(count: number): string {
  return count > BADGE_LIMIT ? `${String(BADGE_LIMIT)}+` : String(count);
}

export function shownBadge(link: SidebarLink): SidebarBadge | undefined {
  return link.badge !== undefined && link.badge.count > 0
    ? link.badge
    : undefined;
}

export function linkName(link: SidebarLink): string {
  const badge = shownBadge(link);
  return badge === undefined
    ? link.label
    : `${link.label}, ${String(badge.count)} ${badge.unit ?? 'ready'}`;
}

export function linkTip(link: SidebarLink): string {
  const badge = shownBadge(link);
  return badge === undefined
    ? link.label
    : `${link.label} · ${String(badge.count)} ${badge.unit ?? 'ready'}`;
}
