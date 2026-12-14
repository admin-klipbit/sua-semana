/**
 * Live demo: which asset a mint is, and its CoinGecko id.
 *
 * Known mints are pinned here (never looked up by symbol: a symbol search returns copycats). Any
 * other mint gets one CoinGecko contract lookup (`/coins/solana/contract/{mint}`); a mint CoinGecko
 * does not list has no price history, so the engine shows it without % and keeps it out of the sum.
 */
import type { AssetInfo } from '../src/types.ts';
import { SOL_ID } from './chain.ts';

const KNOWN: Record<string, AssetInfo> = {
  [SOL_ID]: { kind: 'sol', symbol: 'SOL', coingeckoId: 'solana' },
  // Digital dollars and euros: their price move is the currency's move against the display currency.
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { kind: 'dollar', symbol: 'USDC', coingeckoId: 'usd-coin' },
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: { kind: 'dollar', symbol: 'USDT', coingeckoId: 'tether' },
  '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo': { kind: 'dollar', symbol: 'PYUSD', coingeckoId: 'paypal-usd' },
  HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr: { kind: 'euro', symbol: 'EURC', coingeckoId: 'euro-coin' },
  // Bitcoin on Solana (wrapped: a token, not native Bitcoin).
  cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij: { kind: 'token', symbol: 'cbBTC', name: 'cbBTC', coingeckoId: 'coinbase-wrapped-btc' },
  // Staked SOL.
  J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn: { kind: 'token', symbol: 'JitoSOL', name: 'JitoSOL', coingeckoId: 'jito-staked-sol' },
  jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v: { kind: 'token', symbol: 'JupSOL', name: 'JupSOL', coingeckoId: 'jupiter-staked-sol' },
  mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So: { kind: 'token', symbol: 'mSOL', name: 'mSOL', coingeckoId: 'msol' },
  // Tokenized US stocks the sample wallet holds (xStocks): pinned so a cold read skips two contract lookups.
  XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp: { kind: 'token', symbol: 'AAPLx', name: 'Apple xStock', coingeckoId: 'apple-xstock' },
  Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh: { kind: 'token', symbol: 'NVDAx', name: 'NVIDIA xStock', coingeckoId: 'nvidia-xstock' },
  // Common Solana tokens.
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: { kind: 'token', symbol: 'JUP', name: 'Jupiter', coingeckoId: 'jupiter-exchange-solana' },
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: { kind: 'token', symbol: 'BONK', name: 'Bonk', coingeckoId: 'bonk' },
  EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm: { kind: 'token', symbol: 'WIF', name: 'dogwifhat', coingeckoId: 'dogwifcoin' },
  HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3: { kind: 'token', symbol: 'PYTH', name: 'Pyth Network', coingeckoId: 'pyth-network' },
  '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R': { kind: 'token', symbol: 'RAY', name: 'Raydium', coingeckoId: 'raydium' },
  jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL: { kind: 'token', symbol: 'JTO', name: 'Jito', coingeckoId: 'jito-governance-token' },
  '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs': { kind: 'token', symbol: 'ETH', name: 'Ether (Wormhole)', coingeckoId: 'ethereum' },
};

export function knownAsset(id: string): AssetInfo | null {
  return KNOWN[id] ?? null;
}

/** 'Abcd…wxyz', for a token nobody named. */
export const shortMint = (mint: string) => `${mint.slice(0, 4)}…${mint.slice(-4)}`;

/** What a CoinGecko contract lookup gave for a mint (null: CoinGecko does not list it). */
export type ContractLookup = (mint: string) => Promise<{ id: string; symbol: string; name: string } | null>;

/**
 * AssetInfo for every id. Unknown mints are looked up (at most `maxLookups`, the ones that matter
 * most first, as the caller orders them); the rest, and any lookup that fails, are unpriced tokens.
 */
export async function resolveAssets(ids: string[], lookup: ContractLookup, maxLookups: number): Promise<Record<string, AssetInfo>> {
  const out: Record<string, AssetInfo> = {};
  const unknown: string[] = [];
  for (const id of ids) {
    const k = knownAsset(id);
    if (k) out[id] = k;
    else unknown.push(id);
  }
  const looked = await Promise.all(
    unknown.map(async (mint, i) => {
      if (i >= maxLookups) return null;
      try {
        return await lookup(mint);
      } catch {
        return null;
      }
    }),
  );
  unknown.forEach((mint, i) => {
    const hit = looked[i];
    out[mint] = hit
      ? { kind: 'token', symbol: hit.symbol.toUpperCase(), name: hit.name || hit.symbol.toUpperCase(), coingeckoId: hit.id }
      : { kind: 'token', symbol: shortMint(mint), name: shortMint(mint) };
  });
  return out;
}
