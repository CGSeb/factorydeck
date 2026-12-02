export type EventKind = 'text' | 'action' | 'failure' | 'notice' | 'summary';

export interface AgentEvent {
  kind: EventKind;
  message: string;
}
