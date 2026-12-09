import type { FakeJiraTicketData } from './fake-jira-tickets.ts';
import type { FakeJiraWorkflow } from './fake-jira-writes.ts';

const PRESETS_DOC = 'https://example.com/docs/filters';

const text = (value: string, href?: string) =>
  href === undefined
    ? { type: 'text', text: value }
    : { type: 'text', text: value, marks: [{ type: 'link', attrs: { href } }] };

const item = (value: string) => ({
  type: 'listItem',
  content: [{ type: 'paragraph', content: [text(value)] }],
});

export const DEMO_JIRA_QUESTIONS_ADF = {
  type: 'doc',
  version: 1,
  content: [
    {
      type: 'paragraph',
      content: [
        text('Two questions before building filter presets (see '),
        text('the filters guide', PRESETS_DOC),
        text('):'),
      ],
    },
    {
      type: 'orderedList',
      attrs: { order: 1 },
      content: [
        item('Are presets shared with the whole team, or kept per person?'),
        item('How many presets can one person save?'),
      ],
    },
  ],
};

export const DEMO_JIRA_QUESTIONS = [
  `Two questions before building filter presets (see the filters guide (${PRESETS_DOC})):`,
  '',
  '1. Are presets shared with the whole team, or kept per person?',
  '2. How many presets can one person save?',
].join('\n');

export const DEMO_JIRA_AGENT = 'Factory Agent';

export function jiraQuestionsOf(
  id: string,
  updated: string,
): Pick<FakeJiraTicketData, 'changelog' | 'comments'> {
  const moved = Date.parse(updated);
  const at = (minutes: number) =>
    new Date(moved + minutes * 60_000).toISOString();
  return {
    changelog: [
      {
        id: `${id}1`,
        created: updated,
        items: [
          {
            fieldId: 'status',
            from: 'abc-todo',
            fromString: 'To Do',
            to: 'abc-spec',
            toString: 'Needs spec',
          },
        ],
      },
    ],
    comments: [
      {
        id: `${id}1`,
        author: DEMO_JIRA_AGENT,
        created: at(-1),
        body: DEMO_JIRA_QUESTIONS_ADF,
      },
      {
        id: `${id}2`,
        author: 'Jira Automation',
        accountType: 'app',
        created: at(30),
        body: {
          type: 'doc',
          version: 1,
          content: [
            {
              type: 'paragraph',
              content: [text('This ticket waits for a spec answer.')],
            },
          ],
        },
      },
    ],
  };
}

export function everyWay(statuses: readonly string[]): FakeJiraWorkflow {
  return Object.fromEntries(
    statuses.map((from) => [
      from,
      statuses.flatMap((to, index) =>
        to === from ? [] : [{ id: String(11 + index * 10), name: to, to }],
      ),
    ]),
  );
}
