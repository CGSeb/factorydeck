import type { Meta, StoryObj } from '@storybook/react-vite';
import { type ReactElement, useState } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { expect, userEvent, within } from 'storybook/test';
import {
  detailLoader,
  detailResponse,
  notFoundResponse,
  sessionWithSubAgents,
  sessionWithoutSubAgents,
} from './session-fixtures.ts';
import { codexSessionDetail } from './codex-session-fixtures.ts';
import type { LoadSession } from './sessions-api.ts';
import { heldAfterFirst, storyGate } from './story-gate.ts';
import { SessionPage } from './SessionPage.tsx';

const SCOPE = 'period=7d&project=%2Fhome%2Fdev%2Fexample-app';

const refreshed = storyGate();

function refreshingLoader(): LoadSession {
  return heldAfterFirst(refreshed, (call) => {
    const session =
      call === 1
        ? sessionWithSubAgents
        : {
            ...sessionWithSubAgents,
            state: 'waiting' as const,
            tokens: { ...sessionWithSubAgents.tokens, cacheRead: 5_610_000 },
          };
    return { ...detailResponse(session), refreshSeconds: 0.2 };
  });
}

function Refreshing(): ReactElement {
  const [load] = useState(refreshingLoader);
  return <SessionPage loadSession={load} />;
}

function ListPage(): ReactElement {
  const { search } = useLocation();
  return <p>Session list {search}</p>;
}

const meta = {
  component: SessionPage,
  decorators: [
    (Story, { parameters }) => (
      <MemoryRouter
        initialEntries={[
          typeof parameters['entry'] === 'string'
            ? parameters['entry']
            : '/sessions/7f3a9c21?project=%2Fhome%2Fdev%2Fexample-app&period=7d',
        ]}
      >
        <Routes>
          <Route path="/sessions/:id" element={<Story />} />
          <Route path="/sessions" element={<ListPage />} />
        </Routes>
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof SessionPage>;

export default meta;

type Story = StoryObj<typeof meta>;

const shuffled = {
  ...sessionWithSubAgents,
  subAgents: [...sessionWithSubAgents.subAgents].reverse(),
};

export const WithSubAgentsAndSkills: Story = {
  args: { loadSession: detailLoader(detailResponse(shuffled)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', {
      level: 1,
      name: 'Add the export button',
    });
    await expect(
      canvas.getByRole('link', { name: '← Sessions' }),
    ).toHaveAttribute('href', `/sessions?${SCOPE}`);
    await expect(canvas.getByText('Example App')).toHaveAttribute(
      'title',
      '/home/dev/example-app',
    );
    await expect(canvas.getByText('main, feat/export')).toBeVisible();
    const workItem = canvas.getByText(/^Work item/, { selector: 'span' });
    await expect(
      within(workItem).getByRole('link', { name: '#52' }),
    ).toHaveAttribute(
      'href',
      '/features/52?project=%2Fhome%2Fdev%2Fexample-app&period=7d',
    );
    await expect(
      canvas.getByRole('heading', { name: 'Sub-agents 3' }),
    ).toBeVisible();
    const rows = within(
      canvas.getByRole('group', { name: 'Sub-agents' }),
    ).getAllByRole('row');
    await expect(rows[0]).toHaveTextContent(
      'Sub-agentRoleWork itemStartedDurationTokens',
    );
    await expect(rows[1]).toHaveTextContent('Find the export codeExplore#52');
    await expect(rows[2]).toHaveTextContent(
      'Build #53 the export menubuilder#53',
    );
    await expect(rows[3]).toHaveTextContent('unassigned#52');
    const skills = canvas.getByRole('region', { name: 'Skills' });
    await expect(
      within(skills).getByRole('link', { name: 'kit:write-spec' }),
    ).toHaveAttribute('href', `/stats/skills/kit%3Awrite-spec?${SCOPE}`);
    await expect(skills).toHaveTextContent('No skill');
  },
};

export const WorkingOnABug: Story = {
  args: {
    loadSession: detailLoader(
      detailResponse({
        ...sessionWithSubAgents,
        kind: 'bug',
        subAgents: sessionWithSubAgents.subAgents.map((agent) =>
          agent.workItem === 52 ? { ...agent, kind: 'bug' as const } : agent,
        ),
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const workItem = await canvas.findByText(/^Work item/, {
      selector: 'span',
    });
    await expect(
      within(workItem).getByRole('link', { name: '#52' }),
    ).toHaveAttribute(
      'href',
      '/bugs/52?project=%2Fhome%2Fdev%2Fexample-app&period=7d',
    );
    const agents = within(canvas.getByRole('group', { name: 'Sub-agents' }));
    await expect(
      agents
        .getAllByRole('link', { name: '#52' })
        .map((link) => link.getAttribute('href')),
    ).toEqual([
      '/bugs/52?project=%2Fhome%2Fdev%2Fexample-app&period=7d',
      '/bugs/52?project=%2Fhome%2Fdev%2Fexample-app&period=7d',
    ]);
    await expect(agents.getByRole('link', { name: '#53' })).toHaveAttribute(
      'href',
      '/features/53?project=%2Fhome%2Fdev%2Fexample-app&period=7d',
    );
  },
};

export const WithAnOutcome: Story = {
  args: { loadSession: detailLoader(detailResponse(sessionWithSubAgents)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('Tokens, sub-agents included');
    await expect(canvas.getByText('4.2M')).toBeVisible();
    await expect(
      canvas.getByRole('group', { name: 'Tokens by kind' }),
    ).toHaveTextContent('Cache read 86%Cache write 10%Input 3%Output 2%');
    await expect(canvas.getByText('Outcome')).toBeVisible();
    await expect(canvas.getByText('Merged')).toBeVisible();
    await expect(canvas.getByText('serenity 86')).toBeVisible();
    await expect(canvas.getByText('1 review round')).toBeVisible();
    await expect(
      canvas.getByText('/home/dev/example-app/packages/web'),
    ).toBeVisible();
    await expect(canvas.getByText('First activity')).toBeVisible();
    await expect(canvas.getByText('Last activity')).toBeVisible();
  },
};

export const WithoutSubAgents: Story = {
  args: { loadSession: detailLoader(detailResponse(sessionWithoutSubAgents)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 1, name: 'b81e44d0' });
    await expect(canvas.getByText('Waiting for you')).toBeVisible();
    await expect(canvas.getByText('No sub-agents.')).toBeVisible();
    await expect(
      canvas.getByText('—', {
        selector: '.fd-session-line > .fd-session-mono',
      }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('heading', { name: 'Sub-agents 0' }),
    ).toBeVisible();
    await expect(canvas.queryByRole('heading', { name: 'Skills' })).toBeNull();
    await expect(
      canvas.queryByText(/^Work item/, { selector: 'span' }),
    ).toBeNull();
    await expect(canvas.queryByText('Outcome')).toBeNull();
  },
};

export const CodexSession: Story = {
  args: { loadSession: detailLoader(detailResponse(codexSessionDetail)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', {
      level: 1,
      name: 'Codex session d0d0cafe',
    });
    const line = canvasElement.querySelector('.fd-session-line');
    const tags = [...(line?.children ?? [])].map((tag) => tag.textContent);
    await expect(tags.slice(0, 2)).toEqual(['Waiting for you', 'Codex']);
    const subAgents = canvas.getByRole('group', { name: 'Sub-agents' });
    await expect(
      within(subAgents).getByText('/root/import_worker', {
        selector: 'strong',
      }),
    ).toBeVisible();
    await expect(within(subAgents).getAllByText('worker')).not.toHaveLength(0);
  },
};

export const ClaudeCodeSession: Story = {
  args: { loadSession: detailLoader(detailResponse(sessionWithoutSubAgents)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 1, name: 'b81e44d0' });
    const line = canvasElement.querySelector('.fd-session-line');
    await expect(line?.children[1]).toHaveTextContent('Claude Code');
  },
};

export const NotFound: Story = {
  args: { loadSession: detailLoader(notFoundResponse) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('Session not found.');
    const back = canvas.getByRole('link', { name: '← Sessions' });
    await expect(back).toHaveAttribute('href', `/sessions?${SCOPE}`);
    await userEvent.click(back);
    await canvas.findByText(`Session list ?${SCOPE}`);
  },
};

export const Loading: Story = {
  args: { loadSession: () => new Promise(() => undefined) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findAllByRole('status', { name: 'Loading' }),
    ).toHaveLength(2);
    await expect(
      canvas.getByRole('link', { name: '← Sessions' }),
    ).toBeVisible();
    await expect(
      canvasElement.querySelector('.fd-session-title-skeleton'),
    ).not.toBeNull();
    await expect(canvas.queryByText('Loading…')).toBeNull();
  },
};

export const DatabaseUnreachable: Story = {
  args: {
    loadSession: detailLoader({ status: 'unreachable', refreshSeconds: 3600 }),
  },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText(
      'Database unreachable. Try again in a moment.',
    );
  },
};

export const RefreshesWithoutReload: Story = {
  args: { loadSession: refreshingLoader() },
  render: () => <Refreshing />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('4.2M');
    await expect(canvas.getByText('Working')).toBeVisible();
    refreshed.open();
    await canvas.findByText('6.2M');
    await expect(canvas.getByText('Waiting for you')).toBeVisible();
  },
};

export const At1024: Story = {
  args: { loadSession: detailLoader(detailResponse(sessionWithSubAgents)) },
  decorators: [
    (Story) => (
      <div style={{ width: 1024 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('heading', {
      level: 1,
      name: 'Add the export button',
    });
  },
};
