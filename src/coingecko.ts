/**
 * Turning CoinGecko price history into the engine's input. Pure: this file shapes data that the
 * caller already fetched; it never fetches anything itself.
 *
 * Endpoint used by the demo and the app (see README):
 *   GET /api/v3/coins/{id}/market_chart/range?vs_currency=brl&from={unix}&to={unix}
 * which answers { prices: [[timestampMs, price], ...], market_caps: ..., total_volumes: ... }.
 * For ranges under 90 days CoinGecko returns hourly points, so the close of each phone-local
 * day is the last point before local midnight.
 */
import { localDay } from './days.ts';
import type { Day } from './types.ts';

export type PricePoint = readonly [timestampMs: number, price: number];

/** The part of a CoinGecko market chart response the engine needs. */
export interface MarketChart {
  prices: readonly PricePoint[];
}

/**
 * The close of each phone-local day: the last price point of that day. A point exactly at local
 * midnight closes the day before (that is how daily-granularity points are stamped).
 * Points with a missing or non-positive price are skipped, never patched.
 */
export function dailyCloses(chart: MarketChart, timeZone: string): Record<Day, number> {
  const latest = new Map<Day, PricePoint>();
  for (const point of chart.prices) {
    const [t, p] = point;
    if (!Number.isFinite(t) || !Number.isFinite(p) || p <= 0) continue;
    const day = localDay(t - 1, timeZone);
    const seen = latest.get(day);
    if (!seen || t > seen[0]) latest.set(day, point);
  }
  const out: Record<Day, number> = {};
  for (const day of [...latest.keys()].sort()) out[day] = latest.get(day)![1];
  return out;
}

/** Unix seconds for a CoinGecko range that covers the day before `start` through `end` (UTC-safe margins). */
export function rangeFor(start: Day, end: Day): { from: number; to: number } {
  const dayMs = 86_400_000;
  const from = Date.parse(`${start}T00:00:00Z`) - 2 * dayMs;
  const to = Date.parse(`${end}T00:00:00Z`) + 2 * dayMs;
  return { from: Math.floor(from / 1000), to: Math.floor(to / 1000) };
}
