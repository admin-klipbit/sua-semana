/**
 * Offline demo: prints the summary of each sample wallet, the way the app's card and sheet show it.
 *   npm run demo              all sample wallets, in Portuguese
 *   npm run demo -- --en      in English
 *   npm run demo -- month     only the wallets whose name contains "month"
 * No network, no key: the sample wallets carry their own prices.
 */
import { FIXTURES } from '../fixtures/wallets.ts';
import { buildSummary } from '../src/engine.ts';

const args = process.argv.slice(2);
const locale = args.includes('--en') ? 'en' : 'pt';
const filter = args.find((a) => !a.startsWith('--'));

const rule = (title: string) => console.log(`\n${'─'.repeat(64)}\n${title}\n${'─'.repeat(64)}`);
const row = (label: string, value: string) => console.log(`  ${label.padEnd(52)}${value.padStart(12)}`);

for (const f of FIXTURES) {
  if (filter && !f.name.includes(filter)) continue;
  const s = buildSummary({ ...f.input, locale });
  rule(`${f.about}  [${f.name}]`);

  if (s.status === 'empty') {
    console.log('  (empty wallet: no card)');
    continue;
  }
  if (s.status === 'prices_unavailable') {
    console.log(`  ${s.message}`);
    console.log(`  missing: ${s.missing.map((m) => `${m.asset} ${m.day}`).join(', ')}`);
    continue;
  }

  if (!s.showCard) console.log(`  (no card: the numbers do not add up, off by ${s.check.diff.toFixed(2)} in ${s.check.offAssets.join(', ')})`);
  console.log(`\n  CARD   ${s.labels.header}`);
  console.log(`         ${s.labels.headline}${s.pctText && s.tone !== 'flat' ? `   ${s.pctText}` : ''}`);
  for (const t of s.sentences.filter((x) => x.slot === 'card')) console.log(`         ${t.text}`);
  console.log(`         alert: ${s.notification ? `"${s.notification.title}. ${s.notification.body}"` : 'none'}`);

  console.log(`\n  SHEET  ${s.labels.sheetTitle} · ${s.labels.sheetSubtitle}`);
  console.log(`\n  ${s.labels.reasonsTitle}`);
  for (const t of s.sentences.filter((x) => x.slot === 'reasons')) console.log(`    ${t.text}`);

  if (s.weeks && s.labels.weeksTitle) {
    console.log(`\n  ${s.labels.weeksTitle}`);
    for (const w of s.weeks) row(`  ${w.label}`, w.change.text);
    console.log(`\n  ${s.labels.monthTitle}`);
    console.log(`    ${s.sentences.filter((x) => x.slot === 'month').map((x) => x.text).join(' ')}`);
  }

  console.log(`\n  ${s.labels.perAssetTitle}`);
  for (const a of s.perAsset) {
    row(`  ${a.name}  ${a.value?.text ?? ''}`, a.priced ? `${a.change!.text}  ${a.moveText}` : '—');
  }

  console.log(`\n  ${s.labels.boxTitle}`);
  s.box.forEach((l, i) => {
    if (i === s.box.length - 1) console.log(`  ${'·'.repeat(62)}`);
    row(`  ${l.label}`, l.text);
  });

  if (s.costs.length > 0) {
    console.log();
    row(s.labels.costsTitle, s.costsTotal.text);
    for (const c of s.costs) row(`  ${c.label}`, c.amount.text);
    if (s.labels.costsNote) console.log(`  ${s.labels.costsNote}`);
  }
  for (const t of s.sentences.filter((x) => x.slot === 'note')) console.log(`\n  ⓘ ${t.text}`);
  if (s.share) {
    console.log(`\n  SHARE  ${s.share.title} · ${s.share.pct} · ${s.share.period} · ${s.share.assets.map((a) => `${a.name} ${a.move}`).join(' · ')}`);
  }
  console.log(`\n  ${s.labels.footer}`);
}
console.log();
