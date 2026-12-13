import { type RefObject, useEffect, useRef, useState } from 'react';

export type WebhookFocus = { edit: number } | 'add' | 'title';

interface FocusRequest {
  target: WebhookFocus;
  onlyIfLost: boolean;
}

function usable(element: Element | null): element is HTMLElement {
  return (
    element instanceof HTMLElement &&
    !(element instanceof HTMLButtonElement && element.disabled)
  );
}

function targetOf(
  root: HTMLElement | null,
  target: WebhookFocus,
): HTMLElement | undefined {
  if (root === null || target === 'title') return undefined;
  if (target !== 'add') {
    const edit = root.querySelector(
      `[data-webhook-edit="${String(target.edit)}"]`,
    );
    if (usable(edit)) return edit;
  }
  const add = root.querySelector('[data-webhook-add]');
  return usable(add) ? add : undefined;
}

function lost(): boolean {
  const active = document.activeElement;
  return active === null || active === document.body;
}

export function useWebhookFocus(
  root: RefObject<HTMLElement | null>,
  title: RefObject<HTMLHeadingElement | null>,
): (target: WebhookFocus, onlyIfLost?: boolean) => void {
  const [requests, setRequests] = useState(0);
  const request = useRef<FocusRequest>(undefined);
  useEffect(() => {
    const current = request.current;
    if (current === undefined) return;
    request.current = undefined;
    if (current.onlyIfLost && !lost()) return;
    (targetOf(root.current, current.target) ?? title.current)?.focus();
  }, [requests, root, title]);
  return (target, onlyIfLost = false) => {
    request.current = { target, onlyIfLost };
    setRequests((count) => count + 1);
  };
}
