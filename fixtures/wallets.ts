/**
 * Sample wallets for the tests and `npm run demo`. Every expected number below was worked out by
 * hand from the price paths (the comments show the arithmetic), not copied from the engine's output.
 * Prices are illustrative, in reais.
 */
import { addDays } from '../src/days.ts';
import type { AssetInfo, Day, ShareCard, SummaryInput, Tone } from '../src/types.ts';

export const ASSETS: Record<string, AssetInfo> = {
  BTC: { kind: 'bitcoin', symbol: 'BTC', coingeckoId: 'bitcoin' },
  SOL: { kind: 'sol', symbol: 'SOL', coingeckoId: 'solana' },
  USDC: { kind: 'dollar', symbol: 'USDC', coingeckoId: 'usd-coin' },
  // A tokenised stock with a CoinGecko id (illustrative id).
  AAPLx: { kind: 'token', symbol: 'AAPLx', name: 'Apple', coingeckoId: 'apple-xstock' },
  // A token CoinGecko does not list: no price history.
  GATO: { kind: 'token', symbol: 'GATO', name: 'Gato' },
};

/** Consecutive daily closes starting at `from`. */
export function daily(from: Day, values: number[]): Record<Day, number> {
  const out: Record<Day, number> = {};
  values.forEach((v, i) => {
    out[addDays(from, i)] = v;
  });
  return out;
}

/** Every day from `from` to `to` takes the latest anchor on or before it. */
export function stepped(anchors: Record<Day, number>, from: Day, to: Day): Record<Day, number> {
  const keys = Object.keys(anchors).sort();
  const out: Record<Day, number> = {};
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const key = keys.filter((k) => k <= d).pop();
    if (key !== undefined) out[d] = anchors[key]!;
  }
  return out;
}

const WEEK = { kind: 'week', start: '2026-11-23', end: '2026-11-29' } as const;
const NEXT_WEEK = { kind: 'week', start: '2026-11-30', end: '2026-12-06' } as const;
const NOVEMBER = { kind: 'month', start: '2026-11-01', end: '2026-11-30' } as const;

type Row = [label: string, text: string];

export interface Expected {
  status: 'ok' | 'mismatch' | 'empty' | 'prices_unavailable';
  tone?: Tone;
  pctText?: string | null;
  header?: string;
  headline?: string;
  card?: string[];
  reasons?: string[];
  month?: string[];
  notes?: string[];
  box?: Row[];
  costs?: Row[];
  costsNote?: string | null;
  /** [name, value, change, move] */
  perAsset?: [string, string | null, string | null, string | null][];
  weeks?: Row[];
  share?: ShareCard | null;
  notify?: boolean;
  offAssets?: string[];
  missing?: { asset: string; day: Day }[];
  message?: string;
}

export interface Fixture {
  name: string;
  /** Plain description for the demo. */
  about: string;
  input: SummaryInput;
  pt: Expected;
  en?: Omit<Expected, 'status'>;
}

// 1 · A week with a Pix deposit -------------------------------------------------------------
// BTC 0.001 held all week: 500 000 → 525 000 = +5,0 %, change 0.001 × 25 000 = 25,00.
// USDC 100 until Thu 26: 5,30 → 5,32 = 2,00. Deposit R$ 500 paid, R$ 2,50 cost, 93,5 USDC arrived:
// it came in at 497,50 and closed at 93,5 × 5,32 = 497,42 → −0,08. Then 193,5 × (5,32 − 5,32) = 0.
// Price change 25,00 + 1,92 = 26,92. Start 1 030,00 + 500,00 + 26,92 − 2,50 = 1 554,42 = end.
// Return: 26,92 / (1 030 + 497,50 × 3/7) = 2,17 %.
const pixDepositWeek: Fixture = {
  name: 'pix-deposit-week',
  about: 'A week with a Pix deposit',
  input: {
    period: WEEK,
    currency: 'BRL',
    locale: 'pt',
    assets: ASSETS,
    holdings: { start: { BTC: 0.001, USDC: 100 }, end: { BTC: 0.001, USDC: 193.5 } },
    activity: [
      { type: 'in', id: 'dep-1', day: '2026-11-26', via: 'pix_deposit', received: { asset: 'USDC', qty: 93.5 }, paid: 500, cost: 2.5 },
    ],
    prices: {
      BTC: daily('2026-11-22', [500000, 505000, 510000, 512000, 515000, 520000, 522000, 525000]),
      USDC: daily('2026-11-22', [5.3, 5.3, 5.31, 5.31, 5.32, 5.32, 5.31, 5.32]),
    },
  },
  pt: {
    status: 'ok',
    tone: 'up',
    pctText: '+2,2 %',
    header: 'Sua semana · 23 – 29 nov',
    headline: 'Seu saldo subiu R$ 26,92',
    card: ['Puxado pelo Bitcoin, que subiu 5,0 %.', 'O depósito Pix de R$ 500 não conta como ganho.'],
    reasons: [
      'O Bitcoin subiu 5,0 % e trouxe quase todo o ganho da semana.',
      'O dólar subiu 0,4 % frente ao real: seus dólares digitais valem R$ 1,92 a mais.',
    ],
    notes: [],
    box: [
      ['Saldo em 23 nov', 'R$ 1.030,00'],
      ['Entrou: depósito Pix · 26 nov', '+R$ 500,00'],
      ['Variação de preço', '+R$ 26,92'],
      ['Custos', '−R$ 2,50'],
      ['Saldo em 29 nov', 'R$ 1.554,42'],
    ],
    costs: [['Depósito Pix · custo total ≈ 0,50 %, tudo incluído', 'R$ 2,50']],
    costsNote: 'Tudo o que você pagou à Klipbit e ao provedor do Pix, já incluído nas contas acima.',
    perAsset: [
      ['Bitcoin', 'R$ 525,00', '+R$ 25,00', '+5,0 %'],
      ['Dólar digital', 'R$ 1.029,42', '+R$ 1,92', '+0,4 %'],
    ],
    share: {
      title: 'Minha semana na KlipbitNeo',
      pct: '+2,2 %',
      period: '23 – 29 nov',
      assets: [
        { name: 'Bitcoin', move: '+5,0 %' },
        { name: 'Dólar', move: '+0,4 %' },
      ],
    },
    notify: true,
  },
  en: {
    pctText: '+2.2%',
    header: 'Your week · Nov 23 – 29',
    headline: 'Your balance rose R$26.92',
    card: ['Driven by Bitcoin, which rose 5.0%.', "The R$500 Pix deposit doesn't count as a gain."],
    reasons: [
      "Bitcoin rose 5.0% and brought almost all of the week's gain.",
      'The dollar rose 0.4% against the real: your digital dollars are worth R$1.92 more.',
    ],
    box: [
      ['Balance on Nov 23', 'R$1,030.00'],
      ['In: Pix deposit · Nov 26', '+R$500.00'],
      ['Price change', '+R$26.92'],
      ['Costs', '−R$2.50'],
      ['Balance on Nov 29', 'R$1,554.42'],
    ],
    costs: [['Pix deposit · total cost ≈ 0.50%, all included', 'R$2.50']],
    costsNote: 'Everything you paid Klipbit and the Pix provider, already included in the numbers above.',
  },
};

// 2 · A week with a conversion --------------------------------------------------------------
// Tue 24: 101 USDC (× 5,30 = 535,30) → 0,52523 SOL; conversion fee 0,00477 SOL × 1 010 = 4,8177
// (0,9 % of 535,30); network 0,00001 SOL × 1 010 = 0,0101. The SOL came in at 535,30 − 4,8177 =
// 530,4823 = 0,52523 × 1 010, so no move on the day itself.
// SOL: 0,1 × (1 010 − 1 000) = 1,00, then 0,62522 × (1 060 − 1 010) = 31,261 → 32,261. USDC flat.
// 1 160,00 + 32,261 − 4,8278 = 1 187,4332 = 99 × 5,30 + 0,62522 × 1 060.
const conversionWeek: Fixture = {
  name: 'conversion-week',
  about: 'A week with a conversion (dollars to SOL)',
  input: {
    period: WEEK,
    currency: 'BRL',
    locale: 'pt',
    assets: ASSETS,
    holdings: { start: { USDC: 200, SOL: 0.1 }, end: { USDC: 99, SOL: 0.62522 } },
    activity: [
      {
        type: 'conversion',
        id: 'swap-1',
        day: '2026-11-24',
        from: { asset: 'USDC', qty: 101 },
        to: { asset: 'SOL', qty: 0.52523 },
        conversionFee: { asset: 'SOL', qty: 0.00477 },
        fees: { network: { asset: 'SOL', qty: 0.00001 } },
      },
    ],
    prices: {
      SOL: daily('2026-11-22', [1000, 1000, 1010, 1020, 1030, 1040, 1045, 1060]),
      USDC: daily('2026-11-22', [5.3, 5.3, 5.3, 5.3, 5.3, 5.3, 5.3, 5.3]),
    },
  },
  pt: {
    status: 'ok',
    tone: 'up',
    pctText: '+2,8 %',
    headline: 'Seu saldo subiu R$ 32,26',
    card: ['Puxado pelo SOL, que subiu 6,0 %.', 'Seus dólares digitais ficaram estáveis.'],
    reasons: ['O SOL subiu 6,0 % e trouxe todo o ganho da semana.', 'Seus dólares digitais ficaram estáveis.'],
    notes: [],
    box: [
      ['Saldo em 23 nov', 'R$ 1.160,00'],
      ['Variação de preço', '+R$ 32,26'],
      ['Custos', '−R$ 4,83'],
      ['Saldo em 29 nov', 'R$ 1.187,43'],
    ],
    costs: [
      ['Conversão para SOL · 0,9 %', 'R$ 4,82'],
      ['Rede Solana', 'R$ 0,01'],
    ],
    costsNote: 'Tudo o que você pagou à Klipbit e à rede, já incluído nas contas acima.',
    perAsset: [
      ['SOL', 'R$ 662,73', '+R$ 32,26', '+6,0 %'],
      ['Dólar digital', 'R$ 524,70', 'R$ 0,00', '0,0 %'],
    ],
    notify: true,
  },
  en: {
    card: ['Driven by SOL, which rose 6.0%.', 'Your digital dollars held steady.'],
    reasons: ["SOL rose 6.0% and brought all of the week's gain.", 'Your digital dollars held steady.'],
    costs: [
      ['Conversion to SOL · 0.9%', 'R$4.82'],
      ['Solana network', 'R$0.01'],
    ],
    costsNote: 'Everything you paid Klipbit and the network, already included in the numbers above.',
  },
};

// 3 · A down week ---------------------------------------------------------------------------
// BTC 0.002: 525 000 → 508 725 = −3,1 %, change 0.002 × −16 275 = −32,55. USDC flat at 5,32.
// 1 848,00 − 32,55 = 1 815,45. Return −32,55 / 1 848 = −1,76 %.
const downWeek: Fixture = {
  name: 'down-week',
  about: 'A down week (Bitcoin fell)',
  input: {
    period: NEXT_WEEK,
    currency: 'BRL',
    locale: 'pt',
    assets: ASSETS,
    holdings: { start: { BTC: 0.002, USDC: 150 }, end: { BTC: 0.002, USDC: 150 } },
    activity: [],
    prices: {
      BTC: daily('2026-11-29', [525000, 520000, 515000, 510000, 512000, 508000, 506000, 508725]),
      USDC: daily('2026-11-29', [5.32, 5.32, 5.32, 5.32, 5.32, 5.32, 5.32, 5.32]),
    },
  },
  pt: {
    status: 'ok',
    tone: 'down',
    pctText: '−1,8 %',
    header: 'Sua semana · 30 nov – 6 dez',
    headline: 'Seu saldo caiu R$ 32,55',
    card: ['O Bitcoin caiu 3,1 % na semana.', 'Seus dólares digitais ficaram estáveis.'],
    reasons: ['O Bitcoin caiu 3,1 % e explica toda a queda da semana.', 'Seus dólares digitais ficaram estáveis.'],
    notes: [],
    box: [
      ['Saldo em 30 nov', 'R$ 1.848,00'],
      ['Variação de preço', '−R$ 32,55'],
      ['Saldo em 6 dez', 'R$ 1.815,45'],
    ],
    costs: [],
    costsNote: null,
    perAsset: [
      ['Bitcoin', 'R$ 1.017,45', '−R$ 32,55', '−3,1 %'],
      ['Dólar digital', 'R$ 798,00', 'R$ 0,00', '0,0 %'],
    ],
    share: {
      title: 'Minha semana na KlipbitNeo',
      pct: '−1,8 %',
      period: '30 nov – 6 dez',
      assets: [
        { name: 'Dólar', move: '0,0 %' },
        { name: 'Bitcoin', move: '−3,1 %' },
      ],
    },
    notify: true,
  },
  en: {
    pctText: '−1.8%',
    header: 'Your week · Nov 30 – Dec 6',
    headline: 'Your balance fell R$32.55',
    card: ['Bitcoin fell 3.1% this week.', 'Your digital dollars held steady.'],
    reasons: ["Bitcoin fell 3.1% and explains all of the week's drop.", 'Your digital dollars held steady.'],
  },
};

// 4 · A flat week ---------------------------------------------------------------------------
// 1 000 USDC, 5,300 → 5,302 with wiggles in between: +2,00, a return of 0,04 %: under ±0,1 %.
const flatWeek: Fixture = {
  name: 'flat-week',
  about: 'A flat week (under ±0,1 %): no alert',
  input: {
    period: WEEK,
    currency: 'BRL',
    locale: 'pt',
    assets: ASSETS,
    holdings: { start: { USDC: 1000 }, end: { USDC: 1000 } },
    activity: [],
    prices: { USDC: daily('2026-11-22', [5.3, 5.31, 5.29, 5.3, 5.305, 5.298, 5.301, 5.302]) },
  },
  pt: {
    status: 'ok',
    tone: 'flat',
    pctText: '0,0 %',
    headline: 'Sua semana foi estável',
    card: [],
    reasons: ['Seus dólares digitais ficaram estáveis.'],
    notes: [],
    box: [
      ['Saldo em 23 nov', 'R$ 5.300,00'],
      ['Variação de preço', '+R$ 2,00'],
      ['Saldo em 29 nov', 'R$ 5.302,00'],
    ],
    perAsset: [['Dólar digital', 'R$ 5.302,00', '+R$ 2,00', '0,0 %']],
    notify: false,
  },
  en: { headline: 'Your week was steady', card: [], reasons: ['Your digital dollars held steady.'] },
};

// 5 · An empty wallet -----------------------------------------------------------------------
const emptyWallet: Fixture = {
  name: 'empty-wallet',
  about: 'An empty wallet: no card',
  input: {
    period: WEEK,
    currency: 'BRL',
    locale: 'pt',
    assets: ASSETS,
    holdings: { start: { USDC: 0 }, end: {} },
    activity: [],
    prices: {},
  },
  pt: { status: 'empty' },
};

// 6 · A token with no price -----------------------------------------------------------------
// Apple token 0,5: 1 200 → 1 214,40 = +1,2 %, change 7,20. Gato has no CoinGecko id: shown at its
// value today (12,34, from another source) and kept out of the sum. 865,00 + 7,20 = 872,20.
const unpricedToken: Fixture = {
  name: 'unpriced-token',
  about: 'A token with no price history',
  input: {
    period: WEEK,
    currency: 'BRL',
    locale: 'pt',
    assets: ASSETS,
    holdings: {
      start: { USDC: 50, AAPLx: 0.5, GATO: 1_000_000 },
      end: { USDC: 50, AAPLx: 0.5, GATO: 1_000_000 },
    },
    activity: [],
    prices: {
      USDC: daily('2026-11-22', [5.3, 5.3, 5.3, 5.3, 5.3, 5.3, 5.3, 5.3]),
      AAPLx: daily('2026-11-22', [1200, 1205, 1210, 1190, 1200, 1210, 1212, 1214.4]),
    },
    unpricedValues: { GATO: 12.34 },
  },
  pt: {
    status: 'ok',
    tone: 'up',
    pctText: '+0,8 %',
    headline: 'Seu saldo subiu R$ 7,20',
    card: ['Puxado pelo token Apple, que subiu 1,2 %.', 'Seus dólares digitais ficaram estáveis.'],
    reasons: ['O token Apple subiu 1,2 % e trouxe todo o ganho da semana.', 'Seus dólares digitais ficaram estáveis.'],
    notes: ['O token Gato não tem histórico de preço na CoinGecko e fica fora da conta.'],
    box: [
      ['Saldo em 23 nov', 'R$ 865,00'],
      ['Variação de preço', '+R$ 7,20'],
      ['Saldo em 29 nov', 'R$ 872,20'],
    ],
    perAsset: [
      ['Apple · token', 'R$ 607,20', '+R$ 7,20', '+1,2 %'],
      ['Dólar digital', 'R$ 265,00', 'R$ 0,00', '0,0 %'],
      ['Gato · token', 'R$ 12,34', null, null],
    ],
    share: {
      title: 'Minha semana na KlipbitNeo',
      pct: '+0,8 %',
      period: '23 – 29 nov',
      assets: [
        { name: 'Apple', move: '+1,2 %' },
        { name: 'Dólar', move: '0,0 %' },
      ],
    },
    notify: true,
  },
  en: {
    card: ['Driven by the Apple token, which rose 1.2%.', 'Your digital dollars held steady.'],
    reasons: ["The Apple token rose 1.2% and brought all of the week's gain.", 'Your digital dollars held steady.'],
    notes: ['The Gato token has no CoinGecko price history and is left out of the numbers.'],
  },
};

// 7 · A month with money in, money out and a send without SOL ---------------------------------
// Prices hold between anchor days. BTC 0.001: +15 (8th), −10 (15th), +35 (22nd); Tue 25 it sends
// 0.0001 BTC (54,00) and pays 0.00001 BTC network (5,40); then 0.00089 × 18 000 = 16,02 → 56,02.
// USDC 100: Pix in on the 3rd (R$ 300 paid, 1,50 cost, 56,30 USDC: 298,39 − 298,50 = −0,11);
// 156,30 × (+0,02 − 0,02) on the 8th and 15th; on the 18th a send of 9,40 USDC (49,82) without SOL
// (fee 0,30 USDC = 1,59); Pix in on the 20th (R$ 500, 2,50 cost, 93,86 USDC: 497,458 − 497,50 =
// −0,042); 240,46 × 0,06 = 14,4276 (22nd); 240,46 × 0,0142 = 3,414532 (30th) → 17,690132.
// 1 030,00 + 800,00 − 103,82 + 73,710132 − 10,99 = 1 788,900132 = 0.00089 × 558 000 + 240,46 × 5,3742.
// Weeks (1st is a Sunday, the 30th a Monday: both join their neighbour): 1–8 = 15 + 3,016;
// 9–15 = −10 − 3,126; 16–22 = 35 + 14,3856; 23–30 = 16,02 + 3,414532.
const monthInOut: Fixture = {
  name: 'month-in-out-gasless',
  about: 'A month with money in, money out and a send without SOL',
  input: {
    period: NOVEMBER,
    currency: 'BRL',
    locale: 'pt',
    assets: ASSETS,
    holdings: { start: { BTC: 0.001, USDC: 100 }, end: { BTC: 0.00089, USDC: 240.46 } },
    activity: [
      { type: 'in', id: 'dep-1', day: '2026-11-03', via: 'pix_deposit', received: { asset: 'USDC', qty: 56.3 }, paid: 300, cost: 1.5 },
      { type: 'out', id: 'send-1', day: '2026-11-18', via: 'send', sent: { asset: 'USDC', qty: 9.4 }, fees: { gasless: { asset: 'USDC', qty: 0.3 } } },
      { type: 'in', id: 'dep-2', day: '2026-11-20', via: 'pix_deposit', received: { asset: 'USDC', qty: 93.86 }, paid: 500, cost: 2.5 },
      { type: 'out', id: 'send-2', day: '2026-11-25', via: 'send', sent: { asset: 'BTC', qty: 0.0001 }, fees: { network: { asset: 'BTC', qty: 0.00001 } } },
    ],
    prices: {
      BTC: stepped(
        { '2026-10-31': 500000, '2026-11-08': 515000, '2026-11-15': 505000, '2026-11-22': 540000, '2026-11-30': 558000 },
        '2026-10-31',
        '2026-11-30',
      ),
      USDC: stepped(
        { '2026-10-31': 5.3, '2026-11-08': 5.32, '2026-11-15': 5.3, '2026-11-22': 5.36, '2026-11-30': 5.3742 },
        '2026-10-31',
        '2026-11-30',
      ),
    },
  },
  pt: {
    status: 'ok',
    tone: 'up',
    pctText: '+5,1 %',
    header: 'Seu mês · novembro',
    headline: 'Seu saldo subiu R$ 73,71',
    card: ['Puxado pelo Bitcoin, que subiu 11,6 %.', 'O dinheiro que entrou e saiu não conta como ganho nem perda.'],
    reasons: [
      'O Bitcoin subiu 11,6 % e trouxe a maior parte do ganho do mês.',
      'O dólar subiu 1,4 % frente ao real: seus dólares digitais valem R$ 17,69 a mais.',
    ],
    month: [
      'Novembro foi bom: o Bitcoin subiu 11,6 % e o dólar subiu 1,4 % frente ao real.',
      'Só a segunda semana foi de queda.',
    ],
    notes: [],
    box: [
      ['Saldo em 1º nov', 'R$ 1.030,00'],
      ['Entrou: depósitos Pix', '+R$ 800,00'],
      ['Saiu: envios', '−R$ 103,82'],
      ['Variação de preço', '+R$ 73,71'],
      ['Custos', '−R$ 10,99'],
      ['Saldo em 30 nov', 'R$ 1.788,90'],
    ],
    costs: [
      ['Depósitos Pix · custo total ≈ 0,50 %, tudo incluído', 'R$ 4,00'],
      ['Envio sem SOL na carteira · 0,30 USDC', 'R$ 1,59'],
      ['Rede Bitcoin', 'R$ 5,40'],
    ],
    costsNote: 'Tudo o que você pagou à Klipbit, ao provedor do Pix e à rede, já incluído nas contas acima.',
    perAsset: [
      ['Bitcoin', 'R$ 496,62', '+R$ 56,02', '+11,6 %'],
      ['Dólar digital', 'R$ 1.292,28', '+R$ 17,69', '+1,4 %'],
    ],
    weeks: [
      ['1 – 8', '+R$ 18,02'],
      ['9 – 15', '−R$ 13,13'],
      ['16 – 22', '+R$ 49,39'],
      ['23 – 30', '+R$ 19,43'],
    ],
    notify: true,
  },
  en: {
    header: 'Your month · November',
    card: ['Driven by Bitcoin, which rose 11.6%.', "The money that came in and went out doesn't count as a gain or a loss."],
    reasons: [
      "Bitcoin rose 11.6% and brought most of the month's gain.",
      'The dollar rose 1.4% against the real: your digital dollars are worth R$17.69 more.',
    ],
    month: ['November was good: Bitcoin rose 11.6% and the dollar rose 1.4% against the real.', 'Only the second week was down.'],
    box: [
      ['Balance on Nov 1', 'R$1,030.00'],
      ['In: Pix deposits', '+R$800.00'],
      ['Out: sends', '−R$103.82'],
      ['Price change', '+R$73.71'],
      ['Costs', '−R$10.99'],
      ['Balance on Nov 30', 'R$1,788.90'],
    ],
    costs: [
      ['Pix deposits · total cost ≈ 0.50%, all included', 'R$4.00'],
      ['Send without SOL in the wallet · 0.30 USDC', 'R$1.59'],
      ['Bitcoin network', 'R$5.40'],
    ],
    costsNote: 'Everything you paid Klipbit, the Pix provider and the network, already included in the numbers above.',
  },
};

// 8 · Deposits with no cost record (made before the app kept it) and a card top-up ----------
// Pix 50 USDC on the 24th at 5,31 = 265,50; card 20 USDC on the 27th at 5,32 = 106,40.
// 50 × (5,32 − 5,31) on the 27th = 0,50; 70 × (5,33 − 5,32) on the 29th = 0,70 → 1,20.
// 0 + 371,90 + 1,20 = 373,10 = 70 × 5,33. Return 1,20 / (265,50 × 5/7 + 106,40 × 2/7) = 0,55 %.
const noCostRecord: Fixture = {
  name: 'deposits-without-cost-record',
  about: 'A Pix deposit with no cost record and a card top-up',
  input: {
    period: WEEK,
    currency: 'BRL',
    locale: 'pt',
    assets: ASSETS,
    holdings: { start: {}, end: { USDC: 70 } },
    activity: [
      { type: 'in', id: 'dep-old', day: '2026-11-24', via: 'pix_deposit', received: { asset: 'USDC', qty: 50 } },
      { type: 'in', id: 'card-1', day: '2026-11-27', via: 'card', received: { asset: 'USDC', qty: 20 } },
    ],
    prices: { USDC: daily('2026-11-22', [5.3, 5.3, 5.31, 5.31, 5.31, 5.32, 5.32, 5.33]) },
  },
  pt: {
    status: 'ok',
    tone: 'up',
    pctText: '+0,5 %',
    headline: 'Seu saldo subiu R$ 1,20',
    card: ['Puxado pelo dólar, que subiu 0,6 % frente ao real.', 'O dinheiro que entrou (R$ 371,90) não conta como ganho.'],
    reasons: ['O dólar subiu 0,6 % frente ao real: seus dólares digitais valem R$ 1,20 a mais.'],
    notes: [
      'Um depósito Pix sem registro de custo aparece pelo valor que chegou.',
      'Na compra com cartão, conta o valor que chegou na carteira: o custo do cartão é cobrado antes, pelo provedor.',
    ],
    box: [
      ['Saldo em 23 nov', 'R$ 0,00'],
      ['Entrou: depósito Pix · 24 nov', '+R$ 265,50'],
      ['Entrou: compra com cartão · 27 nov', '+R$ 106,40'],
      ['Variação de preço', '+R$ 1,20'],
      ['Saldo em 29 nov', 'R$ 373,10'],
    ],
    costs: [],
    costsNote: null,
    notify: true,
  },
  en: {
    card: ['Driven by the dollar, which rose 0.6% against the real.', "The money that came in (R$371.90) doesn't count as a gain."],
    notes: [
      'A Pix deposit with no cost record shows the amount that arrived.',
      'For a card top-up, what counts is the amount that reached the wallet: the card cost is charged before, by the provider.',
    ],
  },
};

// 9 · A missing activity row: the numbers cannot add up, so no card -------------------------
// Same as fixture 1, but the wallet holds 6,5 USDC less than the activity explains.
const mismatch: Fixture = {
  name: 'mismatch',
  about: 'A missing activity row: the numbers do not add up, no card',
  input: {
    ...pixDepositWeek.input,
    holdings: { start: { BTC: 0.001, USDC: 100 }, end: { BTC: 0.001, USDC: 187 } },
  },
  pt: { status: 'mismatch', notify: false, offAssets: ['USDC'] },
};

// 10 · CoinGecko could not give a price: no numbers at all ----------------------------------
const pricesDown: Fixture = {
  name: 'prices-unavailable',
  about: 'A price is missing (CoinGecko down): no numbers',
  input: {
    ...pixDepositWeek.input,
    prices: {
      BTC: daily('2026-11-22', [500000, 505000, 510000, 512000, 515000, 520000, 522000]),
      USDC: pixDepositWeek.input.prices['USDC']!,
    },
  },
  pt: {
    status: 'prices_unavailable',
    message: 'Preços indisponíveis agora.',
    missing: [{ asset: 'BTC', day: '2026-11-29' }],
  },
};

// 11 · Paying a Pix from the balance --------------------------------------------------------
// A R$ 100,00 bill, R$ 0,80 receipt costs; 19,10 USDC left (payment and fee legs). They left at
// 100,80 and were worth 19,10 × 5,30 = 101,23 at the close → −0,43 price change.
// 1 590,00 − 100,00 − 0,43 − 0,80 = 1 488,77 = 280,90 × 5,30. Return −0,03 %: steady.
const pixPayment: Fixture = {
  name: 'pix-payment-week',
  about: 'Paying a Pix from the balance',
  input: {
    period: WEEK,
    currency: 'BRL',
    locale: 'pt',
    assets: ASSETS,
    holdings: { start: { USDC: 300 }, end: { USDC: 280.9 } },
    activity: [
      { type: 'out', id: 'pay-1', day: '2026-11-25', via: 'pix_payment', sent: { asset: 'USDC', qty: 19.1 }, value: 100, cost: 0.8 },
    ],
    prices: { USDC: daily('2026-11-22', [5.3, 5.3, 5.3, 5.3, 5.3, 5.3, 5.3, 5.3]) },
  },
  pt: {
    status: 'ok',
    tone: 'flat',
    headline: 'Sua semana foi estável',
    card: ['O dinheiro que saiu (R$ 100) não conta como perda.'],
    reasons: ['Seus dólares digitais ficaram estáveis.'],
    box: [
      ['Saldo em 23 nov', 'R$ 1.590,00'],
      ['Saiu: pagamento Pix · 25 nov', '−R$ 100,00'],
      ['Variação de preço', '−R$ 0,43'],
      ['Custos', '−R$ 0,80'],
      ['Saldo em 29 nov', 'R$ 1.488,77'],
    ],
    costs: [['Pagamento Pix · custo total ≈ 0,80 %, tudo incluído', 'R$ 0,80']],
    costsNote: 'Tudo o que você pagou à Klipbit e ao provedor do Pix, já incluído nas contas acima.',
    notify: false,
  },
};

// 12 · A conversion into a token with no price ----------------------------------------------
// 10 USDC (53,00) → 50 000 Gato, conversion fee 0,09 USDC (0,477). What went into Gato leaves the
// sum as money out: 53,00 − 0,477 = 52,523. 530,00 − 52,523 − 0,477 = 477,00 = 90 × 5,30.
const toUnpriced: Fixture = {
  name: 'conversion-to-unpriced-token',
  about: 'A conversion into a token with no price history',
  input: {
    period: WEEK,
    currency: 'BRL',
    locale: 'pt',
    assets: ASSETS,
    holdings: { start: { USDC: 100 }, end: { USDC: 90, GATO: 50_000 } },
    activity: [
      {
        type: 'conversion',
        id: 'swap-gato',
        day: '2026-11-24',
        from: { asset: 'USDC', qty: 10 },
        to: { asset: 'GATO', qty: 50_000 },
        conversionFee: { asset: 'USDC', qty: 0.09 },
      },
    ],
    prices: { USDC: daily('2026-11-22', [5.3, 5.3, 5.3, 5.3, 5.3, 5.3, 5.3, 5.3]) },
  },
  pt: {
    status: 'ok',
    tone: 'flat',
    box: [
      ['Saldo em 23 nov', 'R$ 530,00'],
      ['Saiu: conversão para token Gato · 24 nov', '−R$ 52,52'],
      ['Variação de preço', 'R$ 0,00'],
      ['Custos', '−R$ 0,48'],
      ['Saldo em 29 nov', 'R$ 477,00'],
    ],
    costs: [['Conversão para token Gato · 0,9 %', 'R$ 0,48']],
    notes: ['O token Gato não tem histórico de preço na CoinGecko e fica fora da conta.'],
  },
};

export const FIXTURES: Fixture[] = [
  pixDepositWeek,
  conversionWeek,
  downWeek,
  flatWeek,
  emptyWallet,
  unpricedToken,
  monthInOut,
  noCostRecord,
  mismatch,
  pricesDown,
  pixPayment,
  toUnpriced,
];
