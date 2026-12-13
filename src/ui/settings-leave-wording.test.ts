import { describe, expect, it } from 'vitest';
import { leaveWording } from './SettingsLeavePrompt.tsx';

describe('leaveWording', () => {
  it('asks about the webhook only when no other section has unsaved changes', () => {
    expect(leaveWording({ webhook: true })).toEqual({
      question: 'Leave without saving the webhook?',
      text: 'Your changes to the webhook are lost.',
    });
    expect(leaveWording({ webhook: false })).toBeUndefined();
    expect(leaveWording({ gitHost: true, webhook: true })?.question).toBe(
      'Leave without saving the token?',
    );
    expect(leaveWording({ tracker: true, webhook: true })?.question).toBe(
      'Leave without saving the issue tracker?',
    );
    expect(leaveWording({ automation: true, webhook: true })?.question).toBe(
      'Leave without saving the automation?',
    );
    expect(leaveWording({ rules: true, webhook: true })?.question).toBe(
      'Leave without saving the rules?',
    );
  });
});
