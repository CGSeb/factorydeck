import type { FakeLinearIssue } from './fake-linear-issues.ts';

export const DEMO_LINEAR_QUESTIONS = [
  'Two questions before building bulk edit:',
  '',
  '1. Which fields can be edited at once: status only, or status and assignee?',
  '2. Should a bulk edit be undoable?',
].join('\n');

export function questionsOf(
  updatedAt: string,
  questions: string,
): Pick<FakeLinearIssue, 'history' | 'comments'> {
  const moved = Date.parse(updatedAt);
  const at = (minutes: number) =>
    new Date(moved + minutes * 60_000).toISOString();
  return {
    history: [{ createdAt: updatedAt, from: 'Todo', to: 'Needs spec' }],
    comments: [
      {
        id: 'questions',
        body: questions,
        createdAt: at(-1),
        user: { name: 'Factory Agent', displayName: 'factory-agent' },
      },
      {
        id: 'reply',
        body: 'I will answer this one today.',
        createdAt: at(30),
        user: { name: 'Demo Manager', displayName: 'demo-manager' },
        parent: 'questions',
      },
    ],
  };
}
