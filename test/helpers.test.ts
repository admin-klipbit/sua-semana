import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { dailyCloses, rangeFor } from '../src/coingecko.ts';
import { lastMonth, lastWeek, localDay, monthOf, weekOf, weeksOf } from '../src/days.ts';
import { allocate } from '../src/engine.ts';
import { formatDay, formatMoney, formatPct, formatQty, formatRange, toCents } from '../src/format.ts';

describe('days', () => {
  test('weeks run Monday to Sunday', () => {
    assert.deepEqual(weekOf('2026-11-26'), { kind: 'week', start: '2026-11-23', end: '2026-11-29' });
    assert.deepEqual(weekOf('2026-11-23'), { kind: 'week', start: '2026-11-23', end: '2026-11-29' });
    assert.deepEqual(weekOf('2026-11-29'), { kind: 'week', start: '2026-11-23', end: '2026-11-29' });
  });

  test('on a Monday, the last week is the one that just ended', () => {
    assert.deepEqual(lastWeek('2026-11-30'), { kind: 'week', start: '2026-11-23', end: '2026-11-29' });
    assert.deepEqual(lastWeek('2027-01-04'), { kind: 'week', start: '2026-12-28', end: '2027-01-03' });
  });

  test('on the 1st, the last month is the one that just ended', () => {
    assert.deepEqual(lastMonth('2026-12-01'), { kind: 'month', start: '2026-11-01', end: '2026-11-30' });
    assert.deepEqual(lastMonth('2027-03-01'), { kind: 'month', start: '2027-02-01', end: '2027-02-28' });
    assert.deepEqual(monthOf('2028-02-10'), { kind: 'month', start: '2028-02-01', end: '2028-02-29' });
  });

  test('the weeks of a month: short pieces join their neighbour', () => {
    // November 2026: Sunday 1st and Monday 30th are one-day pieces.
    assert.deepEqual(weeksOf(monthOf('2026-11-01')), [
      { start: '2026-11-01', end: '2026-11-08' },
      { start: '2026-11-09', end: '2026-11-15' },
      { start: '2026-11-16', end: '2026-11-22' },
      { start: '2026-11-23', end: '2026-11-30' },
    ]);
    // December 2026: Tue 1st–Sun 6th (6 days) and Mon 28th–Thu 31st (4 days) stand alone.
    assert.deepEqual(weeksOf(monthOf('2026-12-01')), [
      { start: '2026-12-01', end: '2026-12-06' },
      { start: '2026-12-07', end: '2026-12-13' },
      { start: '2026-12-14', end: '2026-12-20' },
      { start: '2026-12-21', end: '2026-12-27' },
      { start: '2026-12-28', end: '2026-12-31' },
    ]);
    // February 2027 starts on a Monday: four full weeks.
    assert.equal(weeksOf(monthOf('2027-02-01')).length, 4);
  });

  test('phone-local day of a timestamp', () => {
    const t = Date.UTC(2026, 10, 30, 2, 30); // 30 Nov 02:30 UTC = 29 Nov 23:30 in São Paulo
    assert.equal(localDay(t, 'America/Sao_Paulo'), '2026-11-29');
    assert.equal(localDay(t, 'UTC'), '2026-11-30');
  });
});

describe('format', () => {
  test('money, Portuguese and English', () => {
    assert.equal(formatMoney(141800, 'pt', 'BRL'), 'R$ 1.418,00');
    assert.equal(formatMoney(2340, 'pt', 'BRL', { sign: true }), '+R$ 23,40');
    assert.equal(formatMoney(-252, 'pt', 'BRL', { sign: true }), '−R$ 2,52');
    assert.equal(formatMoney(-252, 'pt', 'BRL'), '−R$ 2,52');
    assert.equal(formatMoney(0, 'pt', 'BRL', { sign: true }), 'R$ 0,00');
    assert.equal(formatMoney(50000, 'pt', 'BRL', { compact: true }), 'R$ 500');
    assert.equal(formatMoney(49790, 'pt', 'BRL', { compact: true }), 'R$ 497,90');
    assert.equal(formatMoney(123456789, 'en', 'BRL', { sign: true }), '+R$1,234,567.89');
    assert.equal(formatMoney(1050, 'pt', 'USD'), 'US$ 10,50');
    assert.equal(formatMoney(1050, 'en', 'USD'), '$10.50');
    assert.equal(formatMoney(1050, 'pt', 'EUR'), '€ 10,50');
  });

  test('cents round half away from zero, without float surprises', () => {
    assert.equal(toCents(2.675), 268);
    assert.equal(toCents(-2.675), -268);
    assert.equal(toCents(1.005), 101);
    assert.equal(toCents(0.004), 0);
    assert.ok(Object.is(toCents(-0.004), 0));
  });

  test('percentages', () => {
    assert.equal(formatPct(0.05, 'pt', 1), '5,0 %');
    assert.equal(formatPct(0.05, 'pt', 1, { sign: true }), '+5,0 %');
    assert.equal(formatPct(-0.031, 'pt', 1, { sign: true }), '−3,1 %');
    assert.equal(formatPct(0.0004, 'pt', 1, { sign: true }), '0,0 %');
    assert.equal(formatPct(0.005, 'pt', 2), '0,50 %');
    assert.equal(formatPct(0.116, 'en', 1, { sign: true }), '+11.6%');
  });

  test('quantities and dates', () => {
    assert.equal(formatQty(0.3, 'USDC', 'pt'), '0,30 USDC');
    assert.equal(formatQty(0.3, 'USDC', 'en'), '0.30 USDC');
    assert.equal(formatDay('2026-11-26', 'pt'), '26 nov');
    assert.equal(formatDay('2026-12-01', 'pt'), '1º dez');
    assert.equal(formatDay('2026-12-01', 'en'), 'Dec 1');
    assert.equal(formatRange('2026-11-23', '2026-11-29', 'pt'), '23 – 29 nov');
    assert.equal(formatRange('2026-11-30', '2026-12-06', 'pt'), '30 nov – 6 dez');
    assert.equal(formatRange('2026-12-28', '2027-01-03', 'pt'), '28 dez – 3 jan');
    assert.equal(formatRange('2026-11-30', '2026-12-06', 'en'), 'Nov 30 – Dec 6');
  });
});

describe('rounding that adds up', () => {
  test('the rounded lines hit the target, nudging the line furthest off', () => {
    // 0,005 three times = 0,015: each rounds up to 1 cent (3 in all), the box needs 2.
    // All three are equally far off, so the first one gives its cent back.
    assert.deepEqual(allocate([0.005, 0.005, 0.005], 2), [0, 1, 1]);
    const out = allocate([0.334, 0.333, 0.333], 100);
    assert.equal(out.reduce((a, b) => a + b, 0), 100);
    assert.deepEqual(out, [34, 33, 33]);
    const neg = allocate([-10.006, 5.004], -500);
    assert.equal(neg.reduce((a, b) => a + b, 0), -500);
  });

  test('a target far off is left alone (that is a mismatch, not rounding)', () => {
    assert.deepEqual(allocate([1, 2], 10_000), [100, 200]);
  });
});

describe('CoinGecko price history', () => {
  test('the close of each phone-local day is its last point', () => {
    const h = (iso: string) => Date.parse(iso);
    const chart = {
      prices: [
        [h('2026-11-29T22:00:00Z'), 5.3], // 19:00 in São Paulo, 29th
        [h('2026-11-30T02:00:00Z'), 5.31], // 23:00 in São Paulo, 29th → close of the 29th
        [h('2026-11-30T03:00:00Z'), 5.32], // exactly midnight in São Paulo: closes the 29th
        [h('2026-11-30T15:00:00Z'), 5.33], // 12:00, 30th
        [h('2026-11-30T16:00:00Z'), Number.NaN], // a bad point is skipped
      ] as [number, number][],
    };
    assert.deepEqual(dailyCloses(chart, 'America/Sao_Paulo'), { '2026-11-29': 5.32, '2026-11-30': 5.33 });
  });

  test('daily points stamped at 00:00 UTC close the UTC day before', () => {
    const chart = {
      prices: [
        [Date.parse('2026-11-23T00:00:00Z'), 100],
        [Date.parse('2026-11-24T00:00:00Z'), 101],
      ] as [number, number][],
    };
    assert.deepEqual(dailyCloses(chart, 'UTC'), { '2026-11-22': 100, '2026-11-23': 101 });
  });

  test('the request range covers the day before the period', () => {
    const { from, to } = rangeFor('2026-11-23', '2026-11-29');
    assert.ok(from * 1000 <= Date.parse('2026-11-22T00:00:00Z'));
    assert.ok(to * 1000 >= Date.parse('2026-11-30T03:00:00Z'));
  });
});
