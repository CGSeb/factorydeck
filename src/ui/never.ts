/** A promise that never settles: a request that stays in flight. */
export function never<T>(): Promise<T> {
  return new Promise<T>(() => undefined);
}
