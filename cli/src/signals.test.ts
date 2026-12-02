import { describe, expect, it } from 'vitest';
import { stopOnSignals } from './signals.ts';

function signals() {
  const listeners = new Map<string, (() => void)[]>();
  const exits: number[] = [];
  const onStop = stopOnSignals({
    on: (signal, listener) =>
      listeners.set(signal, [...(listeners.get(signal) ?? []), listener]),
    exit: (code) => exits.push(code),
  });
  const send = (signal: string) => {
    for (const listener of listeners.get(signal) ?? []) listener();
  };
  return { listeners, exits, onStop, send };
}

describe('Ctrl-C and SIGTERM', () => {
  it('exits 130 on Ctrl-C when no runner is stopping', () => {
    const { exits, send, listeners } = signals();
    send('SIGINT');
    expect(exits).toEqual([130]);
    expect(listeners.has('SIGTERM')).toBe(false);
  });

  it('stops a runner on the first Ctrl-C and exits 130 on the second', () => {
    const { exits, onStop, send } = signals();
    const stops: string[] = [];
    onStop(() => stops.push('stop'));
    send('SIGINT');
    expect(stops).toEqual(['stop']);
    expect(exits).toEqual([]);
    send('SIGINT');
    expect(stops).toEqual(['stop']);
    expect(exits).toEqual([130]);
  });

  it('stops a runner on SIGTERM', () => {
    const { exits, onStop, send, listeners } = signals();
    const stops: string[] = [];
    onStop(() => stops.push('stop'));
    onStop(() => stops.push('stop'));
    expect(listeners.get('SIGTERM')).toHaveLength(1);
    send('SIGTERM');
    expect(stops).toEqual(['stop']);
    send('SIGINT');
    expect(exits).toEqual([130]);
  });

  it('stops a runner on SIGHUP, when its terminal closes', () => {
    const { exits, onStop, send, listeners } = signals();
    const stops: string[] = [];
    expect(listeners.has('SIGHUP')).toBe(false);
    onStop(() => stops.push('stop'));
    send('SIGHUP');
    expect(stops).toEqual(['stop']);
    send('SIGHUP');
    expect(exits).toEqual([130]);
  });
});
