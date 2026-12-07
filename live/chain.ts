/**
 * Live demo: one wallet's Solana side, read from the chain.
 *
 * Holdings now (SOL + every token account, both token programs) and every transaction since
 * `sinceMs` that touched the wallet or one of its token accounts, as balance changes: the
 * transaction's own before/after balances, the network fee the wallet paid, the rent of token
 * accounts it opened, and the credits that landed in the conversion-fee account and the
 * gasless-send fee wallet in the same transaction.
 *
 * Fail closed: a page or a transaction that does not come back makes the whole read throw, so the
 * summary never runs on a partial history (a missing transaction would make a wrong number).
 */
import type { RpcClient } from './rpc.ts';

export const SOL_ID = 'SOL';
export const WSOL_MINT = 'So11111111111111111111111111111111111111112';
const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const TOKEN_2022_PROGRAM = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const LAMPORTS = 1_000_000_000;
const SIG_PAGE = 1000;

/** What one transaction did to the wallet. Quantities in whole units (SOL, USDC...), never raw. */
export interface TxDelta {
  signature: string;
  /** Block time, ms. */
  at: number;
  /** The wallet's balance change per asset ('SOL', or the token's mint). SOL includes the network fee the wallet paid. */
  deltas: Record<string, number>;
  /** Network fee the wallet paid, in SOL (0 when someone else paid it, e.g. a gasless relay). */
  networkFeeSol: number;
  /** SOL locked into token accounts this transaction opened (rent deposits). Who paid is settled in classify. */
  rentSol: number;
  /** Credits to the conversion-fee (referral) account in this transaction, per asset. */
  referralCredits: Record<string, number>;
  /** Credits to the gasless-send fee wallet in this transaction, per asset. */
  relayFeeCredits: Record<string, number>;
}

export interface ChainRead {
  /** Holdings now, per asset id. */
  holdingsNow: Record<string, number>;
  /** Every transaction since `sinceMs`, oldest first. */
  txs: TxDelta[];
}

export interface ReadOptions {
  /** Above this many transactions the read stops: too much activity for the demo. */
  maxTxs: number;
  /** Owner of the conversion-fee token accounts (KlipbitNeo's Jupiter referral account). */
  referralOwner?: string;
  /** Wallet that receives the fee of a send made without SOL (KlipbitNeo's relay). */
  relayFeeOwner?: string;
}

export class TooMuchActivity extends Error {
  constructor() {
    super('too much activity');
    this.name = 'TooMuchActivity';
  }
}

export class HistoryIncomplete extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HistoryIncomplete';
  }
}

// --- raw RPC shapes (only the fields read here) ---------------------------------------------------

interface UiTokenAmount {
  amount: string;
  decimals: number;
}
interface TokenBalance {
  accountIndex: number;
  mint: string;
  owner?: string;
  uiTokenAmount: UiTokenAmount;
}
export interface RawTx {
  blockTime: number | null;
  meta: {
    err: unknown;
    fee: number;
    preBalances: number[];
    postBalances: number[];
    preTokenBalances?: TokenBalance[] | null;
    postTokenBalances?: TokenBalance[] | null;
  } | null;
  transaction: { message: { accountKeys: ({ pubkey: string } | string)[] } };
}
interface SignatureInfo {
  signature: string;
  slot: number;
  blockTime: number | null;
}
interface TokenAccount {
  pubkey: string;
  account: { data: { parsed?: { info?: { mint?: string; tokenAmount?: UiTokenAmount } } } };
}
interface WithContext<T> {
  context: { slot: number };
  value: T;
}

// --- parsing --------------------------------------------------------------------------------------

/** mint → asset id: 'SOL' for wrapped SOL, the mint otherwise. */
export const assetOfMint = (mint: string) => (mint === WSOL_MINT ? SOL_ID : mint);

/** Raw integer string → units, without float drift on large raws. */
export function rawToUnits(amount: string, decimals: number): number {
  const neg = amount.startsWith('-');
  const digits = (neg ? amount.slice(1) : amount).padStart(decimals + 1, '0');
  const whole = digits.slice(0, digits.length - decimals);
  const frac = digits.slice(digits.length - decimals);
  const units = Number(frac ? `${whole}.${frac}` : whole);
  return neg ? -units : units;
}

/** Σ post − Σ pre of the token balances owned by `owner`, per asset. */
function tokenDeltas(pre: TokenBalance[], post: TokenBalance[], owner: string): Record<string, number> {
  const out: Record<string, number> = {};
  const add = (list: TokenBalance[], sign: 1 | -1) => {
    for (const b of list) {
      if (b.owner !== owner || !b.mint) continue;
      const a = assetOfMint(b.mint);
      out[a] = (out[a] ?? 0) + sign * rawToUnits(b.uiTokenAmount.amount, b.uiTokenAmount.decimals);
    }
  };
  add(post, 1);
  add(pre, -1);
  for (const [a, q] of Object.entries(out)) if (q === 0) delete out[a];
  return out;
}

const keyOf = (k: { pubkey: string } | string) => (typeof k === 'string' ? k : k.pubkey);

/** One transaction → what it did to `owner`. Null when the node returned it without its metadata. */
export function parseTx(signature: string, tx: RawTx, owner: string, opts: Pick<ReadOptions, 'referralOwner' | 'relayFeeOwner'>): TxDelta | null {
  const meta = tx.meta;
  if (!meta || tx.blockTime == null) return null;
  const keys = tx.transaction.message.accountKeys.map(keyOf);
  const pre = meta.preTokenBalances ?? [];
  const post = meta.postTokenBalances ?? [];
  const deltas = tokenDeltas(pre, post, owner);
  const i = keys.indexOf(owner);
  if (i >= 0) {
    const lamports = (meta.postBalances[i] ?? 0) - (meta.preBalances[i] ?? 0);
    if (lamports !== 0) deltas[SOL_ID] = (deltas[SOL_ID] ?? 0) + lamports / LAMPORTS;
  }
  const networkFeeSol = keys[0] === owner ? meta.fee / LAMPORTS : 0;

  // Rent: SOL locked into token accounts this transaction OPENED (in the post balances, not in the
  // pre ones). Wrapped-SOL accounts are left out: their lamports also carry the wrapped SOL itself.
  const existed = new Set(pre.map((b) => b.accountIndex));
  let rentLamports = 0;
  for (const b of post) {
    if (existed.has(b.accountIndex) || b.mint === WSOL_MINT) continue;
    existed.add(b.accountIndex);
    rentLamports += Math.max(0, (meta.postBalances[b.accountIndex] ?? 0) - (meta.preBalances[b.accountIndex] ?? 0));
  }

  const credits = (who: string | undefined) => {
    if (!who) return {};
    return Object.fromEntries(Object.entries(tokenDeltas(pre, post, who)).filter(([, q]) => q > 0));
  };
  return {
    signature,
    at: tx.blockTime * 1000,
    deltas,
    networkFeeSol,
    rentSol: rentLamports / LAMPORTS,
    referralCredits: credits(opts.referralOwner),
    relayFeeCredits: credits(opts.relayFeeOwner),
  };
}

// --- the read -------------------------------------------------------------------------------------

export async function readChain(rpc: RpcClient, owner: string, sinceMs: number, opts: ReadOptions): Promise<ChainRead> {
  const commitment = { commitment: 'confirmed' } as const;

  // 1 · Holdings now, and the slot they were read at.
  const [lamports, classic, t22] = await Promise.all([
    rpc.call<WithContext<number>>('getBalance', [owner, commitment]),
    rpc.call<WithContext<TokenAccount[]>>('getTokenAccountsByOwner', [owner, { programId: TOKEN_PROGRAM }, { ...commitment, encoding: 'jsonParsed' }]),
    rpc.call<WithContext<TokenAccount[]>>('getTokenAccountsByOwner', [owner, { programId: TOKEN_2022_PROGRAM }, { ...commitment, encoding: 'jsonParsed' }]),
  ]);
  const slot = Math.min(lamports.context.slot, classic.context.slot, t22.context.slot);
  const holdingsNow: Record<string, number> = {};
  if (lamports.value > 0) holdingsNow[SOL_ID] = lamports.value / LAMPORTS;
  const accounts: string[] = [owner];
  for (const { pubkey, account } of [...classic.value, ...t22.value]) {
    const info = account.data.parsed?.info;
    if (!info?.mint || !info.tokenAmount?.amount || info.tokenAmount.decimals == null) continue;
    accounts.push(pubkey);
    const units = rawToUnits(info.tokenAmount.amount, info.tokenAmount.decimals);
    if (units === 0) continue;
    const a = assetOfMint(info.mint);
    holdingsNow[a] = (holdingsNow[a] ?? 0) + units;
  }

  // 2 · Every signature since `sinceMs`, on the wallet and on each token account (an incoming token
  //     transfer to an existing account does not name the wallet itself).
  const sigs = new Map<string, number>();
  await Promise.all(
    accounts.map(async (acct) => {
      let before: string | undefined;
      for (;;) {
        const page = await rpc.call<SignatureInfo[]>('getSignaturesForAddress', [acct, { ...commitment, limit: SIG_PAGE, ...(before ? { before } : {}) }]);
        let older = false;
        for (const s of page) {
          if (s.blockTime == null) throw new HistoryIncomplete('a transaction without a block time');
          if (s.blockTime * 1000 < sinceMs) {
            older = true;
            break;
          }
          if (s.slot <= slot) sigs.set(s.signature, s.blockTime);
        }
        if (sigs.size > opts.maxTxs) throw new TooMuchActivity();
        if (older || page.length < SIG_PAGE) break;
        before = page[page.length - 1]!.signature;
      }
    }),
  );

  // 3 · Each transaction, parsed; failed ones too (their fee was paid).
  const txs = await Promise.all(
    [...sigs.keys()].map(async (signature) => {
      const raw = await rpc.call<RawTx | null>('getTransaction', [signature, { ...commitment, encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }]);
      const parsed = raw ? parseTx(signature, raw, owner, opts) : null;
      if (!parsed) throw new HistoryIncomplete('a transaction came back empty');
      return parsed;
    }),
  );
  txs.sort((a, b) => a.at - b.at || a.signature.localeCompare(b.signature));
  return { holdingsNow, txs };
}

/**
 * Holdings before the first transaction `include` accepts: holdings now minus every change of the
 * transactions from that point on. Throws HistoryIncomplete when a quantity comes out negative (a
 * transaction the read could not see, such as one on a token account that has since been closed).
 */
export function holdingsBefore(read: ChainRead, include: (tx: TxDelta) => boolean): Record<string, number> {
  const out: Record<string, number> = { ...read.holdingsNow };
  for (const tx of read.txs) {
    if (!include(tx)) continue;
    for (const [a, q] of Object.entries(tx.deltas)) out[a] = (out[a] ?? 0) - q;
  }
  for (const [a, q] of Object.entries(out)) {
    if (Math.abs(q) < 1e-9) delete out[a];
    else if (q < 0) throw new HistoryIncomplete(`negative start balance for one asset`);
    else out[a] = Math.round(q * 1e9) / 1e9;
  }
  return out;
}
