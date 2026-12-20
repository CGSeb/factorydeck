const MONTHS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
];
const MESSAGE_TIME =
  /try again at (?:([A-Za-z]{3})[A-Za-z]* (\d{1,2})(?:st|nd|rd|th)?,? (\d{4}),? )?(\d{1,2}):(\d{2}) ?([AP]M)/i;
const MINUTE_MS = 60_000;

interface Day {
  year: number;
  month: number;
  day: number;
}

function dayOf(found: RegExpExecArray, exitedAt: number): Day | undefined {
  const [, monthName, dayText, yearText] = found;
  if (monthName === undefined) {
    const today = new Date(exitedAt);
    return {
      year: today.getFullYear(),
      month: today.getMonth(),
      day: today.getDate(),
    };
  }
  const month = MONTHS.indexOf(monthName.toLowerCase());
  if (month === -1) return undefined;
  return { year: Number(yearText), month, day: Number(dayText) };
}

export function messageReset(
  message: string,
  exitedAt: number,
): number | undefined {
  const found = MESSAGE_TIME.exec(message);
  if (found === null) return undefined;
  const [, , , , hourText, minuteText, meridiem] = found;
  const hour12 = Number(hourText);
  const minute = Number(minuteText);
  const day = dayOf(found, exitedAt);
  if (day === undefined || hour12 < 1 || hour12 > 12 || minute > 59) {
    return undefined;
  }
  const hour = (hour12 % 12) + (meridiem?.toUpperCase() === 'PM' ? 12 : 0);
  const date = new Date(day.year, day.month, day.day, hour, minute);
  if (date.getMonth() !== day.month || date.getDate() !== day.day) {
    return undefined;
  }
  const resetsAt = date.getTime() + MINUTE_MS;
  return Number.isNaN(resetsAt) || resetsAt <= exitedAt ? undefined : resetsAt;
}
