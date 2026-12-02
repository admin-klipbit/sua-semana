import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { FIXTURES, type Expected, type Fixture } from '../fixtures/wallets.ts';
import { buildSummary, SummaryInputError } from '../src/engine.ts';
import type { ReadySummary, Summary, SummaryInput } from '../src/types.ts';

const ready = (s: Summary): ReadySummary => {
  assert.ok(s.status === 'ok' || s.status === 'mismatch', `expected a ready summary, got ${s.status}`);
  return s as ReadySummary;
};
const texts = (s: ReadySummary, slot: string) => s.sentences.filter((x) => x.slot === slot).map((x) => x.text);

function checkExpected(summary: Summary, exp: Partial<Expected>): void {
  if (exp.status) assert.equal(summary.status, exp.status);
  if (summary.status === 'empty') {
    assert.equal(summary.showCard, false);
    assert.equal(summary.notify, false);
    return;
  }
  if (summary.status === 'prices_unavailable') {
    if (exp.message !== undefined) assert.equal(summary.message, exp.message);
    if (exp.missing) assert.deepEqual(summary.missing, exp.missing);
    assert.equal(summary.showCard, false);
    assert.equal(summary.notify, false);
    // No numbers at all: the object carries none.
    assert.equal(Object.keys(summary).sort().join(), 'message,missing,notify,period,showCard,status');
    return;
  }
  const s = summary;
  if (exp.tone) assert.equal(s.tone, exp.tone);
  if (exp.pctText !== undefined) assert.equal(s.pctText, exp.pctText);
  if (exp.header) assert.equal(s.labels.header, exp.header);
  if (exp.headline) assert.equal(s.labels.headline, exp.headline);
  if (exp.card) assert.deepEqual(texts(s, 'card'), exp.card);
  if (exp.reasons) assert.deepEqual(texts(s, 'reasons'), exp.reasons);
  if (exp.month) assert.deepEqual(texts(s, 'month'), exp.month);
  if (exp.notes) assert.deepEqual(texts(s, 'note'), exp.notes);
  if (exp.box) assert.deepEqual(s.box.map((l) => [l.label, l.text]), exp.box);
  if (exp.costs) assert.deepEqual(s.costs.map((l) => [l.label, l.amount.text]), exp.costs);
  if (exp.costsNote !== undefined) assert.equal(s.labels.costsNote, exp.costsNote);
  if (exp.perAsset) {
    assert.deepEqual(
      s.perAsset.map((a) => [a.name, a.value?.text ?? null, a.change?.text ?? null, a.moveText]),
      exp.perAsset,
    );
  }
  if (exp.weeks) assert.deepEqual(s.weeks?.map((w) => [w.label, w.change.text]), exp.weeks);
  if (exp.share !== undefined) assert.deepEqual(s.share, exp.share);
  if (exp.notify !== undefined) assert.equal(s.notify, exp.notify);
  if (exp.offAssets) assert.deepEqual(s.check.offAssets, exp.offAssets);
}

function inLocale(input: SummaryInput, locale: 'pt' | 'en'): SummaryInput {
  return { ...input, locale };
}

describe('fixture wallets (PT)', () => {
  for (const f of FIXTURES) {
    test(f.name, () => checkExpected(buildSummary(f.input), f.pt));
  }
});

describe('fixture wallets (EN)', () => {
  for (const f of FIXTURES.filter((x): x is Fixture & { en: NonNullable<Fixture['en']> } => Boolean(x.en))) {
    test(f.name, () => checkExpected(buildSummary(inLocale(f.input, 'en')), f.en));
  }
});

describe('the numbers add up', () => {
  const readyFixtures = FIXTURES.filter((f) => f.pt.status === 'ok');
  for (const f of readyFixtures) {
    for (const locale of ['pt', 'en'] as const) {
      test(`${f.name} (${locale})`, () => {
        const s = ready(buildSummary(inLocale(f.input, locale)));
        // Exact: start + in/out + price change − costs = end, within R$ 0,01.
        assert.ok(s.closes, `diff ${s.check.diff}`);
        assert.ok(Math.abs(s.check.diff) <= 0.01);
        assert.deepEqual(s.check.offAssets, []);
        // Displayed: the box adds up to the cent.
        const lines = s.box.slice(0, -1);
        assert.equal(
          lines.reduce((t, l) => t + l.cents, 0),
          s.box[s.box.length - 1]!.cents,
        );
        // The per-asset lines add up to the price change, the cost lines to the costs.
        const priced = s.perAsset.filter((a) => a.priced);
        assert.equal(priced.reduce((t, a) => t + a.change!.cents, 0), s.priceChange.cents);
        assert.equal(s.costs.reduce((t, c) => t + c.amount.cents, 0), s.costsTotal.cents);
        assert.equal(s.inOut.reduce((t, l) => t + l.amount.cents, 0), s.inOutTotal.cents);
        if (s.weeks) assert.equal(s.weeks.reduce((t, w) => t + w.change.cents, 0), s.priceChange.cents);
      });
    }
  }
});

describe('wording rules', () => {
  const all = FIXTURES.flatMap((f) =>
    (['pt', 'en'] as const).map((locale) => ({ f, s: buildSummary(inLocale(f.input, locale)), locale })),
  );
  const allText = (s: ReadySummary) => [
    ...s.sentences.map((x) => x.text),
    ...Object.values(s.labels).filter((v): v is string => typeof v === 'string'),
    ...s.box.map((l) => l.label),
    ...s.costs.map((l) => l.label),
  ];

  test('says what happened, never what to do or "you lost"; never "taxa"', () => {
    const banned = /\b(venda|vender|compre|comprar|perdeu|taxa|sell|buy|lost|crypto|cripto)\b/i;
    for (const { f, s } of all) {
      if (s.status !== 'ok' && s.status !== 'mismatch') continue;
      for (const t of allText(s)) assert.ok(!banned.test(t), `${f.name}: "${t}"`);
    }
  });

  test('the share image carries percentages only, never money', () => {
    for (const { f, s } of all) {
      if ((s.status !== 'ok' && s.status !== 'mismatch') || !s.share) continue;
      const blob = JSON.stringify(s.share);
      assert.ok(!/R\$|US\$|€|\$/.test(blob), `${f.name}: ${blob}`);
      for (const a of s.share.assets) assert.match(a.move, /%$/);
    }
  });

  test('the lock-screen alert never carries a number', () => {
    for (const { f, s } of all) {
      if (s.status !== 'ok' || !s.notification) continue;
      assert.ok(!/\d/.test(s.notification.title + s.notification.body), f.name);
    }
  });

  test('a flat week shows the card but sends no alert; a mismatch shows nothing', () => {
    const flat = ready(buildSummary(FIXTURES.find((f) => f.name === 'flat-week')!.input));
    assert.equal(flat.showCard, true);
    assert.equal(flat.notify, false);
    assert.equal(flat.notification, null);
    const off = ready(buildSummary(FIXTURES.find((f) => f.name === 'mismatch')!.input));
    assert.equal(off.showCard, false);
    assert.equal(off.notify, false);
    assert.ok(Math.abs(off.check.diff - 6.5 * 5.32) < 1e-6);
  });

  test('the footer credits CoinGecko on every surface', () => {
    const f = FIXTURES[0]!;
    const app = ready(buildSummary(f.input));
    const web = ready(buildSummary({ ...f.input, surface: 'web' }));
    assert.equal(app.labels.footer, 'Preços: CoinGecko, podem atrasar. Calculado no seu celular.');
    assert.equal(web.labels.footer, 'Preços: CoinGecko, podem atrasar.');
  });
});

describe('a fee-only transaction', () => {
  test('a failed transaction shows only its network cost, no "envio" line', () => {
    const f = FIXTURES.find((x) => x.name === 'conversion-week')!;
    const before = ready(buildSummary(f.input));
    const fee = 0.000005;
    const input: SummaryInput = {
      ...f.input,
      holdings: { ...f.input.holdings, end: { ...f.input.holdings.end, SOL: f.input.holdings.end.SOL! - fee } },
      activity: [
        ...f.input.activity,
        { type: 'out', id: 'failed-1', day: '2026-11-27', via: 'send', sent: { asset: 'SOL', qty: 0 }, fees: { network: { asset: 'SOL', qty: fee } } },
      ],
    };
    const s = ready(buildSummary(input));
    assert.equal(s.status, 'ok');
    assert.ok(s.closes, `diff ${s.check.diff}`);
    assert.deepEqual(s.inOut.map((l) => l.label), before.inOut.map((l) => l.label));
    assert.ok(s.costsTotal.value > before.costsTotal.value);
  });
});

describe('purity', () => {
  test('same input, same output', () => {
    for (const f of FIXTURES) assert.deepEqual(buildSummary(f.input), buildSummary(f.input));
  });

  test('the engine source has no network, clock, randomness, storage or environment access', () => {
    const dir = join(import.meta.dirname, '..', 'src');
    const banned = [/\bfetch\s*\(/, /XMLHttpRequest/, /WebSocket/, /https?:\/\//, /Date\.now/, /new Date\(\)/, /Math\.random/, /process\.env/, /localStorage/, /AsyncStorage/, /indexedDB/, /\brequire\(/, /\bimport\(/];
    for (const file of readdirSync(dir)) {
      const code = readFileSync(join(dir, file), 'utf8');
      for (const re of banned) assert.ok(!re.test(code), `${file} matches ${re}`);
    }
  });
});

describe('bad input fails loudly', () => {
  const base = FIXTURES[0]!.input;
  const bad: [string, SummaryInput][] = [
    ['activity outside the period', { ...base, activity: [{ ...base.activity[0]!, day: '2026-11-30' }] }],
    ['unknown asset', { ...base, holdings: { start: { XYZ: 1 }, end: {} } }],
    ['paid without cost', { ...base, activity: [{ type: 'in', id: 'x', day: '2026-11-24', via: 'pix_deposit', received: { asset: 'USDC', qty: 1 }, paid: 5 }] }],
    ['negative quantity', { ...base, holdings: { start: { USDC: -1 }, end: {} } }],
    ['token without a name', { ...base, assets: { ...base.assets, T: { kind: 'token', symbol: 'T' } } }],
    ['network fee in a dollar', { ...base, activity: [{ type: 'out', id: 'x', day: '2026-11-24', via: 'send', sent: { asset: 'USDC', qty: 1 }, fees: { network: { asset: 'USDC', qty: 0.1 } } }] }],
    ['not a day', { ...base, period: { kind: 'week', start: '2026-11-31', end: '2026-12-06' } }],
  ];
  for (const [name, input] of bad) {
    test(name, () => assert.throws(() => buildSummary(input), SummaryInputError));
  }
});
