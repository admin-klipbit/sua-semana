/**
 * Calendar days as 'YYYY-MM-DD' strings. All arithmetic is on the calendar, in UTC, so it never
 * depends on the machine's time zone. Only `localDay` reads a time zone, and only the one it is given.
 */
import type { Day, Period } from './types.ts';

const DAY_MS = 86_400_000;
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isDay(value: unknown): value is Day {
  if (typeof value !== 'string') return false;
  const m = DAY_RE.exec(value);
  if (!m) return false;
  const [, y, mo, d] = m;
  const t = Date.UTC(Number(y), Number(mo) - 1, Number(d));
  return toDay(t) === value;
}

function toMs(day: Day): number {
  const m = DAY_RE.exec(day);
  if (!m) throw new RangeError(`Not a day: ${day}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function toDay(ms: number): Day {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(day: Day, n: number): Day {
  return toDay(toMs(day) + n * DAY_MS);
}

/** Whole days from `a` to `b` (b − a). */
export function diffDays(a: Day, b: Day): number {
  return Math.round((toMs(b) - toMs(a)) / DAY_MS);
}

/** 0 = Monday … 6 = Sunday. */
export function weekday(day: Day): number {
  return (new Date(toMs(day)).getUTCDay() + 6) % 7;
}

export function dayParts(day: Day): { year: number; month: number; date: number } {
  const ms = toMs(day);
  const d = new Date(ms);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, date: d.getUTCDate() };
}

/** Every day from `start` to `end`, both included. */
export function eachDay(start: Day, end: Day): Day[] {
  const out: Day[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

/** The Monday-to-Sunday week that contains `day`. */
export function weekOf(day: Day): Period {
  const start = addDays(day, -weekday(day));
  return { kind: 'week', start, end: addDays(start, 6) };
}

/** The last full week before `today` (on a Monday: the week that just ended). */
export function lastWeek(today: Day): Period {
  return weekOf(addDays(weekOf(today).start, -1));
}

/** The calendar month that contains `day`. */
export function monthOf(day: Day): Period {
  const { year, month } = dayParts(day);
  const start = toDay(Date.UTC(year, month - 1, 1));
  const end = toDay(Date.UTC(year, month, 0));
  return { kind: 'month', start, end };
}

/** The last full month before `today` (on the 1st: the month that just ended). */
export function lastMonth(today: Day): Period {
  return monthOf(addDays(monthOf(today).start, -1));
}

/**
 * The weeks of a month for the week-by-week view: Monday-to-Sunday weeks cut at the month's edges.
 * A piece shorter than 4 days joins its neighbour, so every bar covers 4 to 10 days.
 */
export function weeksOf(period: Period): { start: Day; end: Day }[] {
  const pieces: { start: Day; end: Day }[] = [];
  let start = period.start;
  while (start <= period.end) {
    const sunday = addDays(start, 6 - weekday(start));
    const end = sunday < period.end ? sunday : period.end;
    pieces.push({ start, end });
    start = addDays(end, 1);
  }
  const len = (p: { start: Day; end: Day }) => diffDays(p.start, p.end) + 1;
  if (pieces.length > 1 && len(pieces[0]!) < 4) {
    const [first, second, ...rest] = pieces;
    pieces.splice(0, pieces.length, { start: first!.start, end: second!.end }, ...rest);
  }
  if (pieces.length > 1 && len(pieces[pieces.length - 1]!) < 4) {
    const last = pieces.pop()!;
    pieces[pieces.length - 1] = { start: pieces[pieces.length - 1]!.start, end: last.end };
  }
  return pieces;
}

/** The phone-local calendar day of a timestamp, for the given IANA time zone (e.g. 'America/Sao_Paulo'). */
export function localDay(epochMs: number, timeZone: string): Day {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(epochMs));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}
