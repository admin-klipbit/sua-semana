/**
 * Live demo: one transaction's balance changes → the engine's activity rows.
 *
 * The rows only split the transaction's own balance changes, so start + rows = end holds by
 * construction; the engine's check then guards this file against dropping a piece.
 * The demo has no Pix records (they live on the user's phone), so a Pix deposit shows here as a
 * plain transfer in, at the value that arrived.
 */
import type { Activity, Day } from '../src/types.ts';
import type { TxDelta } from './chain.ts';
import { SOL_ID } from './chain.ts';

/** Below this, a balance change is rounding noise. */
const DUST = 1e-9;
/** Without a rent figure, a small SOL outflow next to another outgoing leg is a new account's rent. */
const RENT_MAX_SOL = 0.003;

const round = (n: number) => Math.round(n * 1e9) / 1e9;

/** Value of `qty` of `asset` on `day` in the display currency, or null when it has no price. Used only to order legs. */
export type ValueOf = (asset: string, qty: number, day: Day) => number | null;

export function classifyTx(tx: TxDelta, day: Day, valueOf: ValueOf): Activity[] {
  const id = tx.signature;
  const d: Record<string, number> = { ...tx.deltas };

  // 1 · The network fee is a cost, not part of what moved.
  let networkSol = tx.networkFeeSol > 0 ? tx.networkFeeSol : 0;
  if (networkSol > 0) d[SOL_ID] = (d[SOL_ID] ?? 0) + networkSol;

  // 1b · Rent the wallet paid for accounts this transaction opened (its own new token account, or a
  //      recipient's): a network cost, never part of what moved. Capped by the wallet's own SOL
  //      outflow: when someone else opened the account, the wallet's SOL did not move.
  const rentPaid = Math.min(Math.max(tx.rentSol, 0), Math.max(0, -(d[SOL_ID] ?? 0)));
  if (rentPaid > DUST) {
    networkSol += rentPaid;
    d[SOL_ID] = (d[SOL_ID] ?? 0) + rentPaid;
  }

  // 2 · The fee leg of a send made without SOL: a cost that left the wallet.
  let gasless: { asset: string; qty: number } | undefined;
  for (const [a, credit] of Object.entries(tx.relayFeeCredits)) {
    if (credit > DUST && (d[a] ?? 0) < -DUST) {
      const qty = Math.min(credit, -(d[a] ?? 0));
      d[a] = (d[a] ?? 0) + qty;
      gasless = { asset: a, qty: round(qty) };
      break;
    }
  }

  // 3 · What is left: legs out and in.
  let neg = Object.entries(d).filter(([, q]) => q < -DUST).map(([asset, q]) => ({ asset, qty: round(-q) }));
  const pos = Object.entries(d).filter(([, q]) => q > DUST).map(([asset, q]) => ({ asset, qty: round(q) }));

  const solOut = tx.rentSol > 0 ? undefined : neg.find((l) => l.asset === SOL_ID);
  if (solOut && neg.length > 1 && solOut.qty <= RENT_MAX_SOL) {
    networkSol += solOut.qty;
    neg = neg.filter((l) => l !== solOut);
  }

  const fees = {
    ...(networkSol > DUST ? { network: { asset: SOL_ID, qty: round(networkSol) } } : {}),
    ...(gasless ? { gasless } : {}),
  };
  const hasFees = Object.keys(fees).length > 0;

  const rank = (l: { asset: string; qty: number }) => valueOf(l.asset, l.qty, day) ?? -1;
  const byValue = (a: { asset: string; qty: number }, b: { asset: string; qty: number }) => rank(b) - rank(a) || b.qty - a.qty;
  neg.sort(byValue);
  pos.sort(byValue);

  const out: Activity[] = [];

  // 4 · Both directions: a conversion between the wallet's own assets (largest out → largest in).
  if (neg.length > 0 && pos.length > 0) {
    const from = neg.shift()!;
    const to = pos.shift()!;
    const fee = Object.entries(tx.referralCredits)
      .filter(([, q]) => q > DUST)
      .map(([asset, qty]) => ({ asset, qty: round(qty) }))
      .sort(byValue)[0];
    out.push({ type: 'conversion', id, day, from, to, ...(fee ? { conversionFee: fee } : {}) });
  }

  // 5 · One direction: money that left or arrived.
  for (const leg of neg) out.push({ type: 'out', id: `${id}:${leg.asset}`, day, via: 'send', sent: leg });
  for (const leg of pos) out.push({ type: 'in', id: `${id}:${leg.asset}`, day, via: 'transfer', received: leg });

  // 6 · Nothing moved but a fee was paid (a failed transaction, an account closed): the fee alone.
  if (out.length === 0) {
    if (!hasFees) return [];
    out.push({ type: 'out', id, day, via: 'send', sent: { asset: SOL_ID, qty: 0 } });
  }
  return out.map((a, i) => (i === 0 && hasFees ? { ...a, fees } : a));
}
