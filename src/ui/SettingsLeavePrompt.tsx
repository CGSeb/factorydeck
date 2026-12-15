import { type ReactElement, useMemo, useState } from 'react';
import { AUTOMATION_LOST, LEAVE_AUTOMATION } from './automation-form.ts';
import { Dialog } from './components/Dialog.tsx';
import { LEAVE_TOKEN } from './git-host-view.ts';
import { useLeaveGuard } from './leave-guard.ts';
import { LEAVE_QUESTION } from './role-rules-rows.ts';
import { LEAVE_TRACKER, TRACKER_LOST } from './tracker-form-view.ts';
import { LEAVE_WEBHOOK, WEBHOOK_LOST } from './webhooks-view.ts';

export type UnsavedSection =
  'rules' | 'workItemRules' | 'automation' | 'tracker' | 'gitHost' | 'webhook';

export type Unsaved = Partial<Record<UnsavedSection, boolean>>;

interface LeaveWording {
  question: string;
  text: string;
}

function rulesWording(unsaved: Unsaved): LeaveWording | undefined {
  const role = unsaved.rules === true;
  const workItem = unsaved.workItemRules === true;
  if (!role && !workItem) return undefined;
  const lost =
    role && workItem
      ? 'the role rules and the work item rules'
      : role
        ? 'the role rules'
        : 'the work item rules';
  return {
    question: LEAVE_QUESTION,
    text: `Your changes to ${lost} are lost.`,
  };
}

export function leaveWording(unsaved: Unsaved): LeaveWording | undefined {
  const rules = rulesWording(unsaved);
  if (rules !== undefined) return rules;
  if (unsaved.automation === true) {
    return { question: LEAVE_AUTOMATION, text: AUTOMATION_LOST };
  }
  if (unsaved.tracker === true) {
    return { question: LEAVE_TRACKER, text: TRACKER_LOST };
  }
  if (unsaved.gitHost === true) {
    return {
      question: LEAVE_TOKEN,
      text: 'The token you typed and the host you chose are not saved.',
    };
  }
  if (unsaved.webhook !== true) return undefined;
  return { question: LEAVE_WEBHOOK, text: WEBHOOK_LOST };
}

export function SettingsLeavePrompt({
  unsaved,
  stays,
}: {
  unsaved: Unsaved;
  stays?: ((pathname: string) => boolean) | undefined;
}): ReactElement | null {
  const wording = leaveWording(unsaved);
  const blocker = useLeaveGuard(wording !== undefined, stays);
  if (blocker.state !== 'blocked' || wording === undefined) return null;
  return (
    <Dialog
      title={wording.question}
      text={wording.text}
      cancelLabel="Stay"
      onCancel={() => {
        blocker.reset();
      }}
      danger={{
        label: 'Leave',
        onClick: () => {
          blocker.proceed();
        },
      }}
    />
  );
}

export function useUnsaved(): {
  unsaved: Unsaved;
  onRulesChanged: (changed: boolean) => void;
  onWorkItemRulesChanged: (changed: boolean) => void;
  onGitHostChanged: (changed: boolean) => void;
  onAutomationChanged: (changed: boolean) => void;
  onTrackerChanged: (changed: boolean) => void;
  onWebhookChanged: (changed: boolean) => void;
} {
  const [unsaved, setUnsaved] = useState<Unsaved>({});
  const reports = useMemo(() => {
    const report = (section: UnsavedSection) => (changed: boolean) => {
      setUnsaved((previous) =>
        previous[section] === changed
          ? previous
          : { ...previous, [section]: changed },
      );
    };
    return {
      onRulesChanged: report('rules'),
      onWorkItemRulesChanged: report('workItemRules'),
      onGitHostChanged: report('gitHost'),
      onAutomationChanged: report('automation'),
      onTrackerChanged: report('tracker'),
      onWebhookChanged: report('webhook'),
    };
  }, []);
  return { unsaved, ...reports };
}
