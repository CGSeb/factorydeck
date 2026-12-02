export const OUTAGE_WAITS_SECONDS = [5, 10, 20, 40, 60];

export function outageWaitSeconds(outages: number): number {
  const last = OUTAGE_WAITS_SECONDS.length - 1;
  return OUTAGE_WAITS_SECONDS[Math.min(outages, last)] ?? 60;
}
