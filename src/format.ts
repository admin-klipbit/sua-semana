/**
 * Formatting for PT and EN. Written by hand (not Intl.NumberFormat) so the text is the same on
 * every phone and every Node version, with plain spaces: the tests compare it word for word.
 */
import { dayParts } from './days.ts';
import type { Currency, Day, Locale } from './types.ts';

/** U+2212, the minus sign used on every negative number. */
export const MINUS = '−';

const SYMBOLS: Record<Locale, Record<Currency, string>> = {
  pt: { BRL: 'R$', USD: 'US$', EUR: '€' },
  en: { BRL: 'R$', USD: '$', EUR: '€' },
};

const SEPARATORS: Record<Locale, { thousands: string; decimal: string }> = {
  pt: { thousands: '.', decimal: ',' },
  en: { thousands: ',', decimal: '.' },
};

const MONTHS_SHORT: Record<Locale, string[]> = {
  pt: ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};

const MONTHS: Record<Locale, string[]> = {
  pt: [
    'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
    'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
  ],
  en: [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ],
};

/** Round to whole units of `1 / scale`, half away from zero, without float surprises (2.675 → 2.68). */
export function roundTo(value: number, scale: number): number {
  const n = Math.round(Math.abs(value) * scale + 1e-7);
  return n === 0 ? 0 : value < 0 ? -n : n;
}

/** Money to whole cents for display. */
export function toCents(value: number): number {
  return roundTo(value, 100);
}

function groupThousands(int: number, sep: string): string {
  return String(int).replace(/\B(?=(\d{3})+(?!\d))/g, sep);
}

/** A non-negative number of hundredths as '1.418,00' / '1,418.00' (or '1.418' when `compact` and whole). */
function hundredths(n: number, locale: Locale, compact = false): string {
  const { thousands, decimal } = SEPARATORS[locale];
  const int = Math.floor(n / 100);
  const frac = n % 100;
  const head = groupThousands(int, thousands);
  if (compact && frac === 0) return head;
  return `${head}${decimal}${String(frac).padStart(2, '0')}`;
}

export interface MoneyOptions {
  /** Show '+' on positive amounts. Negative amounts always carry the minus sign. */
  sign?: boolean;
  /** Drop ',00' on whole amounts ('R$ 500'), for sentences. */
  compact?: boolean;
}

export function formatMoney(cents: number, locale: Locale, currency: Currency, opts: MoneyOptions = {}): string {
  const symbol = SYMBOLS[locale][currency];
  const body = hundredths(Math.abs(cents), locale, opts.compact ?? false);
  const sign = cents < 0 ? MINUS : opts.sign && cents > 0 ? '+' : '';
  // 'R$ 23,40' in Portuguese, 'R$23.40' in English.
  const sep = locale === 'pt' ? ' ' : '';
  return `${sign}${symbol}${sep}${body}`;
}

/**
 * A ratio as a percentage: 0.05 → '5,0 %' (pt) / '5.0%' (en). A value that rounds to zero
 * never carries a sign.
 */
export function formatPct(ratio: number, locale: Locale, decimals: 1 | 2, opts: { sign?: boolean } = {}): string {
  const scale = decimals === 1 ? 1000 : 10000;
  const n = roundTo(ratio, scale);
  const abs = Math.abs(n);
  const div = decimals === 1 ? 10 : 100;
  const { decimal } = SEPARATORS[locale];
  const body = `${Math.floor(abs / div)}${decimal}${String(abs % div).padStart(decimals, '0')}`;
  const sign = n < 0 ? MINUS : opts.sign && n > 0 ? '+' : '';
  return locale === 'pt' ? `${sign}${body} %` : `${sign}${body}%`;
}

/** A token quantity with two decimals: '0,30 USDC'. */
export function formatQty(qty: number, symbol: string, locale: Locale): string {
  return `${hundredths(Math.abs(roundTo(qty, 100)), locale)} ${symbol}`;
}

/** '26 nov', '1º dez' / 'Nov 26'. */
export function formatDay(day: Day, locale: Locale): string {
  const { month, date } = dayParts(day);
  const mon = MONTHS_SHORT[locale][month - 1]!;
  if (locale === 'pt') return `${date === 1 ? '1º' : date} ${mon}`;
  return `${mon} ${date}`;
}

/** '23 – 29 nov', '30 nov – 6 dez' / 'Nov 23 – 29', 'Nov 30 – Dec 6'. */
export function formatRange(start: Day, end: Day, locale: Locale): string {
  const a = dayParts(start);
  const b = dayParts(end);
  const monA = MONTHS_SHORT[locale][a.month - 1]!;
  const monB = MONTHS_SHORT[locale][b.month - 1]!;
  const sameMonth = a.year === b.year && a.month === b.month;
  if (locale === 'pt') {
    return sameMonth ? `${a.date} – ${b.date} ${monB}` : `${a.date} ${monA} – ${b.date} ${monB}`;
  }
  return sameMonth ? `${monA} ${a.date} – ${b.date}` : `${monA} ${a.date} – ${monB} ${b.date}`;
}

/** Day numbers only, for the week-by-week bars: '1 – 8'. */
export function formatDayNumbers(start: Day, end: Day): string {
  return `${dayParts(start).date} – ${dayParts(end).date}`;
}

/** 'novembro' / 'November'. */
export function formatMonth(day: Day, locale: Locale): string {
  return MONTHS[locale][dayParts(day).month - 1]!;
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
