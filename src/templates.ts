/**
 * Every sentence and label the summary can show, in Portuguese and English. Nothing else is ever
 * written: the engine only picks a template and fills its {placeholders}. Wording rules:
 * say what happened, never what to do; no "taxa"; the Pix provider is never named; the lock-screen
 * alert never carries an amount.
 */
import type { AssetKind, CostKind, Currency, InOutVia, Locale } from './types.ts';

type InOutTemplates = Record<InOutVia, string>;
type CostTemplates = Record<Exclude<CostKind, 'network'>, string>;

export interface AssetRef {
  /** Sentence start: 'O Bitcoin' / 'Bitcoin'. */
  Asset: string;
  /** Mid-sentence: 'o Bitcoin' / 'Bitcoin'. */
  asset: string;
  /** After 'Puxado': 'pelo Bitcoin'. */
  assetBy: string;
  /** After 'A queda veio': 'do Bitcoin'. */
  assetFrom: string;
  /** In labels: 'Conversão para Bitcoin'. */
  bare: string;
}

export interface CurrencyRef {
  Name: string;
  name: string;
  Holdings: string;
  holdings: string;
}

export interface Templates {
  period: { inWeek: string; inMonth: string; ofWeek: string; ofMonth: string };
  labels: {
    headerWeek: string;
    headerMonth: string;
    headlineUp: string;
    headlineDown: string;
    headlineFlatWeek: string;
    headlineFlatMonth: string;
    sheetTitleWeek: string;
    sheetTitleMonth: string;
    sheetSubtitle: string;
    reasonsTitle: string;
    perAssetTitle: string;
    boxTitle: string;
    costsTitleWeek: string;
    costsTitleMonth: string;
    monthTitle: string;
    weeksTitle: string;
    footerApp: string;
    footerWeb: string;
  };
  box: { start: string; price: string; costs: string; end: string };
  inOut: { one: InOutTemplates; many: InOutTemplates };
  costs: {
    one: CostTemplates;
    many: CostTemplates;
    networkSol: string;
    networkBtc: string;
    note: string;
    partyKlipbit: string;
    partyProvider: string;
    partyNetwork: string;
    and: string;
  };
  card: {
    upMover: string;
    upCurrency: string;
    upPlain: string;
    downMover: string;
    downCurrency: string;
    downPlain: string;
    pixDepositOne: string;
    inOnly: string;
    outOnly: string;
    inAndOut: string;
    currencyFlat: string;
    currencyUp: string;
    currencyDown: string;
  };
  reasons: {
    upAll: string;
    upAlmostAll: string;
    upMost: string;
    up: string;
    downAll: string;
    downAlmostAll: string;
    downMost: string;
    down: string;
    steadyAsset: string;
    currencyUp: string;
    currencyDown: string;
    currencyUpShort: string;
    currencyDownShort: string;
    currencyFlat: string;
    steady: string;
  };
  month: {
    up: string;
    down: string;
    flat: string;
    upBare: string;
    downBare: string;
    flatBare: string;
    moverUp: string;
    moverDown: string;
    moverFlat: string;
    currencyUp: string;
    currencyDown: string;
    currencyFlat: string;
    and: string;
    noneDown: string;
    oneDown: string;
    someDown: string;
    noneUp: string;
    oneUp: string;
    someUp: string;
    ordinals: string[];
  };
  notes: {
    pixNoRecordOne: string;
    pixNoRecordMany: string;
    card: string;
    unpriced: string;
  };
  notification: { titleWeek: string; titleMonth: string; body: string };
  share: { titleWeek: string; titleMonth: string };
  pricesUnavailable: string;
  assets: {
    rowName: Record<AssetKind, string>;
    shareName: Record<AssetKind, string>;
    refs: Record<AssetKind, AssetRef>;
    currency: Record<'dollar' | 'euro', CurrencyRef>;
    currencyName: Record<Currency, string>;
  };
}

const pt: Templates = {
  period: { inWeek: 'na semana', inMonth: 'no mês', ofWeek: 'da semana', ofMonth: 'do mês' },
  labels: {
    headerWeek: 'Sua semana · {range}',
    headerMonth: 'Seu mês · {month}',
    headlineUp: 'Seu saldo subiu {amount}',
    headlineDown: 'Seu saldo caiu {amount}',
    headlineFlatWeek: 'Sua semana foi estável',
    headlineFlatMonth: 'Seu mês foi estável',
    sheetTitleWeek: 'Sua semana',
    sheetTitleMonth: 'Seu mês',
    sheetSubtitle: '{period} · variação de preço',
    reasonsTitle: 'O que mexeu no seu dinheiro',
    perAssetTitle: 'Por ativo',
    boxTitle: 'Como a conta fecha',
    costsTitleWeek: 'Custos da semana',
    costsTitleMonth: 'Custos do mês',
    monthTitle: 'O mês em uma frase',
    weeksTitle: 'Semana a semana',
    footerApp: 'Preços: CoinGecko, podem atrasar. Calculado no seu celular.',
    footerWeb: 'Preços: CoinGecko, podem atrasar.',
  },
  box: { start: 'Saldo em {day}', price: 'Variação de preço', costs: 'Custos', end: 'Saldo em {day}' },
  inOut: {
    one: {
      pix_deposit: 'Entrou: depósito Pix · {day}',
      card: 'Entrou: compra com cartão · {day}',
      transfer: 'Entrou: transferência recebida · {day}',
      send: 'Saiu: envio · {day}',
      pix_payment: 'Saiu: pagamento Pix · {day}',
      to_unpriced: 'Saiu: conversão para {bare} · {day}',
      from_unpriced: 'Entrou: conversão de {bare} · {day}',
    },
    many: {
      pix_deposit: 'Entrou: depósitos Pix',
      card: 'Entrou: compras com cartão',
      transfer: 'Entrou: transferências recebidas',
      send: 'Saiu: envios',
      pix_payment: 'Saiu: pagamentos Pix',
      to_unpriced: 'Saiu: conversões para {bare}',
      from_unpriced: 'Entrou: conversões de {bare}',
    },
  },
  costs: {
    one: {
      pix_deposit: 'Depósito Pix · custo total ≈ {rate}, tudo incluído',
      pix_payment: 'Pagamento Pix · custo total ≈ {rate}, tudo incluído',
      conversion: 'Conversão para {bare} · {rate}',
      gasless: 'Envio sem SOL na carteira · {qty}',
    },
    many: {
      pix_deposit: 'Depósitos Pix · custo total ≈ {rate}, tudo incluído',
      pix_payment: 'Pagamentos Pix · custo total ≈ {rate}, tudo incluído',
      conversion: 'Conversões para {bare} · {rate}',
      gasless: 'Envios sem SOL na carteira · {qty}',
    },
    networkSol: 'Rede Solana',
    networkBtc: 'Rede Bitcoin',
    note: 'Tudo o que você pagou {parties}, já incluído nas contas acima.',
    partyKlipbit: 'à Klipbit',
    partyProvider: 'ao provedor do Pix',
    partyNetwork: 'à rede',
    and: ' e ',
  },
  card: {
    upMover: 'Puxado {assetBy}, que subiu {move}.',
    upCurrency: 'Puxado {assetBy}, que subiu {move} frente ao {cur}.',
    upPlain: 'Puxado {assetBy}.',
    downMover: '{Asset} caiu {move} {inPeriod}.',
    downCurrency: '{Asset} caiu {move} frente ao {cur} {inPeriod}.',
    downPlain: 'A queda veio {assetFrom}.',
    pixDepositOne: 'O depósito Pix de {amount} não conta como ganho.',
    inOnly: 'O dinheiro que entrou ({amount}) não conta como ganho.',
    outOnly: 'O dinheiro que saiu ({amount}) não conta como perda.',
    inAndOut: 'O dinheiro que entrou e saiu não conta como ganho nem perda.',
    currencyFlat: '{Holdings} ficaram estáveis.',
    currencyUp: '{Holdings} subiram {move} frente ao {cur}.',
    currencyDown: '{Holdings} caíram {move} frente ao {cur}.',
  },
  reasons: {
    upAll: '{Asset} subiu {move} e trouxe todo o ganho {ofPeriod}.',
    upAlmostAll: '{Asset} subiu {move} e trouxe quase todo o ganho {ofPeriod}.',
    upMost: '{Asset} subiu {move} e trouxe a maior parte do ganho {ofPeriod}.',
    up: '{Asset} subiu {move}.',
    downAll: '{Asset} caiu {move} e explica toda a queda {ofPeriod}.',
    downAlmostAll: '{Asset} caiu {move} e explica quase toda a queda {ofPeriod}.',
    downMost: '{Asset} caiu {move} e explica a maior parte da queda {ofPeriod}.',
    down: '{Asset} caiu {move}.',
    steadyAsset: '{Asset} ficou estável.',
    currencyUp: '{Name} subiu {move} frente ao {cur}: {holdings} valem {amount} a mais.',
    currencyDown: '{Name} caiu {move} frente ao {cur}: {holdings} valem {amount} a menos.',
    currencyUpShort: '{Name} subiu {move} frente ao {cur}.',
    currencyDownShort: '{Name} caiu {move} frente ao {cur}.',
    currencyFlat: '{Holdings} ficaram estáveis.',
    steady: 'Os preços dos seus ativos quase não mudaram.',
  },
  month: {
    up: '{Month} foi bom: {clauses}.',
    down: '{Month} foi de queda: {clauses}.',
    flat: '{Month} foi estável: {clauses}.',
    upBare: '{Month} foi bom.',
    downBare: '{Month} foi de queda.',
    flatBare: '{Month} foi estável.',
    moverUp: '{asset} subiu {move}',
    moverDown: '{asset} caiu {move}',
    moverFlat: '{asset} ficou estável',
    currencyUp: '{name} subiu {move} frente ao {cur}',
    currencyDown: '{name} caiu {move} frente ao {cur}',
    currencyFlat: '{name} ficou estável frente ao {cur}',
    and: ' e ',
    noneDown: 'Nenhuma semana foi de queda.',
    oneDown: 'Só a {ord} semana foi de queda.',
    someDown: '{count} das {total} semanas foram de queda.',
    noneUp: 'Nenhuma semana foi de alta.',
    oneUp: 'Só a {ord} semana foi de alta.',
    someUp: '{count} das {total} semanas foram de alta.',
    ordinals: ['primeira', 'segunda', 'terceira', 'quarta', 'quinta', 'sexta'],
  },
  notes: {
    pixNoRecordOne: 'Um depósito Pix sem registro de custo aparece pelo valor que chegou.',
    pixNoRecordMany: '{count} depósitos Pix sem registro de custo aparecem pelo valor que chegou.',
    card: 'Na compra com cartão, conta o valor que chegou na carteira: o custo do cartão é cobrado antes, pelo provedor.',
    unpriced: '{Asset} não tem histórico de preço na CoinGecko e fica fora da conta.',
  },
  notification: {
    titleWeek: 'Sua semana está pronta',
    titleMonth: 'Seu mês está pronto',
    body: 'Toque para ver o resumo.',
  },
  share: { titleWeek: 'Minha semana na KlipbitNeo', titleMonth: 'Meu mês na KlipbitNeo' },
  pricesUnavailable: 'Preços indisponíveis agora.',
  assets: {
    rowName: { bitcoin: 'Bitcoin', sol: 'SOL', dollar: 'Dólar digital', euro: 'Euro digital', token: '{name} · token' },
    shareName: { bitcoin: 'Bitcoin', sol: 'SOL', dollar: 'Dólar', euro: 'Euro', token: '{name}' },
    refs: {
      bitcoin: { Asset: 'O Bitcoin', asset: 'o Bitcoin', assetBy: 'pelo Bitcoin', assetFrom: 'do Bitcoin', bare: 'Bitcoin' },
      sol: { Asset: 'O SOL', asset: 'o SOL', assetBy: 'pelo SOL', assetFrom: 'do SOL', bare: 'SOL' },
      dollar: { Asset: 'O dólar', asset: 'o dólar', assetBy: 'pelo dólar', assetFrom: 'do dólar', bare: 'dólar digital' },
      euro: { Asset: 'O euro', asset: 'o euro', assetBy: 'pelo euro', assetFrom: 'do euro', bare: 'euro digital' },
      token: {
        Asset: 'O token {name}',
        asset: 'o token {name}',
        assetBy: 'pelo token {name}',
        assetFrom: 'do token {name}',
        bare: 'token {name}',
      },
    },
    currency: {
      dollar: { Name: 'O dólar', name: 'o dólar', Holdings: 'Seus dólares digitais', holdings: 'seus dólares digitais' },
      euro: { Name: 'O euro', name: 'o euro', Holdings: 'Seus euros digitais', holdings: 'seus euros digitais' },
    },
    currencyName: { BRL: 'real', USD: 'dólar', EUR: 'euro' },
  },
};

const en: Templates = {
  period: { inWeek: 'this week', inMonth: 'this month', ofWeek: "the week's", ofMonth: "the month's" },
  labels: {
    headerWeek: 'Your week · {range}',
    headerMonth: 'Your month · {month}',
    headlineUp: 'Your balance rose {amount}',
    headlineDown: 'Your balance fell {amount}',
    headlineFlatWeek: 'Your week was steady',
    headlineFlatMonth: 'Your month was steady',
    sheetTitleWeek: 'Your week',
    sheetTitleMonth: 'Your month',
    sheetSubtitle: '{period} · price change',
    reasonsTitle: 'What moved your money',
    perAssetTitle: 'By asset',
    boxTitle: 'How the numbers add up',
    costsTitleWeek: "This week's costs",
    costsTitleMonth: "This month's costs",
    monthTitle: 'The month in one sentence',
    weeksTitle: 'Week by week',
    footerApp: 'Prices: CoinGecko, may be delayed. Calculated on your phone.',
    footerWeb: 'Prices: CoinGecko, may be delayed.',
  },
  box: { start: 'Balance on {day}', price: 'Price change', costs: 'Costs', end: 'Balance on {day}' },
  inOut: {
    one: {
      pix_deposit: 'In: Pix deposit · {day}',
      card: 'In: card top-up · {day}',
      transfer: 'In: transfer received · {day}',
      send: 'Out: send · {day}',
      pix_payment: 'Out: Pix payment · {day}',
      to_unpriced: 'Out: conversion to {bare} · {day}',
      from_unpriced: 'In: conversion from {bare} · {day}',
    },
    many: {
      pix_deposit: 'In: Pix deposits',
      card: 'In: card top-ups',
      transfer: 'In: transfers received',
      send: 'Out: sends',
      pix_payment: 'Out: Pix payments',
      to_unpriced: 'Out: conversions to {bare}',
      from_unpriced: 'In: conversions from {bare}',
    },
  },
  costs: {
    one: {
      pix_deposit: 'Pix deposit · total cost ≈ {rate}, all included',
      pix_payment: 'Pix payment · total cost ≈ {rate}, all included',
      conversion: 'Conversion to {bare} · {rate}',
      gasless: 'Send without SOL in the wallet · {qty}',
    },
    many: {
      pix_deposit: 'Pix deposits · total cost ≈ {rate}, all included',
      pix_payment: 'Pix payments · total cost ≈ {rate}, all included',
      conversion: 'Conversions to {bare} · {rate}',
      gasless: 'Sends without SOL in the wallet · {qty}',
    },
    networkSol: 'Solana network',
    networkBtc: 'Bitcoin network',
    note: 'Everything you paid {parties}, already included in the numbers above.',
    partyKlipbit: 'Klipbit',
    partyProvider: 'the Pix provider',
    partyNetwork: 'the network',
    and: ' and ',
  },
  card: {
    upMover: 'Driven by {asset}, which rose {move}.',
    upCurrency: 'Driven by {asset}, which rose {move} against the {cur}.',
    upPlain: 'Driven by {asset}.',
    downMover: '{Asset} fell {move} {inPeriod}.',
    downCurrency: '{Asset} fell {move} against the {cur} {inPeriod}.',
    downPlain: 'The drop came from {asset}.',
    pixDepositOne: "The {amount} Pix deposit doesn't count as a gain.",
    inOnly: "The money that came in ({amount}) doesn't count as a gain.",
    outOnly: "The money that went out ({amount}) doesn't count as a loss.",
    inAndOut: "The money that came in and went out doesn't count as a gain or a loss.",
    currencyFlat: '{Holdings} held steady.',
    currencyUp: '{Holdings} rose {move} against the {cur}.',
    currencyDown: '{Holdings} fell {move} against the {cur}.',
  },
  reasons: {
    upAll: '{Asset} rose {move} and brought all of {ofPeriod} gain.',
    upAlmostAll: '{Asset} rose {move} and brought almost all of {ofPeriod} gain.',
    upMost: '{Asset} rose {move} and brought most of {ofPeriod} gain.',
    up: '{Asset} rose {move}.',
    downAll: '{Asset} fell {move} and explains all of {ofPeriod} drop.',
    downAlmostAll: '{Asset} fell {move} and explains almost all of {ofPeriod} drop.',
    downMost: '{Asset} fell {move} and explains most of {ofPeriod} drop.',
    down: '{Asset} fell {move}.',
    steadyAsset: '{Asset} held steady.',
    currencyUp: '{Name} rose {move} against the {cur}: {holdings} are worth {amount} more.',
    currencyDown: '{Name} fell {move} against the {cur}: {holdings} are worth {amount} less.',
    currencyUpShort: '{Name} rose {move} against the {cur}.',
    currencyDownShort: '{Name} fell {move} against the {cur}.',
    currencyFlat: '{Holdings} held steady.',
    steady: "Your assets' prices barely moved.",
  },
  month: {
    up: '{Month} was good: {clauses}.',
    down: '{Month} was down: {clauses}.',
    flat: '{Month} was steady: {clauses}.',
    upBare: '{Month} was good.',
    downBare: '{Month} was down.',
    flatBare: '{Month} was steady.',
    moverUp: '{asset} rose {move}',
    moverDown: '{asset} fell {move}',
    moverFlat: '{asset} held steady',
    currencyUp: '{name} rose {move} against the {cur}',
    currencyDown: '{name} fell {move} against the {cur}',
    currencyFlat: '{name} held steady against the {cur}',
    and: ' and ',
    noneDown: 'No week was down.',
    oneDown: 'Only the {ord} week was down.',
    someDown: '{count} of the {total} weeks were down.',
    noneUp: 'No week was up.',
    oneUp: 'Only the {ord} week was up.',
    someUp: '{count} of the {total} weeks were up.',
    ordinals: ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'],
  },
  notes: {
    pixNoRecordOne: 'A Pix deposit with no cost record shows the amount that arrived.',
    pixNoRecordMany: '{count} Pix deposits with no cost record show the amount that arrived.',
    card: 'For a card top-up, what counts is the amount that reached the wallet: the card cost is charged before, by the provider.',
    unpriced: '{Asset} has no CoinGecko price history and is left out of the numbers.',
  },
  notification: {
    titleWeek: 'Your week is ready',
    titleMonth: 'Your month is ready',
    body: 'Tap to see the summary.',
  },
  share: { titleWeek: 'My week on KlipbitNeo', titleMonth: 'My month on KlipbitNeo' },
  pricesUnavailable: 'Prices unavailable right now.',
  assets: {
    rowName: { bitcoin: 'Bitcoin', sol: 'SOL', dollar: 'Digital dollar', euro: 'Digital euro', token: '{name} · token' },
    shareName: { bitcoin: 'Bitcoin', sol: 'SOL', dollar: 'Dollar', euro: 'Euro', token: '{name}' },
    refs: {
      bitcoin: { Asset: 'Bitcoin', asset: 'Bitcoin', assetBy: 'Bitcoin', assetFrom: 'Bitcoin', bare: 'Bitcoin' },
      sol: { Asset: 'SOL', asset: 'SOL', assetBy: 'SOL', assetFrom: 'SOL', bare: 'SOL' },
      dollar: { Asset: 'The dollar', asset: 'the dollar', assetBy: 'the dollar', assetFrom: 'the dollar', bare: 'digital dollars' },
      euro: { Asset: 'The euro', asset: 'the euro', assetBy: 'the euro', assetFrom: 'the euro', bare: 'digital euros' },
      token: {
        Asset: 'The {name} token',
        asset: 'the {name} token',
        assetBy: 'the {name} token',
        assetFrom: 'the {name} token',
        bare: 'the {name} token',
      },
    },
    currency: {
      dollar: { Name: 'The dollar', name: 'the dollar', Holdings: 'Your digital dollars', holdings: 'your digital dollars' },
      euro: { Name: 'The euro', name: 'the euro', Holdings: 'Your digital euros', holdings: 'your digital euros' },
    },
    currencyName: { BRL: 'real', USD: 'dollar', EUR: 'euro' },
  },
};

export const TEMPLATES: Record<Locale, Templates> = { pt, en };

/** Fill {placeholders}. A placeholder with no value is a bug, so it throws instead of leaking '{x}' to a user. */
export function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = vars[key];
    if (value === undefined) throw new Error(`Template placeholder {${key}} has no value in: ${template}`);
    return String(value);
  });
}
