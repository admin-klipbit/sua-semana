# Sua semana · by KlipbitNeo

**Every Monday, your wallet tells you in two sentences how much your money moved, why, and exactly what it cost you.**

> Seu saldo subiu R$ 26,92 · +2,2 %
> Puxado pelo Bitcoin, que subiu 5,0 %. O depósito Pix de R$ 500 não conta como ganho.

Sua semana is a weekly and monthly summary of a self-custodial Solana wallet. It is built for people who are new to this: they should never have to guess what happened to their money or what it cost them. Three rules make it trustworthy:

1. **Money you added or took out is never a gain or a loss.** A Pix deposit of R$ 500 is listed as money in, apart from the price change.
2. **Every cost of the period is listed, ours included**: the Pix total cost, the 0.9 % conversion cost, the 0.30 USDC fee for a send without SOL, and the network fees.
3. **The numbers add up to the cent:** `start + money in/out + price change − costs = end`. If they do not add up within R$ 0,01 (a missing transaction, say), no summary is shown at all, never a wrong one.

The idea comes from the founder's own experience with Bankin', a personal finance app that sends a weekly status every Monday morning: that visibility was worth having. KlipbitNeo users should have the same for their own wallet.

This repository is the **summary engine**: pure TypeScript, no network calls inside, no AI. The app fills fixed sentences (Portuguese and English), so it never shows a wrong number or wording that sounds like advice.

| Piece | Where | Status |
|---|---|---|
| Summary engine + fixture tests | this repo (`src/`, `test/`) | ✅ built |
| Offline demo (sample wallets, no key) | this repo, `npm run demo` | ✅ built |
| Live demo: paste any Solana address | this repo: `public/` (the page), `api/` + `live/` (the server route) | ✅ live at https://sua-semana-pi.vercel.app (also runs locally with `npm run serve`) |
| In KlipbitNeo: the Monday card, the summary sheet, the Monday 09:00 alert | the KlipbitNeo app | ✅ built 2–4 Dec, shown in the video on the iOS Simulator; reaches users with the next store release |

**For the judges:** live demo → https://sua-semana-pi.vercel.app (tap "Usar uma carteira de teste") · video (under 3 min) → _link added after upload_ · run it yourself → [Quick start](#quick-start-under-5-minutes) · track: Consumer Apps.

## Built for the hackathon (from 1 December 2026)

KlipbitNeo is an existing product: a self-custodial wallet on Solana, published on the App Store and Google Play and launched in Brazil. Sua semana is a new, separate feature. **Everything in this repository was written from 1 December 2026** for the Superteam Brasil × CoinGecko "Long Tail" hackathon (Consumer Apps track); none of it is copied from the app's code. The app includes this engine as it is, the way it already shares other pure modules between its surfaces.

What was built, and when (for the pieces in this repository, the commit dates show the same):

- **2 Dec** · the summary engine: the money math, the fixed sentences in Portuguese and English, the 12 fixture wallets and their tests (`e75c27b`), and the fee-only fix: a failed transaction shows only its cost (`28b1330`).
- **2–4 Dec** · the feature inside the KlipbitNeo app (its own private repository): the card on Home, the summary sheet with Semana/Mês tabs, the "Como a conta fecha" box and the cost lines, the share image (percentages only), the Monday 09:00 and 1st-of-the-month alert with its switch, and a "Resumos" entry that reopens last week and last month.
- **7 Dec** · the live demo: any Solana address, read from the chain by a small server route, priced by CoinGecko, run through the same engine (`live/`, `api/`, `public/`).
- **14 Dec** · this README, checked against a real run of the demo.

## Quick start (under 5 minutes)

You need [Node.js](https://nodejs.org) 22.18 or newer (it runs TypeScript directly). No key is needed for the tests or the offline demo.

```bash
git clone https://github.com/admin-klipbit/sua-semana.git
cd sua-semana
npm install          # only TypeScript and Node types, for the type check
npm test             # the fixture wallets, the money math, the wording rules
npm run demo         # prints the summary of each sample wallet, in Portuguese
npm run demo -- --en # in English
npm run demo -- month   # only the monthly sample
npm run typecheck
```

### The live demo on your machine

```bash
cp .env.example .env   # optional: your free CoinGecko Demo key and your own Solana RPC URL
npm run serve          # → http://localhost:3000 (PORT=… to change it)
```

Paste any Solana address, or tap "Usar uma carteira de teste" (a KlipbitNeo test wallet), then pick Semana/Mês (week/month), PT/EN and BRL/USD/EUR. Every value in `.env` is optional and an empty value counts as not set. Without them you are on the public, rate-limited endpoints: the public Solana RPC is read one request at a time, and CoinGecko without a key allows only a few calls a minute. A free CoinGecko Demo key ([get one here](https://www.coingecko.com/en/api/pricing)) and any free RPC plan fix both. The engine itself reads nothing from the environment; only the server route does.

Measured on 14 Dec 2026 with no key at all: the test wallet's November (16 transactions, 28 RPC calls) closed to the cent in 23 s; its week first came back "Preços indisponíveis agora", with no numbers, because CoinGecko refused the sixth keyless call in a few seconds; five minutes later, with the prices in the server's cache, the same week closed to the cent in 4 s. A bad address is refused at once, before any read.

## Screenshots

Screenshots of the live demo and of the app on the iOS Simulator are added here with the hosted demo.

<!-- Screenshots to add before submission: 2 to 4 PNGs in docs/screenshots/, each one OCR privacy-scanned, no full wallet address, no personal data.
  1. live-demo-month.png  the live demo, test wallet, Mês, BRL, PT: the card and the top of the sheet (headline, two sentences, Semana a semana)
  2. live-demo-costs.png  the same run, scrolled: Custos (the 0,9 % lines + Rede Solana) and "Como a conta fecha"
  3. app-home-card.png    KlipbitNeo on the iOS Simulator: the summary card on Home
  4. app-sheet.png        the summary sheet in the app: Semana/Mês tabs, the box and the cost lines
  Then replace the line above with: ![alt](docs/screenshots/<file>.png) for each. -->


## How CoinGecko API is used

CoinGecko is the price layer of the feature. It is what separates *price change* from *money moved in or out*.

- **Endpoint:** `GET /api/v3/coins/{id}/market_chart?vs_currency={brl|usd|eur}&days=90`, in the user's own display currency. Over 90 days CoinGecko returns hourly points, so one series per coin and currency covers any week or month. The app and the live demo both use this call. For a Solana token known only by its mint address, `GET /api/v3/coins/solana/contract/{mint}` first gives its CoinGecko id. (`rangeFor()` in `src/coingecko.ts` gives the bounds for `/market_chart/range`, for a caller that prefers an exact range; neither surface uses it today.)
- **`dailyCloses(chart, timeZone)`** (`src/coingecko.ts`) turns the answer into the close of each *phone-local* day (the last point before local midnight), skipping bad points and never patching gaps.
- **The engine values every holding day by day** with those closes: the quantity held at the start of each day × that day's price move. Money that came in or left is valued at the price of its day, so a deposit is never counted as a gain.
- **The same data explains the move in plain words:** "O Bitcoin subiu 5,0 %", "O dólar subiu 0,4 % frente ao real: seus dólares digitais valem R$ 1,92 a mais". For a Brazilian user the USD/BRL move matters as much as Bitcoin's, and `usd-coin` in BRL is that move.
- **If a price is missing** (CoinGecko unreachable, say), the engine returns `prices_unavailable` with no numbers at all ("Preços indisponíveis agora."), never a guess.
- **Assets CoinGecko does not list** are shown at their value today with no %, and are kept out of the sum and out of the sentences.
- **In the app** the history comes through KlipbitNeo's existing shared server cache, so this feature adds no per-user calls to CoinGecko. **In the live demo** the key stays in a server route and never reaches the browser.
- **The live demo's calls** (`live/prices.ts`): one `market_chart` series per coin and currency, kept 10 minutes so visitors share it, and one `contract/{mint}` lookup per token known only by its mint (its CoinGecko id and name; kept 24 hours; at most 6 per summary). A wallet with SOL, dollars and two tokenised stocks costs 4 series and 2 lookups the first time, and nothing for the next 10 minutes. Key order: a Pro/Analyst key (`COINGECKO_PRO_API_KEY`, pro-api.coingecko.com) → a Demo key (`COINGECKO_DEMO_API_KEY`) → keyless. A "too many requests" answer is retried twice, then the summary says prices are unavailable.

## How Solana is used

The summary is built from the wallet's own Solana activity:

- **Balances**: SOL and token balances at the start and end of the period (the end balance is the check: start + activity must explain it).
- **Transfers in and out**: deposits arriving, sends leaving, each on its day.
- **Conversions between the user's own assets** are not money in or out. Only their cost counts.
- **Costs read on-chain, inside each transaction**: the Solana network fee the wallet paid (the transaction's fee in lamports), our 0.9 % conversion cost (a separate credit in the same transaction), and the 0.30 USDC fee leg of a send made without SOL (a transfer to the relay's fee wallet in the same transaction).
- **The live demo works for any Solana wallet address** (`live/chain.ts`, plain JSON-RPC, no Solana library):
  - `getBalance` + `getTokenAccountsByOwner` (both token programs, `jsonParsed`): what the wallet holds now, and the slot it was read at.
  - `getSignaturesForAddress` on the wallet **and on each of its token accounts**, paging back to two days before the period: an incoming token transfer to an existing account does not name the wallet itself, so reading the wallet alone would miss it.
  - `getTransaction` (`jsonParsed`, versioned transactions) for each one: the wallet's balance change per asset from the transaction's own before/after balances, the fee it paid, the rent of token accounts it opened, and any credit to KlipbitNeo's conversion-fee account or gasless-send fee wallet in the same transaction (`live/classify.ts` turns that into the engine's rows).
  - Holdings at the start and the end of the period = holdings now minus every change after that point. **Fail closed:** a page or a transaction that does not come back, a balance that comes out negative (a transaction on a since-closed account, say), or more than 600 transactions → a plain message and no numbers, never a guess.
  - Tokens CoinGecko does not list and that the period never moved, and unpriced tokens that only arrived (airdrop spam), are left out: they are outside the sum either way.

## How the math works

Input (see `src/types.ts`): the period, the display currency, the holdings at the start and at the end, the period's activity, and the daily closes per asset.

```ts
import { buildSummary, lastWeek } from './src/index.ts';

const summary = buildSummary({
  period: lastWeek('2026-11-30'),            // Mon 23 – Sun 29 Nov
  currency: 'BRL',
  locale: 'pt',
  assets: { BTC: { kind: 'bitcoin', symbol: 'BTC', coingeckoId: 'bitcoin' },
            USDC: { kind: 'dollar', symbol: 'USDC', coingeckoId: 'usd-coin' } },
  holdings: { start: { BTC: 0.001, USDC: 100 }, end: { BTC: 0.001, USDC: 193.5 } },
  activity: [{ type: 'in', id: 'dep-1', day: '2026-11-26', via: 'pix_deposit',
               received: { asset: 'USDC', qty: 93.5 }, paid: 500, cost: 2.5 }],
  prices: { BTC: { '2026-11-22': 500000, /* … */ '2026-11-29': 525000 },
            USDC: { '2026-11-22': 5.30, /* … */ '2026-11-29': 5.32 } },
});
// summary.status === 'ok', summary.box adds up, summary.sentences are the fixed sentences
```

Output: `{ status, start, end, inOut[], perAsset[], costs[], weeks[] (month), box[], sentences[], share, notification, closes }`.

- **Week** = Monday 00:00 to Sunday 23:59, phone time. **Month** = the calendar month. Prices are the close of each phone-local day.
- **Price change** per asset is computed directly, never as the leftover: the quantity held at the start of each day × that day's price move, plus, for what arrived or left that day, the move from the value it came in at to the day's close.
- **Money in/out** is valued at the day's price. A Pix deposit counts at the reais paid, and its cost line takes it down to what arrived. A deposit made before the app kept its cost counts at the value that arrived, with no cost line and one honest sentence. A card top-up counts at what reached the wallet (its cost is charged before, by the provider).
- **Conversions** are not money in or out; their 0.9 % cost is a cost line. The route's own price impact is not a separate on-chain amount, so it shows inside the price change of that day, not as a cost line.
- **The check:** `start + in/out + price change − costs − end` must be within R$ 0,01. If it is not, `status` is `'mismatch'`, `showCard` is false, and `check.offAssets` names the asset whose end balance the activity does not explain.
- **Rounding:** the check runs on exact values. For display, money in/out and costs are rounded to the cent on their own, and the per-asset price lines are rounded so the box adds up to the cent (the leftover cent goes to the line whose rounding was furthest off).
- **The %** is the price change over the money that was exposed to it (Modified Dietz: a deposit on day k of n counts for the n − k days after it).
- **Tone:** under ±0,1 % is a steady week ("Sua semana foi estável"): the card still shows. In the app the alert still goes every Monday and every 1st, by design: a weekly routine is the point, and with dollars against the real something always moves. The app schedules its alerts by the calendar; the engine's `notify` field (false for a steady week) does not decide it. An empty wallet gets no card.

## Wording rules (enforced by the tests)

- Say what happened, never what to do: no "venda", no "compre na baixa", no "você perdeu".
- Red only on the number, never a red card or an alarm icon (the app's side).
- The lock-screen alert never shows an amount: "Sua semana está pronta. Toque para ver o resumo."
- The share image shows percentages only, never money.
- Costs say "custo total ≈ X, tudo incluído"; the Pix provider is never named.
- Footer, wherever a CoinGecko number shows: "Preços: CoinGecko, podem atrasar. Calculado no seu celular."

Every sentence lives in `src/templates.ts` (Portuguese and English). The fixture tests compare each sentence word for word.

## Privacy

The summary is worked out on the phone from the wallet's own balances and activity, plus public price history. No portfolio is sent anywhere to build it, there is no AI and no per-user cost, and it adds nothing to what our servers keep. The engine has no network, clock, storage or environment access at all; a test checks its source for them.

The live demo reads only public data. The page sends the address in a POST body, so it never sits in a URL (URLs end up in access logs); the server keeps nothing, and its one log line per summary carries counts only (period, number of transactions, time taken), never the address or an amount. The page makes no call other than to its own route: no tracking, no third-party script.

## The fixture wallets

`fixtures/wallets.ts` holds the sample wallets: each one's expected numbers are worked out by hand in its comments.

| Wallet | What it checks |
|---|---|
| `pix-deposit-week` | a Pix deposit is money in, its cost is a line, Bitcoin explains the gain |
| `conversion-week` | dollars converted to SOL: not money in/out, the 0.9 % and the network fee are costs |
| `down-week` | the tone of a down week: says what happened, nothing more |
| `flat-week` | under ±0,1 %: "Sua semana foi estável", no alert |
| `empty-wallet` | no card |
| `unpriced-token` | a token CoinGecko does not list: value shown, no %, out of the sum |
| `month-in-out-gasless` | a month with two deposits, a send without SOL, a Bitcoin send, week by week |
| `deposits-without-cost-record` | a Pix deposit with no cost record and a card top-up: honest notes, no guess |
| `mismatch` | a missing transaction: the numbers cannot add up, so no card |
| `prices-unavailable` | a missing price: no numbers at all |
| `pix-payment-week` | paying a Pix from the balance: the bill is money out, the receipt total is the cost |
| `conversion-to-unpriced-token` | dollars into a token with no price history |

## Repository layout

```
src/engine.ts      buildSummary(): the money math and the sentences
src/templates.ts   every sentence and label, Portuguese and English
src/format.ts      money, %, dates (written by hand: same text on every phone)
src/days.ts        weeks, months, phone-local days
src/coingecko.ts   CoinGecko market chart → daily closes (pure, no fetch)
src/types.ts       input and output types
fixtures/          the sample wallets
test/              node:test suites
scripts/demo.ts    the offline demo
scripts/serve.ts   the live demo on localhost (Node only)
live/              the live demo's server side: Solana reads, classification, CoinGecko, the route
api/summary.ts     the same route as a Vercel function
public/            the live demo page (plain HTML, CSS and JavaScript)
```

## Data attribution

Price data by [CoinGecko](https://www.coingecko.com/en/api). Wherever a CoinGecko number shows, the screen says so: the summary's own footer ("Preços: CoinGecko, podem atrasar." in the live demo; "… Calculado no seu celular." in the app) and the live demo page's footer ("Dados de preço por CoinGecko", linked).

## Rights

© 2026 KLIPBIT LTDA. All rights reserved. This repository is public so the hackathon judges can read and run it; no licence to use, copy or modify the code is granted.
