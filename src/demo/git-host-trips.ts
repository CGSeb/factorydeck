type Row = Record<string, unknown>;

const HOUR = 3_600_000;

type Step = [label: string, added: boolean, hoursAgo: number];

const TRIPS: Record<string, Step[]> = {
  '11': [
    ['agent:ready', true, 238],
    ['agent:ready', false, 232],
    ['agent:working', true, 232],
    ['agent:working', false, 224],
    ['agent:review', true, 224],
  ],
  '12': [
    ['agent:ready', true, 180],
    ['agent:ready', false, 170],
    ['agent:working', true, 170],
    ['agent:working', false, 152],
    ['agent:review', true, 152],
    ['agent:review', false, 120],
    ['agent:working', true, 120],
    ['agent:working', false, 40],
    ['agent:review', true, 40],
  ],
};

function eventOf(now: Date, [name, added, hoursAgo]: Step): Row {
  return {
    __typename: added ? 'LabeledEvent' : 'UnlabeledEvent',
    createdAt: new Date(now.getTime() - hoursAgo * HOUR).toISOString(),
    label: { name },
  };
}

export function withStageTrips(
  now: Date,
  labelEvents: Record<string, Row[]>,
): Record<string, Row[]> {
  const trips = Object.entries(TRIPS).map(
    ([number, steps]): [string, Row[]] => [
      number,
      [
        ...(labelEvents[number] ?? []),
        ...steps.map((step) => eventOf(now, step)),
      ],
    ],
  );
  return { ...labelEvents, ...Object.fromEntries(trips) };
}
