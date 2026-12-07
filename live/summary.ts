/**
 * Live demo: any Solana address → that wallet's last full week or month, through the same engine
 * the app uses.
 *
 * period (visitor's time zone) → chain read → holdings at the start and the end → activity rows
 * → CoinGecko closes → buildSummary. The answer is the engine's output only: no key, no RPC URL,
 * no raw transaction.
 */
import { buildSummary, SummaryInputError } from '../src/engine.ts';
import { addDays, lastMonth, lastWeek, localDay } from '../src/days.ts';
import type { Activity, AssetInfo, Currency, Day, Locale, Summary } from '../src/types.ts';
import { resolveAssets, type ContractLookup } from './assets.ts';
import { HistoryIncomplete, holdingsBefore, readChain, SOL_ID, TooMuchActivity, type ChainRead } from './chain.ts';
import { classifyTx } from './classify.ts';
import type { RpcClient } from './rpc.ts';

export type LiveErrorCode = 'bad_address' | 'too_much_activity' | 'history_incomplete' | 'rpc_unavailable';

export interface LiveRequest {
  address: string;
  period: 'week' | 'month';
  currency: Currency;
  locale: Locale;
  /** IANA time zone of the visitor, e.g. 'America/Sao_Paulo'. */
  timeZone: string;
  /** Epoch ms, for tests. */
  now?: number;
}

export interface LiveDeps {
  rpc: RpcClient;
  /** Closes per CoinGecko id in the display currency and time zone; ids whose series failed go in `failed`. */
  closes: (ids: string[]) => Promise<{ closes: Record<string, Record<Day, number>>; failed: string[] }>;
  lookup: ContractLookup;
  /** Max transactions read before giving up. */
  maxTxs?: number;
  /** Max CoinGecko contract lookups per summary. */
  maxLookups?: number;
  referralOwner?: string;
  relayFeeOwner?: string;
}

export type LiveResult =
  | { ok: true; summary: Summary; counts: { txs: number; inPeriod: number; assets: number; unpriced: number; pricesFailed: number } }
  | { ok: false; error: LiveErrorCode; message: string };

const MESSAGES: Record<LiveErrorCode, Record<Locale, string>> = {
  bad_address: {
    pt: 'Esse não parece um endereço Solana. Confira e cole de novo.',
    en: 'That does not look like a Solana address. Check it and paste it again.',
  },
  too_much_activity: {
    pt: 'Essa carteira tem movimento demais para a demonstração. Tente uma carteira pessoal.',
    en: 'This wallet has too much activity for the demo. Try a personal wallet.',
  },
  history_incomplete: {
    pt: 'Não deu para ler todo o histórico dessa carteira, e um resumo incompleto seria errado. Nenhum número é mostrado.',
    en: 'We could not read this wallet’s whole history, and a partial summary would be wrong. No numbers are shown.',
  },
  rpc_unavailable: {
    pt: 'A rede Solana não respondeu agora. Tente de novo em um minuto.',
    en: 'The Solana network did not answer just now. Try again in a minute.',
  },
};

export const failure = (error: LiveErrorCode, locale: Locale): LiveResult => ({ ok: false, error, message: MESSAGES[error][locale] });

// --- address check (base58, 32 bytes) -------------------------------------------------------------

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function isSolanaAddress(value: string): boolean {
  if (typeof value !== 'string' || value.length < 32 || value.length > 44) return false;
  let n = 0n;
  for (const c of value) {
    const i = B58.indexOf(c);
    if (i < 0) return false;
    n = n * 58n + BigInt(i);
  }
  let bytes = 0;
  while (n > 0n) {
    n >>= 8n;
    bytes++;
  }
  for (const c of value) {
    if (c !== '1') break;
    bytes++;
  }
  return bytes === 32;
}

// --- the summary ----------------------------------------------------------------------------------

export async function liveSummary(req: LiveRequest, deps: LiveDeps): Promise<LiveResult> {
  const address = req.address.trim();
  if (!isSolanaAddress(address)) return failure('bad_address', req.locale);

  const now = req.now ?? Date.now();
  const today = localDay(now, req.timeZone);
  const period = req.period === 'month' ? lastMonth(today) : lastWeek(today);
  // Two days of margin covers any time zone; transactions before the period start are not used.
  const sinceMs = Date.parse(`${addDays(period.start, -2)}T00:00:00Z`);

  let read: ChainRead;
  try {
    read = await readChain(deps.rpc, address, sinceMs, {
      maxTxs: deps.maxTxs ?? 600,
      ...(deps.referralOwner ? { referralOwner: deps.referralOwner } : {}),
      ...(deps.relayFeeOwner ? { relayFeeOwner: deps.relayFeeOwner } : {}),
    });
  } catch (e) {
    if (e instanceof TooMuchActivity) return failure('too_much_activity', req.locale);
    if (e instanceof HistoryIncomplete) return failure('history_incomplete', req.locale);
    return failure('rpc_unavailable', req.locale);
  }

  const dayOf = (at: number) => localDay(at, req.timeZone);
  let start: Record<string, number>;
  let end: Record<string, number>;
  try {
    start = holdingsBefore(read, (tx) => dayOf(tx.at) >= period.start);
    end = holdingsBefore(read, (tx) => dayOf(tx.at) > period.end);
  } catch {
    return failure('history_incomplete', req.locale);
  }
  const inPeriod = read.txs.filter((tx) => {
    const d = dayOf(tx.at);
    return d >= period.start && d <= period.end;
  });

  // Every asset the period touches: held at the start or the end, moved, or charged as a fee.
  const touched = new Set<string>([...Object.keys(start), ...Object.keys(end)]);
  for (const tx of inPeriod) {
    for (const a of Object.keys(tx.deltas)) touched.add(a);
    for (const a of Object.keys(tx.referralCredits)) touched.add(a);
    for (const a of Object.keys(tx.relayFeeCredits)) touched.add(a);
    if (tx.networkFeeSol > 0 || tx.rentSol > 0) touched.add(SOL_ID);
  }
  // Lookups go first to what moved in the period, then to what was held.
  const moved = new Set(inPeriod.flatMap((tx) => Object.keys(tx.deltas)));
  const ids = [...touched].sort((a, b) => Number(moved.has(b)) - Number(moved.has(a)));
  const assets = await resolveAssets(ids, deps.lookup, deps.maxLookups ?? 6);

  const cgIds = [...new Set(Object.values(assets).map((a) => a.coingeckoId).filter((x): x is string => !!x))];
  const { closes, failed } = await deps.closes(cgIds);
  const prices: Record<string, Record<Day, number>> = {};
  for (const [a, info] of Object.entries(assets)) if (info.coingeckoId) prices[a] = closes[info.coingeckoId] ?? {};

  const valueOf = (asset: string, qty: number, day: Day) => {
    const p = prices[asset]?.[day];
    return p ? p * qty : null;
  };
  let activity: Activity[] = inPeriod.flatMap((tx) => classifyTx(tx, dayOf(tx.at), valueOf));

  // Unpriced tokens that only arrived, with no fee (airdrop spam), and unpriced tokens the period
  // never moved are left out: they are outside the sum either way, and would only clutter the sheet.
  const unpriced = Object.keys(assets).filter((a) => !assets[a]!.coingeckoId);
  const feeAssets = new Set(activity.flatMap(feeAssetsOf));
  const drop = new Set<string>();
  for (const a of unpriced) {
    if (feeAssets.has(a)) continue; // a fee was paid in it: it stays
    const rows = activity.filter((r) => rowAssets(r).includes(a));
    if (rows.length === 0 || rows.every((r) => r.type === 'in' && !r.fees)) drop.add(a);
  }
  activity = activity.filter((r) => !rowAssets(r).some((a) => drop.has(a)));
  const keep = (h: Record<string, number>) => Object.fromEntries(Object.entries(h).filter(([a]) => !drop.has(a)));
  const usedAssets: Record<string, AssetInfo> = Object.fromEntries(Object.entries(assets).filter(([a]) => !drop.has(a)));

  try {
    const summary = buildSummary({
      period,
      currency: req.currency,
      locale: req.locale,
      assets: usedAssets,
      holdings: { start: keep(start), end: keep(end) },
      activity,
      prices: Object.fromEntries(Object.entries(prices).filter(([a]) => !drop.has(a))),
      surface: 'web',
    });
    return {
      ok: true,
      summary,
      counts: {
        txs: read.txs.length,
        inPeriod: inPeriod.length,
        assets: Object.keys(usedAssets).length,
        unpriced: Object.values(usedAssets).filter((a) => !a.coingeckoId).length,
        pricesFailed: failed.length,
      },
    };
  } catch (e) {
    if (e instanceof SummaryInputError) return failure('history_incomplete', req.locale);
    throw e;
  }
}

function feeAssetsOf(r: Activity): string[] {
  const out: string[] = [];
  if (r.fees?.network) out.push(r.fees.network.asset);
  if (r.fees?.gasless) out.push(r.fees.gasless.asset);
  if (r.type === 'conversion' && r.conversionFee) out.push(r.conversionFee.asset);
  return out;
}

function rowAssets(r: Activity): string[] {
  const own = r.type === 'in' ? [r.received.asset] : r.type === 'out' ? [r.sent.asset] : [r.from.asset, r.to.asset];
  // A fee-only row carries SOL with quantity 0: it is about the fee, not the asset.
  if (r.type === 'out' && r.sent.qty === 0) return [];
  return own;
}
