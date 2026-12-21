// Fiches entreprises : profil, valorisation, résultats, avis des analystes, historique et actualités (Yahoo Finance, différé)
import { get, readJSON, writeJSON, sleep } from './util.mjs';
import { yahooSession, chart, UA } from './markets.mjs';

// [symbole Yahoo, nom court, place] — pour ajouter une entreprise, ajoute une ligne ici
export const COMPANIES = [
  ['AAPL','Apple','Nasdaq'],['MSFT','Microsoft','Nasdaq'],['NVDA','Nvidia','Nasdaq'],['GOOGL','Alphabet (Google)','Nasdaq'],['AMZN','Amazon','Nasdaq'],
  ['META','Meta (Facebook)','Nasdaq'],['TSLA','Tesla','Nasdaq'],['AVGO','Broadcom','Nasdaq'],['AMD','AMD','Nasdaq'],['NFLX','Netflix','Nasdaq'],
  ['INTC','Intel','Nasdaq'],['ADBE','Adobe','Nasdaq'],['PLTR','Palantir','Nasdaq'],['COIN','Coinbase','Nasdaq'],['BRK-B','Berkshire Hathaway','NYSE'],
  ['JPM','JPMorgan Chase','NYSE'],['GS','Goldman Sachs','NYSE'],['V','Visa','NYSE'],['MA','Mastercard','NYSE'],['XOM','ExxonMobil','NYSE'],
  ['LLY','Eli Lilly','NYSE'],['UNH','UnitedHealth','NYSE'],['WMT','Walmart','NYSE'],['KO','Coca-Cola','NYSE'],['DIS','Disney','NYSE'],
  ['BA','Boeing','NYSE'],['ORCL','Oracle','NYSE'],['TSM','TSMC','NYSE'],
  ['MC.PA','LVMH','Euronext Paris'],['OR.PA','L\'Oréal','Euronext Paris'],['RMS.PA','Hermès','Euronext Paris'],['TTE.PA','TotalEnergies','Euronext Paris'],
  ['AIR.PA','Airbus','Euronext Paris'],['SAN.PA','Sanofi','Euronext Paris'],['BNP.PA','BNP Paribas','Euronext Paris'],['SU.PA','Schneider Electric','Euronext Paris'],
  ['AI.PA','Air Liquide','Euronext Paris'],['SAF.PA','Safran','Euronext Paris'],['KER.PA','Kering','Euronext Paris'],['GLE.PA','Société Générale','Euronext Paris'],
  ['ACA.PA','Crédit Agricole','Euronext Paris'],['STLAP.PA','Stellantis','Euronext Paris'],['RNO.PA','Renault','Euronext Paris'],['DG.PA','Vinci','Euronext Paris'],
  ['CAP.PA','Capgemini','Euronext Paris'],['ORA.PA','Orange','Euronext Paris'],['EL.PA','EssilorLuxottica','Euronext Paris'],['DSY.PA','Dassault Systèmes','Euronext Paris'],
  ['ASML.AS','ASML','Euronext Amsterdam'],['SAP.DE','SAP','Xetra'],['SIE.DE','Siemens','Xetra'],['NOVO-B.CO','Novo Nordisk','Copenhague'],['NESN.SW','Nestlé','SIX']
];
const MODS = 'price,assetProfile,summaryDetail,financialData,defaultKeyStatistics,calendarEvents,recommendationTrend,earnings,upgradeDowngradeHistory';
const R = x => x && typeof x === 'object' && 'raw' in x ? x.raw : (typeof x === 'number' ? x : null);
const fname = s => s.replace(/[^A-Za-z0-9]/g, '_');

async function summary(sym){
  const S = await yahooSession(); let err;
  for(const h of ['query2','query1']){
    try{
      const j = await get(`https://${h}.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(sym)}?modules=${MODS}${S.crumb ? '&crumb=' + encodeURIComponent(S.crumb) : ''}`, { type:'json', timeout:12000, headers:{ 'User-Agent':UA, ...(S.ck ? { Cookie:S.ck } : {}) } });
      const r = j?.quoteSummary?.result?.[0]; if(!r) throw new Error(j?.quoteSummary?.error?.description || 'réponse vide');
      return r;
    }catch(e){ err = e }
  }
  throw err;
}
async function yNews(sym){
  try{
    const j = await get(`https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(sym)}&quotesCount=0&newsCount=8`, { type:'json', timeout:10000, headers:{ 'User-Agent':UA } });
    return (j.news || []).map(n => ({ t: new Date(n.providerPublishTime * 1000).toISOString(), title: n.title, src: n.publisher, link: n.link }));
  }catch{ return [] }
}

export async function companies(log){
  const prev = await readJSON('companies.json', { items: [] });
  const items = []; const errs = [];
  for(const [s, short, place] of COMPANIES){
    try{
      const r = await summary(s);
      const p = r.price || {}, a = r.assetProfile || {}, d = r.summaryDetail || {}, f = r.financialData || {}, k = r.defaultKeyStatistics || {}, c = r.calendarEvents || {}, e = r.earnings || {};
      const rec = (r.recommendationTrend?.trend || []).find(t => t.period === '0m') || r.recommendationTrend?.trend?.[0];
      const it = {
        s, short, place, name: p.longName || p.shortName || short, cur: p.currency, price: R(p.regularMarketPrice), prev: R(p.regularMarketPreviousClose), ch: R(p.regularMarketChangePercent) != null ? R(p.regularMarketChangePercent) * 100 : null,
        t: p.regularMarketTime ? new Date((typeof p.regularMarketTime === 'number' ? p.regularMarketTime : R(p.regularMarketTime)) * 1000).toISOString() : null,
        sector: a.sector, industry: a.industry, country: a.country, city: a.city, web: a.website, staff: a.fullTimeEmployees, about: (a.longBusinessSummary || '').slice(0, 900),
        cap: R(d.marketCap) ?? R(p.marketCap), pe: R(d.trailingPE), fpe: R(d.forwardPE) ?? R(k.forwardPE), pb: R(k.priceToBook), peg: R(k.pegRatio), beta: R(d.beta),
        div: R(d.dividendYield), payout: R(d.payoutRatio), hi52: R(d.fiftyTwoWeekHigh), lo52: R(d.fiftyTwoWeekLow), vol: R(d.averageVolume),
        rev: R(f.totalRevenue), revG: R(f.revenueGrowth), earnG: R(f.earningsGrowth), gm: R(f.grossMargins), om: R(f.operatingMargins), nm: R(f.profitMargins),
        roe: R(f.returnOnEquity), fcf: R(f.freeCashflow), cash: R(f.totalCash), debt: R(f.totalDebt), de: R(f.debtToEquity), eps: R(k.trailingEps), feps: R(k.forwardEps),
        tgt: { mean: R(f.targetMeanPrice), hi: R(f.targetHighPrice), lo: R(f.targetLowPrice), n: R(f.numberOfAnalystOpinions), key: f.recommendationKey },
        rec: rec ? { sb: rec.strongBuy, b: rec.buy, h: rec.hold, s: rec.sell, ss: rec.strongSell } : null,
        nextEarn: (c.earnings?.earningsDate || []).map(R).filter(Boolean).map(x => new Date(x * 1000).toISOString())[0] || null,
        epsEst: R(c.earnings?.earningsAverage), revEst: R(c.earnings?.revenueAverage),
        qEps: (e.earningsChart?.quarterly || []).map(q => [q.date, R(q.actual), R(q.estimate)]),
        yFin: (e.financialsChart?.yearly || []).map(y => [y.date, R(y.revenue), R(y.earnings)]),
        moves: (r.upgradeDowngradeHistory?.history || []).slice(0, 6).map(h => [new Date(h.epochGradeDate * 1000).toISOString().slice(0, 10), h.firm, h.fromGrade, h.toGrade, h.action]),
        news: (n => n.length ? n : null)(await yNews(s)) || await yNews(short)
      };
      items.push(it);
      // historique quotidien (2 ans) pour le graphique
      try{
        const c2 = await chart(s, '2y', '1d'); const ts = c2.timestamp || [], q = c2.indicators?.quote?.[0] || {};
        const rows = ts.map((t, i) => [new Date(t * 1000).toISOString().slice(0, 10), q.open?.[i], q.high?.[i], q.low?.[i], q.close?.[i], q.volume?.[i] || 0]).filter(r => r[4] != null).map(r => [r[0], ...r.slice(1, 5).map(v => +(+v).toFixed(3)), r[5]]);
        await writeJSON(`history/${fname(s)}.json`, { s, name: it.name, cols: ['date','open','high','low','close','volume'], rows });
      }catch{}
    }catch(e){
      errs.push(s); const old = prev.items.find(x => x.s === s); if(old) items.push({ ...old, stale: true });
    }
    await sleep(250);
  }
  await writeJSON('companies.json', { updated: new Date().toISOString(), source: 'Yahoo Finance (différé)', items });
  log(`entreprises : ${items.length - errs.length}/${COMPANIES.length}, erreurs : ${errs.join(', ') || 'aucune'}`);
  if(items.length === errs.length) throw new Error('aucune fiche récupérée');
  return { count: items.length - errs.length, note: errs.length ? `${errs.length} en erreur` : '' };
}
