import { describe, expect, it } from 'vitest';
import { defaultTeamInUse } from './connection-types.ts';

describe('defaultTeamInUse', () => {
  it('names the projects sorted by name, with their slugs', () => {
    expect(
      defaultTeamInUse([
        { slug: 'shop', name: 'shop' },
        { slug: 'blog', name: 'Blog' },
      ]),
    ).toEqual({
      error: 'DEFAULT_TEAM_IN_USE',
      message: "Projects use the connection's default team: Blog, shop.",
      projects: [
        { slug: 'blog', name: 'Blog' },
        { slug: 'shop', name: 'shop' },
      ],
    });
  });

  it("names a Jira connection's default Jira project", () => {
    expect(
      defaultTeamInUse([{ slug: 'shop', name: 'Shop' }], 'jira'),
    ).toMatchObject({
      error: 'DEFAULT_TEAM_IN_USE',
      message: "Projects use the connection's default Jira project: Shop.",
    });
  });
});
