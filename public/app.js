// Sua semana · live demo page. Plain JavaScript, no framework, no tracking.
// It sends the address to /api/summary (POST, so it never sits in a URL) and draws the engine's
// answer. No key and no RPC URL ever reach this page.

const SAMPLE = 'FVEY4b5HHJy3osJMzgiLSYJRJ392R2fSbuJwE3eMXZ7F';

const T = {
  pt: {
    title: 'Sua semana', by: 'por KlipbitNeo', currency: 'Moeda',
    h1: 'Quanto o seu dinheiro mudou, por quê, e quanto custou.',
    lead: 'Cole qualquer endereço Solana e veja a última semana ou o último mês dessa carteira, explicados em duas frases. O dinheiro que entrou ou saiu nunca conta como ganho ou perda, todo custo aparece, e a conta fecha no centavo.',
    addressLabel: 'Endereço Solana', placeholder: 'Endereço Solana (ex.: 7xKX…)', go: 'Ver resumo',
    sample: 'Usar uma carteira de teste', week: 'Semana', month: 'Mês',
    loading: 'Lendo a carteira na rede Solana e os preços na CoinGecko…',
    empty: 'Essa carteira não tinha nada nesse período, então não há resumo.',
    mismatch: 'Os números dessa carteira não fecham: falta alguma transação que não conseguimos ler. Por isso nenhum resumo é mostrado. Nunca um errado.',
    network: 'Não deu para falar com o servidor. Tente de novo.',
    howTitle: 'Como funciona',
    how1: 'O endereço é lido na rede Solana: saldos de hoje e cada transação do período, da própria carteira e de cada conta de token dela.',
    how2: 'A CoinGecko dá o preço de fechamento de cada dia, na sua moeda. Cada ativo é avaliado dia a dia, e o dinheiro que entrou ou saiu vale o preço do dia em que chegou.',
    how3: 'Os custos vêm de dentro de cada transação: a taxa da rede, e no KlipbitNeo também os 0,9 % da conversão e a taxa do envio sem SOL.',
    how4: 'A conta tem que fechar: início + entradas e saídas + variação de preço − custos = fim, com margem de um centavo. Se não fechar, nenhum resumo aparece. Nunca um errado.',
    privacy: 'O endereço só serve para ler o histórico público da carteira. Nada é guardado, e ele não aparece nos registros do servidor. No app KlipbitNeo, o resumo é calculado no próprio celular e chega toda segunda às 9h.',
    cgCredit: 'Dados de preço por', code: 'Código',
    fine: 'Mostra o que aconteceu, nunca o que fazer. Não é recomendação de investimento.',
    inOutTitle: 'Entradas e saídas', noMoves: 'Nenhum movimento nesse período: só a variação de preço.',
  },
  en: {
    title: 'Your week', by: 'by KlipbitNeo', currency: 'Currency',
    h1: 'How much your money moved, why, and what it cost.',
    lead: 'Paste any Solana address and see that wallet’s last week or last month, explained in two sentences. Money that came in or went out never counts as a gain or a loss, every cost is listed, and the numbers add up to the cent.',
    addressLabel: 'Solana address', placeholder: 'Solana address (e.g. 7xKX…)', go: 'Show summary',
    sample: 'Use a test wallet', week: 'Week', month: 'Month',
    loading: 'Reading the wallet on Solana and the prices on CoinGecko…',
    empty: 'This wallet held nothing in this period, so there is no summary.',
    mismatch: 'This wallet’s numbers do not add up: a transaction we could not read is missing. So no summary is shown. Never a wrong one.',
    network: 'Could not reach the server. Try again.',
    howTitle: 'How it works',
    how1: 'The address is read on Solana: today’s balances and every transaction in the period, on the wallet itself and on each of its token accounts.',
    how2: 'CoinGecko gives the closing price of each day, in your currency. Each asset is valued day by day, and money that came in or went out counts at the price of its day.',
    how3: 'Costs come from inside each transaction: the network fee, and in KlipbitNeo also the 0.9 % conversion cost and the fee of a send without SOL.',
    how4: 'The numbers must add up: start + money in and out + price change − costs = end, within one cent. If they do not, no summary is shown. Never a wrong one.',
    privacy: 'The address is used only to read the wallet’s public history. Nothing is kept, and it does not appear in the server logs. In the KlipbitNeo app the summary is worked out on the phone itself and arrives every Monday at 9:00.',
    cgCredit: 'Price data by', code: 'Code',
    fine: 'It says what happened, never what to do. Not investment advice.',
    inOutTitle: 'Money in and out', noMoves: 'No money in or out in this period: only the price change.',
  },
};

const state = {
  locale: navigator.language?.toLowerCase().startsWith('pt') ? 'pt' : 'en',
  currency: 'BRL',
  period: 'week',
  address: '',
  inflight: null,
};
const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';

const $ = (s) => document.querySelector(s);
const out = $('#out');

function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else n.setAttribute(k, v);
  }
  for (const k of kids) if (k != null) n.append(k);
  return n;
}
const toneOf = (cents) => (cents > 0 ? 'up' : cents < 0 ? 'down' : '');

function applyLocale() {
  const t = T[state.locale];
  document.documentElement.lang = state.locale === 'pt' ? 'pt-BR' : 'en';
  document.querySelectorAll('[data-t]').forEach((n) => { if (t[n.dataset.t]) n.textContent = t[n.dataset.t]; });
  $('#address').placeholder = t.placeholder;
  document.querySelectorAll('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === state.locale)));
}

function setPeriod(p) {
  state.period = p;
  document.querySelectorAll('[data-period]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.period === p)));
}

function status(text, kind = '') {
  out.replaceChildren(el('div', { class: `status ${kind}` }, kind === 'loading' ? el('span', { class: 'spin', 'aria-hidden': 'true' }) : null, text));
}

async function run() {
  if (!state.address) return;
  const t = T[state.locale];
  state.inflight?.abort();
  const ctl = new AbortController();
  state.inflight = ctl;
  $('#go').disabled = true;
  status(t.loading, 'loading');
  try {
    const res = await fetch('/api/summary', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ address: state.address, period: state.period, currency: state.currency, locale: state.locale, tz }),
      signal: ctl.signal,
    });
    const body = await res.json().catch(() => null);
    if (ctl !== state.inflight) return;
    if (!body) return status(t.network, 'err');
    if (!body.ok) return status(body.message || t.network, 'err');
    draw(body.summary);
  } catch (e) {
    if (e.name !== 'AbortError') status(t.network, 'err');
  } finally {
    if (ctl === state.inflight) $('#go').disabled = false;
  }
}

function rowsTable(rows) {
  return el('table', { class: 'rows' }, el('tbody', {}, ...rows));
}
function row(label, value, opts = {}) {
  const left = el('td', {}, label);
  if (opts.sub) left.append(el('span', { class: 'sub' }, opts.sub));
  return el('tr', opts.total ? { class: 'total' } : {}, left, el('td', { class: `n ${opts.tone || ''}` }, value));
}

function draw(s) {
  const t = T[state.locale];
  if (s.status === 'empty') return status(t.empty);
  if (s.status === 'prices_unavailable') return status(s.message, 'err');
  if (!s.showCard) return status(t.mismatch, 'err');

  const L = s.labels;
  const sentences = (slot) => s.sentences.filter((x) => x.slot === slot);

  // The card, as the app shows it on Monday.
  const head = el('div', { class: 'headline' }, L.headline);
  if (s.pctText && s.tone !== 'flat') head.append(el('span', { class: `pct ${s.tone === 'up' ? 'up' : 'down'}` }, s.pctText));
  const card = el('article', { class: 'card' }, el('div', { class: 'hdr' }, L.header), head, ...sentences('card').map((x) => el('p', {}, x.text)));

  // The sheet.
  const sheet = el('article', { class: 'sheet' }, el('div', { class: 'title' }, L.sheetTitle), el('div', { class: 'subtitle' }, L.sheetSubtitle));

  const reasons = sentences('reasons');
  if (reasons.length) sheet.append(el('h3', {}, L.reasonsTitle), el('ul', {}, ...reasons.map((x) => el('li', {}, x.text))));

  if (s.weeks && L.weeksTitle) {
    sheet.append(el('h3', {}, L.weeksTitle), rowsTable(s.weeks.map((w) => row(w.label, w.change.text, { tone: toneOf(w.change.cents) }))));
  }
  const month = sentences('month');
  if (month.length && L.monthTitle) sheet.append(el('h3', {}, L.monthTitle), el('p', {}, month.map((x) => x.text).join(' ')));

  sheet.append(el('h3', {}, L.perAssetTitle), rowsTable(s.perAsset.map((a) =>
    row(a.name, a.priced ? a.change.text : '—', { sub: [a.value?.text, a.moveText].filter(Boolean).join(' · '), tone: a.priced ? toneOf(a.change.cents) : '' }))));

  sheet.append(el('h3', {}, t.inOutTitle));
  if (s.inOut.length) sheet.append(rowsTable(s.inOut.map((l) => row(l.label, l.amount.text, { tone: toneOf(l.amount.cents) }))));
  else sheet.append(el('p', { class: 'note' }, t.noMoves));

  if (s.costs.length) {
    sheet.append(el('h3', {}, L.costsTitle), rowsTable([
      ...s.costs.map((c) => row(c.label, c.amount.text)),
      row('Total', s.costsTotal.text, { total: true }),
    ]));
    if (L.costsNote) sheet.append(el('p', { class: 'note' }, L.costsNote));
  }

  sheet.append(el('h3', {}, L.boxTitle), el('div', { class: 'box' }, rowsTable(s.box.map((b, i) =>
    row(b.label, b.text, { total: i === s.box.length - 1 })))));

  for (const n of sentences('note')) sheet.append(el('p', { class: 'note' }, `ⓘ ${n.text}`));
  sheet.append(el('p', { class: 'footer-note' }, L.footer));

  out.replaceChildren(card, sheet);
}

// --- wiring ---------------------------------------------------------------------------------------
$('#form').addEventListener('submit', (e) => {
  e.preventDefault();
  state.address = $('#address').value.trim();
  run();
});
$('#sample').addEventListener('click', () => {
  $('#address').value = SAMPLE;
  state.address = SAMPLE;
  run();
});
document.querySelectorAll('[data-period]').forEach((b) => b.addEventListener('click', () => { setPeriod(b.dataset.period); run(); }));
document.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => { state.locale = b.dataset.lang; applyLocale(); run(); }));
$('#currency').addEventListener('change', (e) => { state.currency = e.target.value; run(); });

applyLocale();
setPeriod('week');
