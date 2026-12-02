/**
 * Sua semana: the summary engine. Pure: no network, no clock, no storage. The same input always
 * gives the same output.
 *
 * The one rule it lives by:  start + money in/out + price change − costs = end.
 *
 * - Every activity becomes "legs": a quantity entering or leaving the wallet at a known value.
 *   Money in and out is valued at the day's price (a Pix deposit at the reais paid, minus its cost);
 *   a conversion is not money in or out, only its fee is a cost.
 * - The price change of each asset is computed directly, day by day: the quantity held at the start
 *   of the day × that day's price move, plus, for what arrived or left that day, the move from the
 *   value it came in at to the day's close. It is never taken as the leftover.
 * - The check then compares the start, the in/out, the price change and the costs with the end
 *   balance the caller gave. If they differ by more than R$ 0,01 (a missing activity row, say),
 *   the summary is a 'mismatch' and no card is shown.
 */
import { addDays, diffDays, eachDay, isDay, weeksOf } from './days.ts';
import {
  capitalize,
  formatDay,
  formatDayNumbers,
  formatMoney,
  formatMonth,
  formatPct,
  formatQty,
  formatRange,
  toCents,
} from './format.ts';
import { TEMPLATES, fill, type AssetRef, type Templates } from './templates.ts';
import type {
  Activity,
  AssetId,
  AssetLine,
  BoxLine,
  CostKind,
  CostLine,
  Day,
  InOutLine,
  InOutVia,
  Labels,
  Money,
  PeriodInfo,
  ReadySummary,
  Sentence,
  ShareCard,
  Summary,
  SummaryInput,
  Tone,
  WeekBar,
} from './types.ts';

/** A move under ±0,1 % counts as steady. */
export const FLAT_THRESHOLD = 0.001;
/** The numbers must add up within R$ 0,01. */
export const CLOSE_TOLERANCE = 0.01;

export class SummaryInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SummaryInputError';
  }
}

interface Leg {
  asset: AssetId;
  day: Day;
  /** Signed quantity: positive arrives, negative leaves. */
  qty: number;
  /** The value it entered (or, negative, left) the wallet at. */
  entry: number;
}

interface Flow {
  direction: 'in' | 'out';
  via: InOutVia;
  day: Day;
  /** Signed. */
  value: number;
  group: string;
  /** For conversions with an asset that has no price history: that asset. */
  other?: AssetId;
}

interface Cost {
  kind: CostKind;
  day: Day;
  value: number;
  /** What the cost was charged on, for its rate. */
  base: number | null;
  group: string;
  asset?: AssetId;
  qty?: number;
}

interface AssetCalc {
  asset: AssetId;
  startValue: number;
  endValue: number;
  endQty: number;
  change: number;
  daily: number[];
  move: number;
  off: number;
}

const IN_ORDER: InOutVia[] = ['pix_deposit', 'card', 'transfer', 'from_unpriced'];
const OUT_ORDER: InOutVia[] = ['send', 'pix_payment', 'to_unpriced'];
const COST_ORDER: CostKind[] = ['pix_deposit', 'pix_payment', 'conversion', 'gasless', 'network'];

export function buildSummary(input: SummaryInput): Summary {
  validate(input);
  const { period, locale, currency, assets } = input;
  const T = TEMPLATES[locale];
  const days = eachDay(period.start, period.end);
  const refDay = addDays(period.start, -1);
  const periodInfo: PeriodInfo = {
    ...period,
    label: period.kind === 'week' ? formatRange(period.start, period.end, locale) : formatMonth(period.start, locale),
  };

  const qtyStart = (a: AssetId) => input.holdings.start[a] ?? 0;
  const qtyEnd = (a: AssetId) => input.holdings.end[a] ?? 0;
  const isPriced = (a: AssetId) => Boolean(assets[a]?.coingeckoId);

  // 1 · Empty wallet: nothing held, nothing happened → no card.
  const held = new Set(Object.keys(assets).filter((a) => qtyStart(a) > 0 || qtyEnd(a) > 0));
  if (held.size === 0 && input.activity.length === 0) {
    return { status: 'empty', showCard: false, notify: false, period: periodInfo };
  }

  // 2 · Which assets count, and are all their prices there?
  const moved = new Set<AssetId>();
  for (const act of input.activity) for (const a of assetsMoved(act)) moved.add(a);
  const relevant = [...new Set([...held, ...moved])];
  const priced = relevant.filter(isPriced);
  const unpriced = relevant.filter((a) => !isPriced(a));

  const hasPrice = (a: AssetId, d: Day) => {
    const p = input.prices[a]?.[d];
    return typeof p === 'number' && Number.isFinite(p) && p > 0;
  };
  const missing: { asset: AssetId; day: Day }[] = [];
  for (const a of priced) for (const d of [refDay, ...days]) if (!hasPrice(a, d)) missing.push({ asset: a, day: d });
  for (const act of input.activity) {
    if (act.type === 'conversion' && act.conversionFee && isPriced(act.conversionFee.asset)) {
      const a = act.conversionFee.asset;
      if (!hasPrice(a, act.day) && !missing.some((m) => m.asset === a && m.day === act.day)) {
        missing.push({ asset: a, day: act.day });
      }
    }
  }
  if (missing.length > 0) {
    return {
      status: 'prices_unavailable',
      showCard: false,
      notify: false,
      period: periodInfo,
      message: T.pricesUnavailable,
      missing,
    };
  }
  const price = (a: AssetId, d: Day): number => input.prices[a]![d]!;

  // 3 · Activities → legs (what entered or left, at what value), money in/out, costs.
  const legs: Leg[] = [];
  const flows: Flow[] = [];
  const costs: Cost[] = [];
  let pixNoRecord = 0;
  let card = false;

  for (const act of input.activity) {
    const day = act.day;
    // A fee-only row (a failed transaction, an account closed: nothing moved) carries just its costs.
    if (act.type === 'in') {
      const { asset, qty } = act.received;
      if (isPriced(asset) && qty > 0) {
        if (act.paid !== undefined && act.cost !== undefined) {
          legs.push({ asset, day, qty, entry: act.paid - act.cost });
          flows.push({ direction: 'in', via: 'pix_deposit', day, value: act.paid, group: 'in:pix_deposit' });
          costs.push({ kind: 'pix_deposit', day, value: act.cost, base: act.paid, group: 'pix_deposit' });
        } else {
          const value = qty * price(asset, day);
          legs.push({ asset, day, qty, entry: value });
          flows.push({ direction: 'in', via: act.via, day, value, group: `in:${act.via}` });
          if (act.via === 'pix_deposit') pixNoRecord += 1;
          if (act.via === 'card') card = true;
        }
      }
    } else if (act.type === 'out') {
      const { asset, qty } = act.sent;
      if (isPriced(asset) && qty > 0) {
        if (act.value !== undefined && act.cost !== undefined) {
          legs.push({ asset, day, qty: -qty, entry: -(act.value + act.cost) });
          flows.push({ direction: 'out', via: 'pix_payment', day, value: -act.value, group: 'out:pix_payment' });
          costs.push({ kind: 'pix_payment', day, value: act.cost, base: act.value, group: 'pix_payment' });
        } else {
          const value = qty * price(asset, day);
          legs.push({ asset, day, qty: -qty, entry: -value });
          flows.push({ direction: 'out', via: act.via, day, value: -value, group: `out:${act.via}` });
        }
      }
    } else {
      const { from, to, conversionFee: fee } = act;
      const fromPriced = isPriced(from.asset);
      const toPriced = isPriced(to.asset);
      const feeValue = fee && fee.qty > 0 && isPriced(fee.asset) ? fee.qty * price(fee.asset, day) : 0;
      let base: number | null = null;
      if (fromPriced && toPriced) {
        const given = from.qty * price(from.asset, day);
        legs.push({ asset: from.asset, day, qty: -from.qty, entry: -given });
        legs.push({ asset: to.asset, day, qty: to.qty, entry: given - feeValue });
        base = given;
      } else if (fromPriced) {
        const given = from.qty * price(from.asset, day);
        legs.push({ asset: from.asset, day, qty: -from.qty, entry: -given });
        flows.push({
          direction: 'out',
          via: 'to_unpriced',
          day,
          value: -(given - feeValue),
          group: `out:to_unpriced:${to.asset}`,
          other: to.asset,
        });
        base = given;
      } else if (toPriced) {
        const got = to.qty * price(to.asset, day);
        legs.push({ asset: to.asset, day, qty: to.qty, entry: got });
        flows.push({
          direction: 'in',
          via: 'from_unpriced',
          day,
          value: got + feeValue,
          group: `in:from_unpriced:${from.asset}`,
          other: from.asset,
        });
        base = got + feeValue;
      }
      if (feeValue > 0 && base !== null) {
        costs.push({ kind: 'conversion', day, value: feeValue, base, group: `conversion:${to.asset}`, asset: to.asset });
      }
    }

    const network = act.fees?.network;
    if (network && network.qty > 0 && isPriced(network.asset)) {
      const value = network.qty * price(network.asset, day);
      legs.push({ asset: network.asset, day, qty: -network.qty, entry: -value });
      const chain = assets[network.asset]!.kind;
      costs.push({ kind: 'network', day, value, base: null, group: `network:${chain}`, asset: network.asset });
    }
    const gasless = act.fees?.gasless;
    if (gasless && gasless.qty > 0 && isPriced(gasless.asset)) {
      const value = gasless.qty * price(gasless.asset, day);
      legs.push({ asset: gasless.asset, day, qty: -gasless.qty, entry: -value });
      costs.push({
        kind: 'gasless',
        day,
        value,
        base: null,
        group: `gasless:${gasless.asset}`,
        asset: gasless.asset,
        qty: gasless.qty,
      });
    }
  }

  // 4 · Price change per asset, day by day.
  const calcs: AssetCalc[] = priced.map((asset) => {
    const own = legs.filter((l) => l.asset === asset);
    let q = qtyStart(asset);
    let prev = price(asset, refDay);
    const daily = days.map((d) => {
      const p = price(asset, d);
      let change = q * (p - prev);
      for (const leg of own) {
        if (leg.day !== d) continue;
        change += leg.qty * p - leg.entry;
        q += leg.qty;
      }
      prev = p;
      return change;
    });
    const pRef = price(asset, refDay);
    const pEnd = price(asset, period.end);
    return {
      asset,
      startValue: qtyStart(asset) * pRef,
      endValue: qtyEnd(asset) * pEnd,
      endQty: qtyEnd(asset),
      change: sum(daily),
      daily,
      move: pEnd / pRef - 1,
      off: (qtyEnd(asset) - q) * pEnd,
    };
  });

  // 5 · The check.
  const startTotal = sum(calcs.map((c) => c.startValue));
  const endTotal = sum(calcs.map((c) => c.endValue));
  const priceTotal = sum(calcs.map((c) => c.change));
  const inOutTotal = sum(flows.map((f) => f.value));
  const costTotal = sum(costs.map((c) => c.value));
  const diff = startTotal + inOutTotal + priceTotal - costTotal - endTotal;
  const closes = Math.abs(diff) <= CLOSE_TOLERANCE + 1e-9;
  const offAssets = calcs.filter((c) => Math.abs(c.off) > 0.005).map((c) => c.asset);

  // 6 · Return over the money that was exposed to price changes (Modified Dietz): a flow on day k
  // of n counts for the (n − k) days after it.
  const n = days.length;
  let exposed = startTotal;
  for (const leg of legs) exposed += (leg.entry * (n - (diffDays(period.start, leg.day) + 1))) / n;
  const pct = exposed >= 0.01 ? priceTotal / exposed : null;

  // 7 · Lines, rounded to the cent so the box adds up exactly.
  const money = (value: number, cents: number, sign = false): Money => ({
    value,
    cents,
    text: formatMoney(cents, locale, currency, { sign }),
  });

  const flowGroups = groupBy(flows, (f) => f.group);
  const inOutLines: InOutLine[] = [...flowGroups.values()]
    .sort((a, b) => flowRank(a[0]!) - flowRank(b[0]!) || (a[0]!.day < b[0]!.day ? -1 : 1))
    .map((group) => {
      const first = group[0]!;
      const value = sum(group.map((f) => f.value));
      const cents = toCents(value);
      const many = group.length > 1;
      const template = (many ? T.inOut.many : T.inOut.one)[first.via];
      const bare = first.other ? refOf(first.other).bare : '';
      return {
        direction: first.direction,
        via: first.via,
        count: group.length,
        days: group.map((f) => f.day),
        label: fill(template, many ? { bare } : { bare, day: formatDay(first.day, locale) }),
        amount: money(value, cents, true),
      };
    });

  const costGroups = groupBy(costs, (c) => c.group);
  const costLines: CostLine[] = [...costGroups.values()]
    .sort((a, b) => COST_ORDER.indexOf(a[0]!.kind) - COST_ORDER.indexOf(b[0]!.kind))
    .map((group) => {
      const first = group[0]!;
      const value = sum(group.map((c) => c.value));
      const bases = group.map((c) => c.base);
      const baseTotal = bases.every((b) => b !== null) ? sum(bases as number[]) : null;
      const rate = baseTotal !== null && baseTotal > 0 ? value / baseTotal : null;
      return { kind: first.kind, label: costLabel(first, group, rate), amount: money(value, toCents(value)), rate };
    });

  const startC = toCents(startTotal);
  const endC = toCents(endTotal);
  const inOutC = sum(inOutLines.map((l) => l.amount.cents));
  const costC = sum(costLines.map((l) => l.amount.cents));
  const priceC = closes ? endC - startC - inOutC + costC : toCents(priceTotal);

  const ordered = [...calcs].sort(
    (a, b) => Math.abs(b.change) - Math.abs(a.change) || b.endValue - a.endValue || (a.asset < b.asset ? -1 : 1),
  );
  const changeC = closes ? allocate(ordered.map((c) => c.change), priceC) : ordered.map((c) => toCents(c.change));

  const names = new Map<AssetId, string>();
  for (const a of [...ordered.map((c) => c.asset), ...unpriced]) names.set(a, rowName(a));
  const counts = new Map<string, number>();
  for (const name of names.values()) counts.set(name, (counts.get(name) ?? 0) + 1);
  for (const [a, name] of names) if ((counts.get(name) ?? 0) > 1) names.set(a, `${name} · ${assets[a]!.symbol}`);

  const pricedLines: AssetLine[] = ordered.map((c, i) => ({
    asset: c.asset,
    name: names.get(c.asset)!,
    priced: true,
    value: money(c.endValue, toCents(c.endValue)),
    change: money(c.change, changeC[i]!, true),
    move: c.move,
    moveText: formatPct(c.move, locale, 1, { sign: true }),
  }));
  const unpricedLines: AssetLine[] = unpriced
    .filter((a) => qtyEnd(a) > 0)
    .map((a) => {
      const v = input.unpricedValues?.[a];
      return {
        asset: a,
        name: names.get(a)!,
        priced: false,
        value: v === undefined ? null : money(v, toCents(v)),
        change: null,
        move: null,
        moveText: null,
      };
    });
  const perAsset = [...pricedLines, ...unpricedLines];

  let weeks: WeekBar[] | null = null;
  if (period.kind === 'month') {
    const buckets = weeksOf(period);
    const exact = buckets.map((b) => {
      const from = diffDays(period.start, b.start);
      const to = diffDays(period.start, b.end);
      return sum(calcs.map((c) => sum(c.daily.slice(from, to + 1))));
    });
    const cents = closes ? allocate(exact, priceC) : exact.map(toCents);
    weeks = buckets.map((b, i) => ({
      start: b.start,
      end: b.end,
      label: formatDayNumbers(b.start, b.end),
      change: money(exact[i]!, cents[i]!, true),
    }));
  }

  // 8 · Tone.
  let tone: Tone;
  if (pct !== null) tone = Math.abs(pct) < FLAT_THRESHOLD ? 'flat' : pct > 0 ? 'up' : 'down';
  else tone = priceC === 0 ? 'flat' : priceC > 0 ? 'up' : 'down';

  // 9 · Sentences.
  const isWeek = period.kind === 'week';
  const curName = T.assets.currencyName[currency];
  const pctAbs = (m: number) => formatPct(Math.abs(m), locale, 1);
  const isFlat = (m: number) => Math.abs(m) < FLAT_THRESHOLD;
  const dir = tone === 'up' ? 1 : tone === 'down' ? -1 : 0;

  // Digital dollars and euros: their move is the currency's move against the display currency.
  // A dollar in a USD wallet (or a euro in a EUR wallet) has no such move and is left out.
  const isCurrencyKind = (a: AssetId) => {
    const k = assets[a]!.kind;
    return k === 'dollar' || k === 'euro';
  };
  const ownCurrency = (a: AssetId) => {
    const k = assets[a]!.kind;
    return (k === 'dollar' && currency === 'USD') || (k === 'euro' && currency === 'EUR');
  };
  const currencyGroups = (['dollar', 'euro'] as const)
    .map((kind) => {
      const lines = pricedLines.filter((l) => assets[l.asset]!.kind === kind && !ownCurrency(l.asset));
      if (lines.length === 0) return null;
      const calcOf = (l: AssetLine) => calcs.find((c) => c.asset === l.asset)!;
      const primary = [...lines].sort(
        (a, b) => calcOf(b).endValue - calcOf(a).endValue || calcOf(b).startValue - calcOf(a).startValue,
      )[0]!;
      return {
        kind,
        assets: lines.map((l) => l.asset),
        cents: sum(lines.map((l) => l.change!.cents)),
        value: sum(lines.map((l) => calcOf(l).endValue + calcOf(l).startValue)),
        move: primary.move!,
      };
    })
    .filter((g) => g !== null);
  const primaryCurrency = [...currencyGroups].sort((a, b) => b.value - a.value)[0] ?? null;
  const currencyRef = (kind: 'dollar' | 'euro') => T.assets.currency[kind];

  const sentences: Sentence[] = [];
  const say = (slot: Sentence['slot'], key: string, template: string, vars: Record<string, string | number> = {}) =>
    sentences.push({ slot, key, text: fill(template, vars) });

  // Card, sentence 1: what pulled the balance.
  const candidates = pricedLines.filter((l) => !ownCurrency(l.asset) && Math.sign(l.change!.cents) === dir && dir !== 0);
  const top = candidates[0] ?? null;
  if (top) {
    const r = refOf(top.asset);
    const moveOk = !isFlat(top.move!) && Math.sign(top.move!) === dir;
    const currencyKind = isCurrencyKind(top.asset);
    const inPeriod = isWeek ? T.period.inWeek : T.period.inMonth;
    const move = pctAbs(top.move!);
    if (dir > 0) {
      if (moveOk && currencyKind) say('card', 'card.upCurrency', T.card.upCurrency, { assetBy: r.assetBy, asset: r.asset, move, cur: curName });
      else if (moveOk) say('card', 'card.upMover', T.card.upMover, { assetBy: r.assetBy, asset: r.asset, move });
      else say('card', 'card.upPlain', T.card.upPlain, { assetBy: r.assetBy, asset: r.asset });
    } else {
      if (moveOk && currencyKind) say('card', 'card.downCurrency', T.card.downCurrency, { Asset: r.Asset, move, cur: curName, inPeriod });
      else if (moveOk) say('card', 'card.downMover', T.card.downMover, { Asset: r.Asset, move, inPeriod });
      else say('card', 'card.downPlain', T.card.downPlain, { assetFrom: r.assetFrom, asset: r.asset });
    }
  }

  // Card, sentence 2: money in/out is not a gain; otherwise how the digital dollars did.
  const hasIn = flows.some((f) => f.direction === 'in');
  const hasOut = flows.some((f) => f.direction === 'out');
  const compact = (cents: number) => formatMoney(cents, locale, currency, { compact: true });
  if (hasIn || hasOut) {
    const inC = sum(inOutLines.filter((l) => l.direction === 'in').map((l) => l.amount.cents));
    const outC = sum(inOutLines.filter((l) => l.direction === 'out').map((l) => l.amount.cents));
    if (flows.length === 1 && flows[0]!.via === 'pix_deposit') {
      say('card', 'card.pixDepositOne', T.card.pixDepositOne, { amount: compact(inC) });
    } else if (hasIn && !hasOut) {
      say('card', 'card.inOnly', T.card.inOnly, { amount: compact(inC) });
    } else if (hasOut && !hasIn) {
      say('card', 'card.outOnly', T.card.outOnly, { amount: compact(-outC) });
    } else {
      say('card', 'card.inAndOut', T.card.inAndOut);
    }
  } else if (tone !== 'flat' && primaryCurrency && !(top && primaryCurrency.assets.includes(top.asset))) {
    const c = currencyRef(primaryCurrency.kind);
    const m = primaryCurrency.move;
    if (isFlat(m)) say('card', 'card.currencyFlat', T.card.currencyFlat, { Holdings: c.Holdings });
    else if (m > 0) say('card', 'card.currencyUp', T.card.currencyUp, { Holdings: c.Holdings, move: pctAbs(m), cur: curName });
    else say('card', 'card.currencyDown', T.card.currencyDown, { Holdings: c.Holdings, move: pctAbs(m), cur: curName });
  }

  // Reasons: the asset that moved the money most, then the digital dollars and euros.
  const movers = pricedLines.filter((l) => !isCurrencyKind(l.asset));
  const lead = (dir !== 0 ? movers.find((l) => Math.sign(l.change!.cents) === dir) : undefined) ?? movers[0] ?? null;
  const ofPeriod = isWeek ? T.period.ofWeek : T.period.ofMonth;
  if (lead) {
    const r = refOf(lead.asset);
    const m = lead.move!;
    const move = pctAbs(m);
    const share = priceC !== 0 ? lead.change!.cents / priceC : 0;
    const withShare = dir !== 0 && Math.sign(lead.change!.cents) === dir && Math.sign(m) === dir && !isFlat(m);
    const vars = { Asset: r.Asset, move, ofPeriod };
    if (isFlat(m)) say('reasons', 'reasons.steadyAsset', T.reasons.steadyAsset, { Asset: r.Asset });
    else if (withShare && dir > 0 && share >= 0.995) say('reasons', 'reasons.upAll', T.reasons.upAll, vars);
    else if (withShare && dir > 0 && share >= 0.9) say('reasons', 'reasons.upAlmostAll', T.reasons.upAlmostAll, vars);
    else if (withShare && dir > 0 && share >= 0.5) say('reasons', 'reasons.upMost', T.reasons.upMost, vars);
    else if (withShare && dir < 0 && share >= 0.995) say('reasons', 'reasons.downAll', T.reasons.downAll, vars);
    else if (withShare && dir < 0 && share >= 0.9) say('reasons', 'reasons.downAlmostAll', T.reasons.downAlmostAll, vars);
    else if (withShare && dir < 0 && share >= 0.5) say('reasons', 'reasons.downMost', T.reasons.downMost, vars);
    else if (m > 0) say('reasons', 'reasons.up', T.reasons.up, vars);
    else say('reasons', 'reasons.down', T.reasons.down, vars);
  }
  for (const g of currencyGroups) {
    const c = currencyRef(g.kind);
    const m = g.move;
    const vars = { Name: c.Name, Holdings: c.Holdings, holdings: c.holdings, move: pctAbs(m), cur: curName };
    if (isFlat(m)) say('reasons', 'reasons.currencyFlat', T.reasons.currencyFlat, vars);
    else if (m > 0 && g.cents > 0) {
      say('reasons', 'reasons.currencyUp', T.reasons.currencyUp, { ...vars, amount: formatMoney(g.cents, locale, currency) });
    } else if (m > 0) say('reasons', 'reasons.currencyUpShort', T.reasons.currencyUpShort, vars);
    else if (g.cents < 0) {
      say('reasons', 'reasons.currencyDown', T.reasons.currencyDown, { ...vars, amount: formatMoney(-g.cents, locale, currency) });
    } else say('reasons', 'reasons.currencyDownShort', T.reasons.currencyDownShort, vars);
  }
  if (!sentences.some((s) => s.slot === 'reasons')) say('reasons', 'reasons.steady', T.reasons.steady);

  // The month in one sentence, then how the weeks went.
  if (period.kind === 'month' && weeks) {
    const Month = capitalize(formatMonth(period.start, locale));
    const clauses: string[] = [];
    if (lead) {
      const r = refOf(lead.asset);
      const m = lead.move!;
      if (isFlat(m)) clauses.push(fill(T.month.moverFlat, { asset: r.asset }));
      else clauses.push(fill(m > 0 ? T.month.moverUp : T.month.moverDown, { asset: r.asset, move: pctAbs(m) }));
    }
    if (primaryCurrency) {
      const c = currencyRef(primaryCurrency.kind);
      const m = primaryCurrency.move;
      if (isFlat(m)) clauses.push(fill(T.month.currencyFlat, { name: c.name, cur: curName }));
      else clauses.push(fill(m > 0 ? T.month.currencyUp : T.month.currencyDown, { name: c.name, move: pctAbs(m), cur: curName }));
    }
    if (clauses.length > 0) {
      say('month', `month.${tone}`, T.month[tone], { Month, clauses: clauses.join(T.month.and) });
    } else {
      const bare = tone === 'up' ? T.month.upBare : tone === 'down' ? T.month.downBare : T.month.flatBare;
      say('month', `month.${tone}Bare`, bare, { Month });
    }
    const counted = weeks.map((w) => (tone === 'down' ? w.change.cents > 0 : w.change.cents < 0));
    const count = counted.filter(Boolean).length;
    const ord = T.month.ordinals[counted.indexOf(true)] ?? String(counted.indexOf(true) + 1);
    if (tone === 'down') {
      if (count === 0) say('month', 'month.noneUp', T.month.noneUp);
      else if (count === 1) say('month', 'month.oneUp', T.month.oneUp, { ord });
      else say('month', 'month.someUp', T.month.someUp, { count, total: weeks.length });
    } else {
      if (count === 0) say('month', 'month.noneDown', T.month.noneDown);
      else if (count === 1) say('month', 'month.oneDown', T.month.oneDown, { ord });
      else say('month', 'month.someDown', T.month.someDown, { count, total: weeks.length });
    }
  }

  // Notes: what the numbers cannot show.
  if (pixNoRecord === 1) say('note', 'notes.pixNoRecordOne', T.notes.pixNoRecordOne);
  if (pixNoRecord > 1) say('note', 'notes.pixNoRecordMany', T.notes.pixNoRecordMany, { count: pixNoRecord });
  if (card) say('note', 'notes.card', T.notes.card);
  for (const line of unpricedLines) say('note', 'notes.unpriced', T.notes.unpriced, { Asset: refOf(line.asset).Asset });

  // 10 · Labels, the box, the share image, the alert.
  const rangeLabel = formatRange(period.start, period.end, locale);
  const monthLabel = formatMonth(period.start, locale);
  const headline =
    tone === 'up'
      ? fill(T.labels.headlineUp, { amount: formatMoney(priceC, locale, currency) })
      : tone === 'down'
        ? fill(T.labels.headlineDown, { amount: formatMoney(-priceC, locale, currency) })
        : isWeek
          ? T.labels.headlineFlatWeek
          : T.labels.headlineFlatMonth;
  const labels: Labels = {
    header: isWeek ? fill(T.labels.headerWeek, { range: rangeLabel }) : fill(T.labels.headerMonth, { month: monthLabel }),
    headline,
    sheetTitle: isWeek ? T.labels.sheetTitleWeek : T.labels.sheetTitleMonth,
    sheetSubtitle: fill(T.labels.sheetSubtitle, { period: isWeek ? rangeLabel : capitalize(monthLabel) }),
    reasonsTitle: T.labels.reasonsTitle,
    perAssetTitle: T.labels.perAssetTitle,
    boxTitle: T.labels.boxTitle,
    costsTitle: isWeek ? T.labels.costsTitleWeek : T.labels.costsTitleMonth,
    costsNote: costsNote(T, costLines),
    monthTitle: isWeek ? null : T.labels.monthTitle,
    weeksTitle: isWeek ? null : T.labels.weeksTitle,
    footer: input.surface === 'web' ? T.labels.footerWeb : T.labels.footerApp,
  };

  const boxLine = (label: string, cents: number, sign: boolean): BoxLine => ({
    label,
    cents,
    text: formatMoney(cents, locale, currency, { sign }),
  });
  const box: BoxLine[] = [
    boxLine(fill(T.box.start, { day: formatDay(period.start, locale) }), startC, false),
    ...inOutLines.map((l) => boxLine(l.label, l.amount.cents, true)),
    boxLine(T.box.price, priceC, true),
    ...(costLines.length > 0 ? [boxLine(T.box.costs, -costC, true)] : []),
    boxLine(fill(T.box.end, { day: formatDay(period.end, locale) }), endC, false),
  ];

  const pctText = pct === null ? null : formatPct(pct, locale, 1, { sign: true });
  const share: ShareCard | null =
    pctText === null
      ? null
      : {
          title: isWeek ? T.share.titleWeek : T.share.titleMonth,
          pct: pctText,
          period: isWeek ? rangeLabel : capitalize(monthLabel),
          assets: pricedLines
            .filter((l) => !ownCurrency(l.asset) && l.value!.cents > 0)
            .sort((a, b) => b.move! - a.move!)
            .slice(0, 4)
            .map((l) => ({ name: shareName(l.asset), move: l.moveText! })),
        };

  const notify = closes && tone !== 'flat';
  const summary: ReadySummary = {
    status: closes ? 'ok' : 'mismatch',
    showCard: closes,
    notify,
    period: periodInfo,
    tone,
    start: money(startTotal, startC),
    end: money(endTotal, endC),
    inOutTotal: money(inOutTotal, inOutC, true),
    priceChange: money(priceTotal, priceC, true),
    costsTotal: money(costTotal, costC),
    pct,
    pctText,
    inOut: inOutLines,
    costs: costLines,
    perAsset,
    weeks,
    box,
    labels,
    sentences,
    share,
    notification: notify
      ? { title: isWeek ? T.notification.titleWeek : T.notification.titleMonth, body: T.notification.body }
      : null,
    check: { closes, diff, offAssets },
    closes,
  };
  return summary;

  // -- helpers that read the input ------------------------------------------------------------

  function refOf(asset: AssetId): AssetRef {
    const info = assets[asset]!;
    const r = T.assets.refs[info.kind];
    const name = info.name ?? info.symbol;
    return {
      Asset: fill(r.Asset, { name }),
      asset: fill(r.asset, { name }),
      assetBy: fill(r.assetBy, { name }),
      assetFrom: fill(r.assetFrom, { name }),
      bare: fill(r.bare, { name }),
    };
  }

  function rowName(asset: AssetId): string {
    const info = assets[asset]!;
    return fill(T.assets.rowName[info.kind], { name: info.name ?? info.symbol });
  }

  function shareName(asset: AssetId): string {
    const info = assets[asset]!;
    return fill(T.assets.shareName[info.kind], { name: info.name ?? info.symbol });
  }

  function costLabel(first: Cost, group: Cost[], rate: number | null): string {
    const many = group.length > 1;
    if (first.kind === 'network') {
      return assets[first.asset!]!.kind === 'bitcoin' ? T.costs.networkBtc : T.costs.networkSol;
    }
    const template = (many ? T.costs.many : T.costs.one)[first.kind];
    if (first.kind === 'gasless') {
      const qty = sum(group.map((c) => c.qty ?? 0));
      return fill(template, { qty: formatQty(qty, assets[first.asset!]!.symbol, locale) });
    }
    if (first.kind === 'conversion') {
      return fill(template, { bare: refOf(first.asset!).bare, rate: formatPct(rate ?? 0, locale, 1) });
    }
    return fill(template, { rate: formatPct(rate ?? 0, locale, 2) });
  }
}

/** Who the period's costs were paid to, for the line under the costs. */
function costsNote(T: Templates, lines: CostLine[]): string | null {
  if (lines.length === 0) return null;
  const kinds = new Set(lines.map((l) => l.kind));
  const parties: string[] = [];
  if ([...kinds].some((k) => k !== 'network')) parties.push(T.costs.partyKlipbit);
  if (kinds.has('pix_deposit') || kinds.has('pix_payment')) parties.push(T.costs.partyProvider);
  if (kinds.has('network')) parties.push(T.costs.partyNetwork);
  const joined =
    parties.length === 1 ? parties[0]! : `${parties.slice(0, -1).join(', ')}${T.costs.and}${parties[parties.length - 1]}`;
  return fill(T.costs.note, { parties: joined });
}

function flowRank(f: Flow): number {
  return f.direction === 'in' ? IN_ORDER.indexOf(f.via) : 10 + OUT_ORDER.indexOf(f.via);
}

function assetsMoved(act: Activity): AssetId[] {
  const out: AssetId[] = [];
  if (act.type === 'in') out.push(act.received.asset);
  else if (act.type === 'out') out.push(act.sent.asset);
  else out.push(act.from.asset, act.to.asset);
  if (act.fees?.network) out.push(act.fees.network.asset);
  if (act.fees?.gasless) out.push(act.fees.gasless.asset);
  return out;
}

function sum(values: number[]): number {
  let total = 0;
  for (const v of values) total += v;
  return total;
}

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const list = map.get(k);
    if (list) list.push(item);
    else map.set(k, [item]);
  }
  return map;
}

/**
 * Round each value to the cent so the rounded values add up to `target` cents. Each line starts at
 * its own rounding; the leftover cents go, one at a time, to the line whose rounding is furthest off
 * in that direction (ties: the earlier line). Used only when the numbers close, so the leftover is
 * a few cents at most.
 */
export function allocate(values: number[], target: number): number[] {
  const out = values.map(toCents);
  let rest = target - sum(out);
  if (values.length === 0 || Math.abs(rest) > values.length * 2 + 2) return out;
  while (rest !== 0) {
    const step = rest > 0 ? 1 : -1;
    let best = 0;
    let bestScore = -Infinity;
    values.forEach((v, i) => {
      const score = (v * 100 - out[i]!) * step;
      if (score > bestScore + 1e-9) {
        best = i;
        bestScore = score;
      }
    });
    out[best]! += step;
    rest -= step;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Input checks: a bad row is a bug in the caller, so it fails loudly instead of showing wrong money.

function validate(input: SummaryInput): void {
  const fail = (msg: string): never => {
    throw new SummaryInputError(msg);
  };
  const { period, assets } = input;
  if (period.kind !== 'week' && period.kind !== 'month') fail(`period.kind must be 'week' or 'month'`);
  if (!isDay(period.start) || !isDay(period.end)) fail('period.start and period.end must be YYYY-MM-DD days');
  if (period.start > period.end) fail('period.start is after period.end');
  if (!['BRL', 'USD', 'EUR'].includes(input.currency)) fail(`Unsupported currency: ${input.currency}`);
  if (input.locale !== 'pt' && input.locale !== 'en') fail(`Unsupported locale: ${input.locale}`);

  for (const [id, info] of Object.entries(assets)) {
    if (!['bitcoin', 'sol', 'dollar', 'euro', 'token'].includes(info.kind)) fail(`Asset ${id}: unknown kind ${info.kind}`);
    if (!info.symbol) fail(`Asset ${id}: symbol is required`);
    if (info.kind === 'token' && !info.name) fail(`Asset ${id}: a token needs a name`);
  }
  const known = (a: AssetId, where: string) => {
    if (!assets[a]) fail(`${where}: unknown asset ${a}`);
  };
  const qty = (q: number, where: string) => {
    if (typeof q !== 'number' || !Number.isFinite(q) || q < 0) fail(`${where}: quantity must be a number ≥ 0`);
  };
  const amount = (a: { asset: AssetId; qty: number }, where: string) => {
    known(a.asset, where);
    qty(a.qty, where);
  };
  const money = (v: number | undefined, where: string) => {
    if (v !== undefined && (typeof v !== 'number' || !Number.isFinite(v) || v < 0)) fail(`${where}: must be a number ≥ 0`);
  };
  for (const side of ['start', 'end'] as const) {
    for (const [a, q] of Object.entries(input.holdings[side])) {
      known(a, `holdings.${side}`);
      qty(q, `holdings.${side}.${a}`);
    }
  }
  for (const act of input.activity) {
    const where = `activity ${act.id}`;
    if (!isDay(act.day)) fail(`${where}: day must be YYYY-MM-DD`);
    if (act.day < period.start || act.day > period.end) fail(`${where}: day ${act.day} is outside the period`);
    if (act.type === 'in') {
      amount(act.received, where);
      if ((act.paid === undefined) !== (act.cost === undefined)) fail(`${where}: give paid and cost together`);
      if (act.paid !== undefined && act.via !== 'pix_deposit') fail(`${where}: paid/cost are for Pix deposits only`);
      money(act.paid, `${where}.paid`);
      money(act.cost, `${where}.cost`);
      if (act.paid !== undefined && act.cost !== undefined && act.cost > act.paid) fail(`${where}: cost is above paid`);
    } else if (act.type === 'out') {
      amount(act.sent, where);
      if ((act.value === undefined) !== (act.cost === undefined)) fail(`${where}: give value and cost together`);
      if (act.value !== undefined && act.via !== 'pix_payment') fail(`${where}: value/cost are for Pix payments only`);
      money(act.value, `${where}.value`);
      money(act.cost, `${where}.cost`);
    } else if (act.type === 'conversion') {
      amount(act.from, where);
      amount(act.to, where);
      if (act.from.asset === act.to.asset) fail(`${where}: a conversion needs two different assets`);
      if (act.conversionFee) amount(act.conversionFee, `${where}.conversionFee`);
    } else {
      fail(`${where}: unknown activity type`);
    }
    if (act.fees?.network) {
      amount(act.fees.network, `${where}.fees.network`);
      const k = assets[act.fees.network.asset]!.kind;
      if (k !== 'sol' && k !== 'bitcoin') fail(`${where}: the network fee is paid in SOL or BTC`);
    }
    if (act.fees?.gasless) amount(act.fees.gasless, `${where}.fees.gasless`);
  }
}
