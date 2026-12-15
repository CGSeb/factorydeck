interface Closing {
  project: string;
  closes: readonly string[];
}

/** Indexes requests by the issues they close, in their order, so each issue's lookup does not scan every request. */
export function closingRequests<T extends Closing>(
  requests: readonly T[],
): (project: string, ref: string) => T[] {
  const byIssue = new Map<string, T[]>();
  for (const request of requests) {
    for (const ref of new Set(request.closes)) {
      const key = `${ref} ${request.project}`;
      const list = byIssue.get(key);
      if (list === undefined) byIssue.set(key, [request]);
      else list.push(request);
    }
  }
  return (project, ref) => byIssue.get(`${ref} ${project}`) ?? [];
}
