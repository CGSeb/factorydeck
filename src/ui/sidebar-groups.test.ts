import { describe, expect, it } from 'vitest';
import { type SidebarLink, linkGroups } from './components/SidebarPanel.tsx';
import { managerLinks, sectionLinks } from './section-links.ts';

describe('sidebar link groups', () => {
  function labels(groups: readonly SidebarLink[][]): string[][] {
    return groups.map((group) => group.map(({ label }) => label));
  }

  it('groups the links of a manager in four groups', () => {
    expect(
      labels(
        linkGroups([
          ...sectionLinks('/', undefined, true),
          ...managerLinks(true, '/', undefined),
        ]),
      ),
    ).toEqual([
      ['Overview', 'Features', 'Bugs'],
      ['Stats', 'Frictions', 'Sessions'],
      ['Jobs', 'Runners'],
      ['Team', 'Projects', 'Issue trackers'],
    ]);
  });

  it('leaves the manager group out for a dev, and Bugs out of the first group without bug tickets', () => {
    expect(
      labels(
        linkGroups([
          ...sectionLinks('/', undefined, false),
          ...managerLinks(false, '/', undefined),
        ]),
      ),
    ).toEqual([
      ['Overview', 'Features'],
      ['Stats', 'Frictions', 'Sessions'],
      ['Jobs', 'Runners'],
    ]);
  });
});
