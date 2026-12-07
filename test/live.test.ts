/**
 * Live demo tests: chain parsing, classification and the full route, with a fake RPC and fake
 * prices (no network). Every address here is made up for the test.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdingsBefore, parseTx, rawToUnits, readChain, HistoryIncomplete, TooMuchActivity, WSOL_MINT, type RawTx, type TxDelta } from '../live/chain.ts';
import { classifyTx } from '../live/classify.ts';
import { isSolanaAddress, liveSummary, type LiveDeps } from '../live/summary.ts';
import { handle } from '../live/handler.ts';
import type { RpcClient } from '../live/rpc.ts';
import { addDays, eachDay } from '../src/days.ts';

// --- made-up addresses ----------------------------------------------------------------------------
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function addr(seed: number): string {
  let n = 0n;
  for (let i = 0; i < 32; i++) n = (n << 8n) | BigInt((seed * 37 + i * 11 + 1) % 256);
  let s = '';
  while (n > 0n) {
    s = B58[Number(n % 58n)]! + s;
    n /= 58n;
  }
  return s;
}
const OWNER = addr(1);
const OTHER = addr(2);
const POOL = addr(3);
const REFERRAL = addr(4);
const RELAY = addr(5);
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const ATA_USDC = addr(10);
const ATA_BONK = addr(11);

const tb = (accountIndex: number, mint: string, owner: string, amount: string, decimals = 6) => ({ accountIndex, mint, owner, uiTokenAmount: { amount, decimals } });
const at = (day: string, hour = 15) => Date.parse(`${day}T${String(hour).padStart(2, '0')}:00:00Z`) / 1000;

// --- units ----------------------------------------------------------------------------------------
test('rawToUnits keeps every digit', () => {
  assert.equal(rawToUnits('1234567', 6), 1.234567);
  assert.equal(rawToUnits('5', 6), 0.000005);
  assert.equal(rawToUnits('-2500000', 6), -2.5);
  assert.equal(rawToUnits('7', 0), 7);
});

test('isSolanaAddress: 32-byte base58 only', () => {
  assert.equal(isSolanaAddress(OWNER), true);
  assert.equal(isSolanaAddress(USDC), true);
  assert.equal(isSolanaAddress('not an address'), false);
  assert.equal(isSolanaAddress('0OIl' + OWNER.slice(4)), false);
  assert.equal(isSolanaAddress(OWNER.slice(0, 30)), false);
});

// --- parse + classify -----------------------------------------------------------------------------
const noPrice = () => null;

test('an incoming token transfer that does not name the wallet is still the wallet’s', () => {
  const tx: RawTx = {
    blockTime: at('2026-11-24'),
    meta: { err: null, fee: 5000, preBalances: [1e9, 2e6], postBalances: [1e9 - 5000, 2e6], preTokenBalances: [tb(1, USDC, OWNER, '1000000')], postTokenBalances: [tb(1, USDC, OWNER, '11000000')] },
    transaction: { message: { accountKeys: [{ pubkey: OTHER }, { pubkey: ATA_USDC }] } },
  };
  const d = parseTx('sig-in', tx, OWNER, {})!;
  assert.deepEqual(d.deltas, { [USDC]: 10 });
  assert.equal(d.networkFeeSol, 0); // the sender paid
  const rows = classifyTx(d, '2026-11-24', noPrice);
  assert.deepEqual(rows, [{ type: 'in', id: `sig-in:${USDC}`, day: '2026-11-24', via: 'transfer', received: { asset: USDC, qty: 10 } }]);
});

test('a conversion: the 0,9 % credit is its cost, the new account’s rent is network cost', () => {
  // USDC 10 → BONK, wallet pays the fee (5000) and opens its BONK account (2039280 lamports).
  const tx: RawTx = {
    blockTime: at('2026-11-25'),
    meta: {
      err: null, fee: 5000,
      preBalances: [1_000_000_000, 0, 0, 0, 0],
      postBalances: [1_000_000_000 - 5000 - 2_039_280, 0, 2_039_280, 0, 0],
      preTokenBalances: [tb(1, USDC, OWNER, '10000000'), tb(3, USDC, POOL, '500000000'), tb(4, USDC, REFERRAL, '0')],
      postTokenBalances: [tb(1, USDC, OWNER, '0'), tb(2, BONK, OWNER, '500000000', 5), tb(3, USDC, POOL, '509910000'), tb(4, USDC, REFERRAL, '90000')],
    },
    transaction: { message: { accountKeys: [OWNER, ATA_USDC, ATA_BONK, addr(20), addr(21)] } },
  };
  const d = parseTx('sig-conv', tx, OWNER, { referralOwner: REFERRAL })!;
  assert.equal(d.rentSol, 0.00203928);
  assert.deepEqual(d.referralCredits, { [USDC]: 0.09 });
  const rows = classifyTx(d, '2026-11-25', noPrice);
  assert.equal(rows.length, 1);
  const c = rows[0]!;
  assert.equal(c.type, 'conversion');
  if (c.type !== 'conversion') return;
  assert.deepEqual(c.from, { asset: USDC, qty: 10 });
  assert.deepEqual(c.to, { asset: BONK, qty: 5000 });
  assert.deepEqual(c.conversionFee, { asset: USDC, qty: 0.09 });
  assert.deepEqual(c.fees, { network: { asset: 'SOL', qty: 0.00204428 } });
});

test('a send without SOL: the relay’s 0.30 USDC is its own cost, the relay paid the network', () => {
  const tx: RawTx = {
    blockTime: at('2026-11-26'),
    meta: {
      err: null, fee: 5000, preBalances: [3e9, 0, 0, 0], postBalances: [3e9 - 5000, 0, 0, 0],
      preTokenBalances: [tb(1, USDC, OWNER, '20000000'), tb(2, USDC, OTHER, '0'), tb(3, USDC, RELAY, '0')],
      postTokenBalances: [tb(1, USDC, OWNER, '9700000'), tb(2, USDC, OTHER, '10000000'), tb(3, USDC, RELAY, '300000')],
    },
    transaction: { message: { accountKeys: [addr(30), ATA_USDC, addr(31), addr(32)] } },
  };
  const d = parseTx('sig-gasless', tx, OWNER, { relayFeeOwner: RELAY })!;
  const rows = classifyTx(d, '2026-11-26', noPrice);
  assert.deepEqual(rows, [{ type: 'out', id: `sig-gasless:${USDC}`, day: '2026-11-26', via: 'send', sent: { asset: USDC, qty: 10 }, fees: { gasless: { asset: USDC, qty: 0.3 } } }]);
});

test('a failed transaction shows its fee only', () => {
  const tx: RawTx = {
    blockTime: at('2026-11-27'),
    meta: { err: { InstructionError: [0, 'Custom'] }, fee: 5000, preBalances: [1e9], postBalances: [1e9 - 5000], preTokenBalances: [], postTokenBalances: [] },
    transaction: { message: { accountKeys: [OWNER] } },
  };
  const rows = classifyTx(parseTx('sig-fail', tx, OWNER, {})!, '2026-11-27', noPrice);
  assert.deepEqual(rows, [{ type: 'out', id: 'sig-fail', day: '2026-11-27', via: 'send', sent: { asset: 'SOL', qty: 0 }, fees: { network: { asset: 'SOL', qty: 0.000005 } } }]);
});

test('wrapped SOL counts as SOL', () => {
  const tx: RawTx = {
    blockTime: at('2026-11-27'),
    meta: { err: null, fee: 0, preBalances: [1e9, 0], postBalances: [1e9, 0], preTokenBalances: [tb(1, WSOL_MINT, OWNER, '0', 9)], postTokenBalances: [tb(1, WSOL_MINT, OWNER, '250000000', 9)] },
    transaction: { message: { accountKeys: [OTHER, addr(40)] } },
  };
  assert.deepEqual(parseTx('sig-wsol', tx, OWNER, {})!.deltas, { SOL: 0.25 });
});

// --- the read, with a fake node -------------------------------------------------------------------
interface FakeChain {
  slot: number;
  lamports: number;
  tokens: { pubkey: string; mint: string; amount: string; decimals: number }[];
  /** signatures per address, newest first */
  sigs: Record<string, { signature: string; slot: number; blockTime: number }[]>;
  txs: Record<string, RawTx>;
}

function fakeRpc(chain: FakeChain): RpcClient & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    sent: () => calls.length,
    async call<T>(method: string, params: unknown[]): Promise<T> {
      calls.push(method);
      const ctx = { context: { slot: chain.slot } };
      if (method === 'getBalance') return { ...ctx, value: chain.lamports } as T;
      if (method === 'getTokenAccountsByOwner') {
        const program = (params[1] as { programId: string }).programId;
        const list = program.startsWith('Tokenkeg')
          ? chain.tokens.map((t) => ({ pubkey: t.pubkey, account: { data: { parsed: { info: { mint: t.mint, tokenAmount: { amount: t.amount, decimals: t.decimals } } } } } }))
          : [];
        return { ...ctx, value: list } as T;
      }
      if (method === 'getSignaturesForAddress') {
        const [who, opts] = params as [string, { limit: number; before?: string }];
        const all = chain.sigs[who] ?? [];
        const from = opts.before ? all.findIndex((s) => s.signature === opts.before) + 1 : 0;
        return all.slice(from, from + opts.limit) as T;
      }
      if (method === 'getTransaction') return (chain.txs[params[0] as string] ?? null) as T;
      throw new Error(`unexpected ${method}`);
    },
  };
}

/** A week (Mon 23 – Sun 29 Nov 2026) with a deposit and a conversion; read on Mon 7 Dec. */
function sampleChain(): FakeChain {
  const deposit: RawTx = {
    blockTime: at('2026-11-24'),
    meta: { err: null, fee: 5000, preBalances: [1e9, 2e6], postBalances: [1e9 - 5000, 2e6], preTokenBalances: [tb(1, USDC, OWNER, '50000000')], postTokenBalances: [tb(1, USDC, OWNER, '150000000')] },
    transaction: { message: { accountKeys: [OTHER, ATA_USDC] } },
  };
  const conversion: RawTx = {
    blockTime: at('2026-11-26'),
    meta: {
      err: null, fee: 10_000,
      preBalances: [200_000_000, 0, 0, 0], postBalances: [200_000_000 - 10_000 + 400_000_000, 0, 0, 0],
      preTokenBalances: [tb(1, USDC, OWNER, '150000000'), tb(2, USDC, REFERRAL, '0'), tb(3, USDC, POOL, '0')],
      postTokenBalances: [tb(1, USDC, OWNER, '90000000'), tb(2, USDC, REFERRAL, '540000'), tb(3, USDC, POOL, '59460000')],
    },
    transaction: { message: { accountKeys: [OWNER, ATA_USDC, addr(50), addr(51)] } },
  };
  // After the week (Dec 2): sent 0.1 SOL away. Rolled back to get the end balance.
  const after: RawTx = {
    blockTime: at('2026-12-02'),
    meta: { err: null, fee: 5000, preBalances: [599_990_000, 0], postBalances: [599_990_000 - 5000 - 100_000_000, 100_000_000], preTokenBalances: [], postTokenBalances: [] },
    transaction: { message: { accountKeys: [OWNER, OTHER] } },
  };
  return {
    slot: 1000,
    lamports: 599_990_000 - 5000 - 100_000_000,
    tokens: [{ pubkey: ATA_USDC, mint: USDC, amount: '90000000', decimals: 6 }],
    sigs: {
      [OWNER]: [
        { signature: 'after', slot: 900, blockTime: after.blockTime! },
        { signature: 'conv', slot: 800, blockTime: conversion.blockTime! },
        { signature: 'old', slot: 100, blockTime: at('2026-10-01') },
      ],
      [ATA_USDC]: [
        { signature: 'conv', slot: 800, blockTime: conversion.blockTime! },
        { signature: 'dep', slot: 700, blockTime: deposit.blockTime! },
        { signature: 'future', slot: 1001, blockTime: at('2026-12-07', 12) },
      ].sort((a, b) => b.slot - a.slot),
    },
    txs: { dep: deposit, conv: conversion, after },
  };
}

const priceDays = eachDay(addDays('2026-12-07', -60), '2026-12-07');
const fakeCloses: LiveDeps['closes'] = async (ids) => ({
  failed: [],
  closes: Object.fromEntries(ids.map((id) => [id, Object.fromEntries(priceDays.map((d, i) => [d, id === 'solana' ? 700 + i : id === 'usd-coin' ? 5.3 + i / 1000 : 1]))])),
});

test('the read: token-account signatures, no duplicates, nothing after the read slot', async () => {
  const rpc = fakeRpc(sampleChain());
  const read = await readChain(rpc, OWNER, Date.parse('2026-11-21T00:00:00Z'), { maxTxs: 50, referralOwner: REFERRAL });
  assert.deepEqual(read.txs.map((t) => t.signature), ['dep', 'conv', 'after']);
  assert.equal(rpc.calls.filter((c) => c === 'getTransaction').length, 3);
  const start = holdingsBefore(read, (t) => t.signature !== 'none');
  assert.deepEqual(start, { SOL: 0.2, [USDC]: 50 });
});

test('the read stops at the cap', async () => {
  await assert.rejects(readChain(fakeRpc(sampleChain()), OWNER, 0, { maxTxs: 2 }), TooMuchActivity);
});

test('a balance that comes out negative means a missing transaction', () => {
  const read = { holdingsNow: { SOL: 0.1 }, txs: [{ signature: 'x', at: 0, deltas: { SOL: 0.5 }, networkFeeSol: 0, rentSol: 0, referralCredits: {}, relayFeeCredits: {} } satisfies TxDelta] };
  assert.throws(() => holdingsBefore(read, () => true), HistoryIncomplete);
});

// --- the whole route ------------------------------------------------------------------------------
const NOW = Date.parse('2026-12-07T15:00:00Z'); // Monday 7 Dec, 12:00 in São Paulo

test('a week with a deposit and a conversion closes to the cent', async () => {
  const r = await liveSummary(
    { address: OWNER, period: 'week', currency: 'BRL', locale: 'pt', timeZone: 'America/Sao_Paulo', now: NOW },
    { rpc: fakeRpc(sampleChain()), closes: fakeCloses, lookup: async () => null, referralOwner: REFERRAL },
  );
  if (!r.ok || r.summary.status !== 'ok') return assert.fail(`status ${r.ok ? r.summary.status : r.error}`);
  const s = r.summary;
  assert.equal(s.period.start, '2026-11-30');
  // 30 Nov – 6 Dec has only the 2 Dec send: the deposit and the conversion were the week before.
  assert.equal(r.counts.inPeriod, 1);
  assert.equal(s.closes, true);
  assert.ok(Math.abs(s.check.diff) < 0.01);
});

test('last month (November): deposit in, conversion cost, network fees, and it closes', async () => {
  const r = await liveSummary(
    { address: OWNER, period: 'month', currency: 'BRL', locale: 'pt', timeZone: 'America/Sao_Paulo', now: NOW },
    { rpc: fakeRpc(sampleChain()), closes: fakeCloses, lookup: async () => null, referralOwner: REFERRAL },
  );
  if (!r.ok || r.summary.status !== 'ok') return assert.fail(`status ${r.ok ? r.summary.status : r.error}`);
  const s = r.summary;
  assert.equal(s.period.start, '2026-11-01');
  assert.equal(r.counts.inPeriod, 2);
  assert.equal(s.closes, true);
  assert.deepEqual(s.costs.map((c) => c.kind).sort(), ['conversion', 'network']);
  assert.equal(s.inOut.length, 1);
  assert.equal(s.inOut[0]!.direction, 'in');
  assert.equal(s.labels.footer, 'Preços: CoinGecko, podem atrasar.');
});

test('a bad address is refused before any read', async () => {
  const rpc = fakeRpc(sampleChain());
  const r = await liveSummary({ address: 'hello', period: 'week', currency: 'BRL', locale: 'en', timeZone: 'UTC' }, { rpc, closes: fakeCloses, lookup: async () => null });
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.error, 'bad_address');
  assert.equal(rpc.calls.length, 0);
});

test('a price that does not come back gives no numbers at all', async () => {
  const r = await liveSummary(
    { address: OWNER, period: 'month', currency: 'BRL', locale: 'pt', timeZone: 'America/Sao_Paulo', now: NOW },
    { rpc: fakeRpc(sampleChain()), closes: async (ids) => ({ closes: {}, failed: ids }), lookup: async () => null },
  );
  assert.ok(r.ok);
  if (r.ok) assert.equal(r.summary.status, 'prices_unavailable');
});

test('the route: POST only, address checked, no key in the answer', async () => {
  const get = await handle(new Request('http://x/api/summary'), {});
  assert.equal(get.status, 405);
  const bad = await handle(new Request('http://x/api/summary', { method: 'POST', body: JSON.stringify({ address: 'x' }) }), { COINGECKO_DEMO_API_KEY: 'CG-test-key-123', SOLANA_RPC_URL: 'https://rpc.example/?api-key=secret-456' });
  assert.equal(bad.status, 400);
  const text = await bad.text();
  assert.ok(!text.includes('CG-test-key-123') && !text.includes('secret-456'));
});
