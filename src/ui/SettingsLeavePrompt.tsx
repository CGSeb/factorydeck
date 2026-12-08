import { type ReactElement, useCallback, useState } from 'react';
import { AUTOMATION_LOST, LEAVE_AUTOMATION } from './automation-form.ts';
import { Dialog } from './components/Dialog.tsx';
import { LEAVE_TOKEN } from './git-host-view.ts';
import { useLeaveGuard } from './leave-guard.ts';
import { LEAVE_QUESTION } from './role-rules-rows.ts';
import { LEAVE_TRACKER, TRACKER_LOST } from './tracker-form-view.ts';

export type UnsavedSection =
  'rules' | 'workItemRules' | 'automation' | 'tracker' | 'gitHost';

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
  if (unsaved.gitHost !== true) return undefined;
  return {
    question: LEAVE_TOKEN,
    text: 'The token you typed and the host you chose are not saved.',
  };
}

export function SettingsLeavePrompt({
  unsaved,
}: {
  unsaved: Unsaved;
}): ReactElement | null {
  const wording = leaveWording(unsaved);
  const blocker = useLeaveGuard(wording !== undefined);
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
} {
  const [unsaved, setUnsaved] = useState<Unsaved>({});
  const report = useCallback((section: UnsavedSection, changed: boolean) => {
    setUnsaved((previous) =>
      previous[section] === changed
        ? previous
        : { ...previous, [section]: changed },
    );
  }, []);
  const onRulesChanged = useCallback(
    (changed: boolean) => {
      report('rules', changed);
    },
    [report],
  );
  const onWorkItemRulesChanged = useCallback(
    (changed: boolean) => {
      report('workItemRules', changed);
    },
    [report],
  );
  const onGitHostChanged = useCallback(
    (changed: boolean) => {
      report('gitHost', changed);
    },
    [report],
  );
  const onAutomationChanged = useCallback(
    (changed: boolean) => {
      report('automation', changed);
    },
    [report],
  );
  const onTrackerChanged = useCallback(
    (changed: boolean) => {
      report('tracker', changed);
    },
    [report],
  );
  return {
    unsaved,
    onTrackerChanged,
    onRulesChanged,
    onWorkItemRulesChanged,
    onGitHostChanged,
    onAutomationChanged,
  };
}
