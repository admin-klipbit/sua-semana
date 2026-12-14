/**
 * Live demo: the one server route, `POST /api/summary`, shared by the Vercel function
 * (`api/summary.ts`) and the local server (`npm run serve`).
 *
 *   body: { address, period: 'week'|'month', currency: 'BRL'|'USD'|'EUR', locale: 'pt'|'en', tz }
 *
 * POST, so the address never sits in a URL (URLs end up in access logs).
 *
 * Guards: address checked before any read · 10 requests a minute per visitor (per server
 * instance) · the same answer is reused for 5 minutes · 600 transactions at most · 50 s budget.
 * The log line carries counts only: never the address, a balance or an amount.
 */
import type { Currency, Locale } from '../src/types.ts';
import { closesFor, contract, plan, type CoinGeckoConfig } from './prices.ts';
import { rpcClient } from './rpc.ts';
import { failure, isSolanaAddress, liveSummary, type LiveResult } from './summary.ts';

export interface Env {
  SOLANA_RPC_URL?: string;
  COINGECKO_PRO_API_KEY?: string;
  COINGECKO_DEMO_API_KEY?: string;
  [key: string]: string | undefined;
}

/**
 * KlipbitNeo's public fee accounts, so its own costs get their own lines: the Jupiter referral
 * account that receives the 0.9 % conversion fee, and the wallet that receives the fee of a send
 * made without SOL. Any other wallet's conversions show without a conversion-fee line (their
 * fees, if any, sit inside the route's price).
 */
const REFERRAL_OWNER = '2iv3TcxkgSNDsMS9RQGBuCnAtZjbHCeCkxXtbMRD8dd5';
const RELAY_FEE_OWNER = 'CaZg8jNhkZNkdvokdtiZoxfedT1RWC6Ev2Y8Mgyoru5R';

const PUBLIC_RPC = 'https://api.mainnet-beta.solana.com';
const RATE_PER_MIN = 10;
const CACHE_MS = 5 * 60_000;
const BUDGET_MS = 50_000;

const hits = new Map<string, number[]>();
const cache = new Map<string, { at: number; body: LiveResult }>();

function limited(ip: string, now: number): boolean {
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > RATE_PER_MIN;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}

function validZone(tz: string): boolean {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return tz.length <= 64;
  } catch {
    return false;
  }
}

export async function handle(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return json(405, { ok: false, error: 'method' });
  let body: Record<string, unknown> = {};
  try {
    const text = await request.text();
    if (text.length > 2_000) return json(413, { ok: false, error: 'too_large' });
    const parsed: unknown = JSON.parse(text || '{}');
    if (parsed && typeof parsed === 'object') body = parsed as Record<string, unknown>;
  } catch {
    return json(400, { ok: false, error: 'bad_json' });
  }
  const str = (k: string) => (typeof body[k] === 'string' ? (body[k] as string) : '');
  const locale: Locale = str('locale') === 'en' ? 'en' : 'pt';
  const currency = (['BRL', 'USD', 'EUR'].includes(str('currency')) ? str('currency') : 'BRL') as Currency;
  const period = str('period') === 'month' ? 'month' : 'week';
  const timeZone = validZone(str('tz')) ? str('tz') : 'America/Sao_Paulo';
  const address = str('address').trim();

  if (!isSolanaAddress(address)) return json(400, failure('bad_address', locale));

  const now = Date.now();
  const ip = (request.headers.get('x-forwarded-for') ?? '').split(',')[0]!.trim() || request.headers.get('x-real-ip') || 'local';
  if (limited(ip, now)) {
    return json(429, {
      ok: false,
      error: 'rate_limited',
      message: locale === 'en' ? 'Too many requests. Wait a minute and try again.' : 'Pedidos demais. Espere um minuto e tente de novo.',
    });
  }

  const key = [address, period, currency, locale, timeZone, new Date(now).toISOString().slice(0, 13)].join('|');
  const cached = cache.get(key);
  if (cached && now - cached.at < CACHE_MS) return json(200, cached.body);

  const cg: CoinGeckoConfig = {
    ...(env.COINGECKO_PRO_API_KEY ? { proKey: env.COINGECKO_PRO_API_KEY } : {}),
    ...(env.COINGECKO_DEMO_API_KEY ? { demoKey: env.COINGECKO_DEMO_API_KEY } : {}),
  };
  // The public endpoint is rate-limited: one request at a time there, with longer backoff.
  const rpc = rpcClient(env.SOLANA_RPC_URL || PUBLIC_RPC, env.SOLANA_RPC_URL ? { concurrency: 8 } : { concurrency: 1, attempts: 7 });
  const vs = currency.toLowerCase() as 'brl' | 'usd' | 'eur';

  const started = Date.now();
  let result: LiveResult;
  try {
    result = await Promise.race([
      liveSummary(
        { address, period, currency, locale, timeZone, now },
        {
          rpc,
          closes: (ids) => closesFor(cg, ids, vs, timeZone),
          lookup: (mint) => contract(cg, mint),
          referralOwner: REFERRAL_OWNER,
          relayFeeOwner: RELAY_FEE_OWNER,
        },
      ),
      new Promise<LiveResult>((resolve) => setTimeout(() => resolve(failure('rpc_unavailable', locale)), BUDGET_MS)),
    ]);
  } catch {
    result = failure('rpc_unavailable', locale);
  }

  // Counts only. Never the address, a balance or an amount.
  console.log(
    JSON.stringify({
      event: 'summary',
      period,
      currency,
      status: result.ok ? result.summary.status : result.error,
      closes: result.ok && 'closes' in result.summary ? result.summary.closes : null,
      ...(result.ok ? result.counts : {}),
      rpcCalls: rpc.sent(),
      ms: Date.now() - started,
      coingecko: plan(cg),
    }),
  );

  // Never keep a 'prices unavailable' answer: one refused CoinGecko call would otherwise show it to every visitor for 5 minutes.
  const pricesMissing = result.ok && result.summary.status === 'prices_unavailable';
  if (!pricesMissing && (result.ok || result.error === 'history_incomplete' || result.error === 'too_much_activity')) {
    cache.set(key, { at: now, body: result });
    if (cache.size > 500) cache.clear();
  }
  return json(result.ok ? 200 : result.error === 'rpc_unavailable' ? 503 : 422, result);
}
