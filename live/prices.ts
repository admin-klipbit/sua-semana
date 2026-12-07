/**
 * Live demo: CoinGecko, server side only. The key never reaches the browser.
 *
 * Endpoints:
 *   GET /coins/{id}/market_chart?vs_currency={brl|usd|eur}&days=90
 *     hourly points over 90 days: one series per (coin, currency) covers any week or month the demo
 *     shows, and is kept 10 minutes, so visitors share it.
 *   GET /coins/solana/contract/{mint}
 *     the CoinGecko id, symbol and name of a Solana token known only by its mint (kept 24 hours).
 *
 * Key: the hackathon Analyst key (pro API) if set, else a free Demo key, else keyless (rate-limited).
 */
import { dailyCloses, type MarketChart } from '../src/coingecko.ts';
import type { Day } from '../src/types.ts';

export interface CoinGeckoConfig {
  proKey?: string;
  demoKey?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** First wait after a 429, doubled once. Tests set it to 0. */
  retryDelayMs?: number;
}

export class PriceError extends Error {
  readonly status: number | null;
  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = 'PriceError';
    this.status = status;
  }
}

const SERIES_TTL = 10 * 60_000;
const CONTRACT_TTL = 24 * 60 * 60_000;
const seriesCache = new Map<string, { at: number; chart: MarketChart }>();
const contractCache = new Map<string, { at: number; hit: { id: string; symbol: string; name: string } | null }>();

/** Which CoinGecko plan the server is on, for the counts-only log. Never the key itself. */
export function plan(cfg: CoinGeckoConfig): 'analyst' | 'demo' | 'keyless' {
  return cfg.proKey ? 'analyst' : cfg.demoKey ? 'demo' : 'keyless';
}

/** One GET, retried twice when CoinGecko says "too many requests" (the keyless and Demo plans are rate-limited). */
async function get<T>(cfg: CoinGeckoConfig, path: string): Promise<{ status: number; body: T | null }> {
  let r = await getOnce<T>(cfg, path);
  for (let i = 0; i < 2 && r.status === 429; i++) {
    await new Promise((ok) => setTimeout(ok, (cfg.retryDelayMs ?? 2_000) * 2 ** i));
    r = await getOnce<T>(cfg, path);
  }
  return r;
}

async function getOnce<T>(cfg: CoinGeckoConfig, path: string): Promise<{ status: number; body: T | null }> {
  const base = cfg.proKey ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3';
  const headers: Record<string, string> = { accept: 'application/json' };
  if (cfg.proKey) headers['x-cg-pro-api-key'] = cfg.proKey;
  else if (cfg.demoKey) headers['x-cg-demo-api-key'] = cfg.demoKey;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), cfg.timeoutMs ?? 12_000);
  try {
    const res = await (cfg.fetchImpl ?? fetch)(`${base}${path}`, { headers, signal: ctl.signal });
    if (!res.ok) return { status: res.status, body: null };
    return { status: res.status, body: (await res.json()) as T };
  } catch (e) {
    throw new PriceError(ctl.signal.aborted ? 'timeout' : (e as Error).message);
  } finally {
    clearTimeout(timer);
  }
}

/** The 90-day hourly series of one coin in one currency. Throws PriceError when CoinGecko does not answer. */
export async function series(cfg: CoinGeckoConfig, id: string, vs: 'brl' | 'usd' | 'eur', now = Date.now()): Promise<MarketChart> {
  const key = `${id}:${vs}`;
  const hit = seriesCache.get(key);
  if (hit && now - hit.at < SERIES_TTL) return hit.chart;
  const r = await get<MarketChart>(cfg, `/coins/${encodeURIComponent(id)}/market_chart?vs_currency=${vs}&days=90`);
  if (!r.body || !Array.isArray(r.body.prices) || r.body.prices.length < 24) throw new PriceError(`market_chart ${id}: ${r.status}`, r.status);
  seriesCache.set(key, { at: now, chart: { prices: r.body.prices } });
  return r.body;
}

/** The close of each local day, per CoinGecko id. An id whose series fails is left out (the engine then says prices are unavailable). */
export async function closesFor(cfg: CoinGeckoConfig, ids: string[], vs: 'brl' | 'usd' | 'eur', timeZone: string): Promise<{ closes: Record<string, Record<Day, number>>; failed: string[] }> {
  const closes: Record<string, Record<Day, number>> = {};
  const failed: string[] = [];
  const one = async (id: string) => {
    try {
      closes[id] = dailyCloses(await series(cfg, id, vs), timeZone);
    } catch {
      failed.push(id);
    }
  };
  // Keyless: one at a time, so a burst does not trip the per-minute limit. With a key: all at once.
  if (plan(cfg) === 'keyless') for (const id of ids) await one(id);
  else await Promise.all(ids.map(one));
  return { closes, failed };
}

/** CoinGecko's id for a Solana mint, or null when CoinGecko does not list it. */
export async function contract(cfg: CoinGeckoConfig, mint: string, now = Date.now()): Promise<{ id: string; symbol: string; name: string } | null> {
  const hit = contractCache.get(mint);
  if (hit && now - hit.at < CONTRACT_TTL) return hit.hit;
  const r = await get<{ id?: string; symbol?: string; name?: string }>(cfg, `/coins/solana/contract/${encodeURIComponent(mint)}`);
  if (r.status === 404) {
    contractCache.set(mint, { at: now, hit: null });
    return null;
  }
  if (!r.body?.id) throw new PriceError(`contract: ${r.status}`, r.status);
  const found = { id: r.body.id, symbol: r.body.symbol ?? '', name: r.body.name ?? '' };
  contractCache.set(mint, { at: now, hit: found });
  return found;
}

/** Test hook: forget every cached answer. */
export function clearPriceCache(): void {
  seriesCache.clear();
  contractCache.clear();
}
