/** Every member of `T` may be missing, as when a page is given only some of its sources. */
export type Maybe<T> = { [K in keyof T]?: T[K] | undefined };

type RequiredKey<T> = {
  [K in keyof T]-?: undefined extends T[K] ? never : K;
}[keyof T];

/**
 * Whether every required member of `T` is present in `maybe`; `required`
 * names each of them, so a member added to `T` cannot be forgotten.
 */
export function allDefined<T extends object>(
  maybe: Maybe<T>,
  required: { readonly [K in RequiredKey<T>]: true },
): maybe is Maybe<T> & T {
  const present = new Set(
    Object.entries(maybe)
      .filter(([, value]) => value !== undefined)
      .map(([key]) => key),
  );
  return Object.keys(required).every((key) => present.has(key));
}
