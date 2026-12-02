/**
 * Sua semana: input and output types.
 *
 * Every amount of money is in the display currency (BRL by default).
 * Every quantity is in token units (1 = one USDC, one SOL, one BTC).
 */

/** A calendar day on the phone, 'YYYY-MM-DD'. The caller converts timestamps with the phone's time zone (see `localDay`). */
export type Day = string;

/** The caller's own key for an asset, e.g. 'USDC' or a mint address. */
export type AssetId = string;

export type Locale = 'pt' | 'en';

export type Currency = 'BRL' | 'USD' | 'EUR';

/**
 * What the asset is, for wording. 'dollar' and 'euro' are the digital dollars and euros
 * (USDC, USDT, EURC...): their price move is the currency move against the display currency.
 */
export type AssetKind = 'bitcoin' | 'sol' | 'dollar' | 'euro' | 'token';

export interface AssetInfo {
  kind: AssetKind;
  /** 'USDC', 'SOL', 'BTC'... shown next to fee quantities. */
  symbol: string;
  /** Display name, required for kind 'token' (e.g. 'Apple'). */
  name?: string;
  /** CoinGecko coin id. No id means no price history: the asset is shown but kept out of the sum. */
  coingeckoId?: string;
}

export interface Amount {
  asset: AssetId;
  /** Token units, never negative. */
  qty: number;
}

/** Costs paid inside a transaction, on top of what it moved. */
export interface Fees {
  /** What this wallet paid the network: the Solana fee (plus any account deposit it paid) or the Bitcoin fee. It leaves the wallet. */
  network?: Amount;
  /** The fee leg of a send made without SOL (0.30 USDC plus any account-setup surcharge). It leaves the wallet. */
  gasless?: Amount;
}

interface ActivityBase {
  /** Any stable id (a transaction signature, a local id). Never shown, never logged. */
  id: string;
  /** The phone-local day it happened. Must fall inside the period. */
  day: Day;
  fees?: Fees;
}

/** Money that came into the wallet from outside. */
export interface MoneyIn extends ActivityBase {
  type: 'in';
  via: 'pix_deposit' | 'card' | 'transfer';
  /** What arrived in the wallet. */
  received: Amount;
  /**
   * Pix deposit record kept on the phone: the reais paid and the all-in cost from the quote,
   * both in the display currency. Give both or neither. Without them the deposit counts at the
   * value that arrived and gets no cost line (never a guess).
   */
  paid?: number;
  cost?: number;
}

/** Money that left the wallet to someone else. */
export interface MoneyOut extends ActivityBase {
  type: 'out';
  via: 'send' | 'pix_payment';
  /**
   * What left the wallet for the recipient. For a Pix payment: everything that left for the
   * payment, our fee leg included (the receipt total is the cost line).
   */
  sent: Amount;
  /** Pix payment receipt: the bill paid and the receipt's total costs, in the display currency. Give both or neither. */
  value?: number;
  cost?: number;
}

/** A conversion between the user's own assets. Not money in or out: only its costs count. */
export interface Conversion extends ActivityBase {
  type: 'conversion';
  /** Everything that left the wallet for the conversion. */
  from: Amount;
  /** Everything that arrived in the wallet. */
  to: Amount;
  /** The conversion fee, paid inside the same transaction. It never passed through the wallet, so it is not part of `from` or `to`. */
  conversionFee?: Amount;
}

export type Activity = MoneyIn | MoneyOut | Conversion;

export type PeriodKind = 'week' | 'month';

export interface Period {
  kind: PeriodKind;
  /** First day, included. */
  start: Day;
  /** Last day, included. */
  end: Day;
}

export interface SummaryInput {
  period: Period;
  currency: Currency;
  locale: Locale;
  assets: Record<AssetId, AssetInfo>;
  /** Quantities held at the start of the first day and at the end of the last day. */
  holdings: {
    start: Record<AssetId, number>;
    end: Record<AssetId, number>;
  };
  /** Every activity of the period. */
  activity: Activity[];
  /**
   * The price at the close of each day, in the display currency, per asset: from the day before
   * `period.start` to `period.end`, both included. `coingecko.dailyCloses` builds this from a
   * CoinGecko market chart.
   */
  prices: Record<AssetId, Record<Day, number>>;
  /** Today's value of assets with no CoinGecko history, from another source. Shown without %, kept out of the sum. */
  unpricedValues?: Record<AssetId, number>;
  /** 'app' (default) or 'web': only the footer differs. */
  surface?: 'app' | 'web';
}

// ---------------------------------------------------------------------------
// Output

export interface Money {
  /** Exact value, unrounded. */
  value: number;
  /** Rounded to the cent for display. The displayed lines add up to the cent (see README, rounding). */
  cents: number;
  /** Formatted for the locale, e.g. '+R$ 23,40'. */
  text: string;
}

export type InOutVia =
  | 'pix_deposit'
  | 'card'
  | 'transfer'
  | 'send'
  | 'pix_payment'
  /** Money moved out of the sum into an asset with no price history (or back). */
  | 'to_unpriced'
  | 'from_unpriced';

export interface InOutLine {
  direction: 'in' | 'out';
  via: InOutVia;
  /** How many activities this line groups. */
  count: number;
  days: Day[];
  label: string;
  /** Signed: money out is negative. */
  amount: Money;
}

export type CostKind = 'pix_deposit' | 'pix_payment' | 'conversion' | 'gasless' | 'network';

export interface CostLine {
  kind: CostKind;
  label: string;
  /** Positive. */
  amount: Money;
  /** Cost over what it was charged on (Pix: over the reais paid; conversion: over the value converted). Null for flat costs. */
  rate: number | null;
}

export interface AssetLine {
  asset: AssetId;
  name: string;
  /** False when the asset has no CoinGecko history: shown with its value only, kept out of the sum and the sentences. */
  priced: boolean;
  /** Value at the end of the period. */
  value: Money | null;
  /** Price change of what was held, in money. */
  change: Money | null;
  /** The asset's own price move over the period (0.05 = +5 %). */
  move: number | null;
  moveText: string | null;
}

export interface WeekBar {
  start: Day;
  end: Day;
  label: string;
  change: Money;
}

export type SentenceSlot = 'card' | 'reasons' | 'month' | 'note';

export interface Sentence {
  slot: SentenceSlot;
  /** Template key, e.g. 'card.inOut.pixOne'. */
  key: string;
  text: string;
}

/** One line of the "how the numbers add up" box. The last line is the end balance; the others add up to it. */
export interface BoxLine {
  label: string;
  cents: number;
  text: string;
}

/** Data for the share image: percentages only, never money. */
export interface ShareCard {
  title: string;
  pct: string;
  period: string;
  assets: { name: string; move: string }[];
}

export interface Notification {
  title: string;
  body: string;
}

export type Tone = 'up' | 'down' | 'flat';

export interface Labels {
  header: string;
  headline: string;
  sheetTitle: string;
  sheetSubtitle: string;
  reasonsTitle: string;
  perAssetTitle: string;
  boxTitle: string;
  costsTitle: string;
  /** Who the costs were paid to; null when there are no costs. */
  costsNote: string | null;
  monthTitle: string | null;
  weeksTitle: string | null;
  footer: string;
}

export interface PeriodInfo extends Period {
  label: string;
}

export interface ReadySummary {
  /** 'mismatch': the numbers do not add up within R$ 0,01, so no card is shown. */
  status: 'ok' | 'mismatch';
  showCard: boolean;
  /** Whether the phone alert should fire (never on a flat period). */
  notify: boolean;
  period: PeriodInfo;
  tone: Tone;
  start: Money;
  end: Money;
  inOutTotal: Money;
  priceChange: Money;
  costsTotal: Money;
  /** Price change over the money that was exposed to it (Modified Dietz). Null when nothing was. */
  pct: number | null;
  pctText: string | null;
  inOut: InOutLine[];
  costs: CostLine[];
  perAsset: AssetLine[];
  /** Month only: the price change week by week. */
  weeks: WeekBar[] | null;
  box: BoxLine[];
  labels: Labels;
  sentences: Sentence[];
  share: ShareCard | null;
  notification: Notification | null;
  check: {
    closes: boolean;
    /** start + in/out + price change − costs − end, exact. */
    diff: number;
    /** Assets whose end quantity does not match the start plus the activity. */
    offAssets: AssetId[];
  };
  closes: boolean;
}

export interface EmptySummary {
  status: 'empty';
  showCard: false;
  notify: false;
  period: PeriodInfo;
}

export interface NoPricesSummary {
  status: 'prices_unavailable';
  showCard: false;
  notify: false;
  period: PeriodInfo;
  message: string;
  missing: { asset: AssetId; day: Day }[];
}

export type Summary = ReadySummary | EmptySummary | NoPricesSummary;
