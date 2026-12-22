// Fiches entreprises : profil, valorisation, résultats, avis des analystes, historique et actualités (Yahoo Finance, différé)
import { get, readJSON, writeJSON, sleep } from './util.mjs';
import { yahooSession, chart, UA } from './markets.mjs';

// [symbole Yahoo, nom court, place, secteur] — pour ajouter une entreprise, ajoute une ligne ici
// secteurs : tech, sante, energie (nucléaire / énergie), luxe, auto, aero, fin, indus, telecom, conso, semis, renouv
export const COMPANIES = [
  ['AAPL','Apple','Nasdaq','tech'],
  ['MSFT','Microsoft','Nasdaq','tech'],
  ['GOOGL','Alphabet (Google)','Nasdaq','tech'],
  ['AMZN','Amazon','Nasdaq','tech'],
  ['META','Meta (Facebook)','Nasdaq','tech'],
  ['ORCL','Oracle','NYSE','tech'],
  ['SAP.DE','SAP','Xetra','tech'],
  ['CRM','Salesforce','NYSE','tech'],
  ['ADBE','Adobe','Nasdaq','tech'],
  ['IBM','IBM','NYSE','tech'],
  ['PLTR','Palantir','Nasdaq','tech'],
  ['NFLX','Netflix','Nasdaq','tech'],
  ['LLY','Eli Lilly','NYSE','sante'],
  ['NOVO-B.CO','Novo Nordisk','Copenhague','sante'],
  ['JNJ','Johnson & Johnson','NYSE','sante'],
  ['UNH','UnitedHealth','NYSE','sante'],
  ['ABBV','AbbVie','NYSE','sante'],
  ['RHHBY','Roche','OTC (États-Unis)','sante'],
  ['NOVN.SW','Novartis','SIX','sante'],
  ['AZN','AstraZeneca','Nasdaq','sante'],
  ['MRK','Merck','NYSE','sante'],
  ['SAN.PA','Sanofi','Euronext Paris','sante'],
  ['XOM','ExxonMobil','NYSE','energie'],
  ['CVX','Chevron','NYSE','energie'],
  ['2222.SR','Saudi Aramco','Tadawul','energie'],
  ['SHEL','Shell','NYSE','energie'],
  ['TTE.PA','TotalEnergies','Euronext Paris','energie'],
  ['BP','BP','NYSE','energie'],
  ['CEG','Constellation (nucléaire)','Nasdaq','energie'],
  ['CCJ','Cameco (uranium)','NYSE','energie'],
  ['ENGI.PA','Engie','Euronext Paris','energie'],
  ['VST','Vistra','NYSE','energie'],
  ['MC.PA','LVMH','Euronext Paris','luxe'],
  ['RMS.PA','Hermès','Euronext Paris','luxe'],
  ['CFR.SW','Richemont (Cartier)','SIX','luxe'],
  ['RACE','Ferrari','NYSE','luxe'],
  ['OR.PA',"L'Oréal",'Euronext Paris','luxe'],
  ['KER.PA','Kering (Gucci)','Euronext Paris','luxe'],
  ['MONC.MI','Moncler','Milan','luxe'],
  ['EL.PA','EssilorLuxottica','Euronext Paris','luxe'],
  ['BRBY.L','Burberry','Londres','luxe'],
  ['TSLA','Tesla','Nasdaq','auto'],
  ['7203.T','Toyota','Tokyo','auto'],
  ['1211.HK','BYD','Hong Kong','auto'],
  ['VOW3.DE','Volkswagen','Xetra','auto'],
  ['MBG.DE','Mercedes-Benz','Xetra','auto'],
  ['BMW.DE','BMW','Xetra','auto'],
  ['STLAP.PA','Stellantis','Euronext Paris','auto'],
  ['F','Ford','NYSE','auto'],
  ['GM','General Motors','NYSE','auto'],
  ['RNO.PA','Renault','Euronext Paris','auto'],
  ['7267.T','Honda','Tokyo','auto'],
  ['AIR.PA','Airbus','Euronext Paris','aero'],
  ['GE','GE Aerospace','NYSE','aero'],
  ['RTX','RTX (Raytheon)','NYSE','aero'],
  ['LMT','Lockheed Martin','NYSE','aero'],
  ['BA','Boeing','NYSE','aero'],
  ['SAF.PA','Safran','Euronext Paris','aero'],
  ['NOC','Northrop Grumman','NYSE','aero'],
  ['GD','General Dynamics','NYSE','aero'],
  ['RHM.DE','Rheinmetall','Xetra','aero'],
  ['BA.L','BAE Systems','Londres','aero'],
  ['HO.PA','Thales','Euronext Paris','aero'],
  ['JPM','JPMorgan Chase','NYSE','fin'],
  ['BRK-B','Berkshire Hathaway','NYSE','fin'],
  ['V','Visa','NYSE','fin'],
  ['MA','Mastercard','NYSE','fin'],
  ['BAC','Bank of America','NYSE','fin'],
  ['1398.HK','ICBC','Hong Kong','fin'],
  ['HSBA.L','HSBC','Londres','fin'],
  ['GS','Goldman Sachs','NYSE','fin'],
  ['MS','Morgan Stanley','NYSE','fin'],
  ['BNP.PA','BNP Paribas','Euronext Paris','fin'],
  ['ALV.DE','Allianz','Xetra','fin'],
  ['SAN.MC','Santander','Madrid','fin'],
  ['SIE.DE','Siemens','Xetra','indus'],
  ['SU.PA','Schneider Electric','Euronext Paris','indus'],
  ['CAT','Caterpillar','NYSE','indus'],
  ['HON','Honeywell','Nasdaq','indus'],
  ['ABBN.SW','ABB','SIX','indus'],
  ['DE','Deere','NYSE','indus'],
  ['DG.PA','Vinci','Euronext Paris','indus'],
  ['AI.PA','Air Liquide','Euronext Paris','indus'],
  ['6501.T','Hitachi','Tokyo','indus'],
  ['UNP','Union Pacific','NYSE','indus'],
  ['TMUS','T-Mobile US','Nasdaq','telecom'],
  ['VZ','Verizon','NYSE','telecom'],
  ['T','AT&T','NYSE','telecom'],
  ['DTE.DE','Deutsche Telekom','Xetra','telecom'],
  ['0941.HK','China Mobile','Hong Kong','telecom'],
  ['9432.T','NTT','Tokyo','telecom'],
  ['ORA.PA','Orange','Euronext Paris','telecom'],
  ['VOD.L','Vodafone','Londres','telecom'],
  ['WMT','Walmart','NYSE','conso'],
  ['COST','Costco','Nasdaq','conso'],
  ['PG','Procter & Gamble','NYSE','conso'],
  ['KO','Coca-Cola','NYSE','conso'],
  ['PEP','PepsiCo','Nasdaq','conso'],
  ['NESN.SW','Nestlé','SIX','conso'],
  ['MCD',"McDonald's",'NYSE','conso'],
  ['HD','Home Depot','NYSE','conso'],
  ['ITX.MC','Inditex (Zara)','Madrid','conso'],
  ['BABA','Alibaba','NYSE','conso'],
  ['CA.PA','Carrefour','Euronext Paris','conso'],
  ['NVDA','Nvidia','Nasdaq','semis'],
  ['TSM','TSMC','NYSE','semis'],
  ['AVGO','Broadcom','Nasdaq','semis'],
  ['ASML.AS','ASML','Euronext Amsterdam','semis'],
  ['005930.KS','Samsung','Séoul','semis'],
  ['AMD','AMD','Nasdaq','semis'],
  ['QCOM','Qualcomm','Nasdaq','semis'],
  ['MU','Micron','Nasdaq','semis'],
  ['TXN','Texas Instruments','Nasdaq','semis'],
  ['ARM','Arm','Nasdaq','semis'],
  ['INTC','Intel','Nasdaq','semis'],
  ['NEE','NextEra Energy','NYSE','renouv'],
  ['IBE.MC','Iberdrola','Madrid','renouv'],
  ['FSLR','First Solar','Nasdaq','renouv'],
  ['ENPH','Enphase','Nasdaq','renouv'],
  ['VWS.CO','Vestas','Copenhague','renouv'],
  ['ORSTED.CO','Ørsted','Copenhague','renouv'],
  ['RWE.DE','RWE','Xetra','renouv'],
  ['EDPR.LS','EDP Renováveis','Lisbonne','renouv'],
  ['SEDG','SolarEdge','Nasdaq','renouv']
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
  const one = async ([s, short, place, sec]) => {
    try{
      const r = await summary(s);
      const p = r.price || {}, a = r.assetProfile || {}, d = r.summaryDetail || {}, f = r.financialData || {}, k = r.defaultKeyStatistics || {}, c = r.calendarEvents || {}, e = r.earnings || {};
      const rec = (r.recommendationTrend?.trend || []).find(t => t.period === '0m') || r.recommendationTrend?.trend?.[0];
      const it = {
        s, short, place, sec, name: p.longName || p.shortName || short, cur: p.currency, price: R(p.regularMarketPrice), prev: R(p.regularMarketPreviousClose), ch: R(p.regularMarketChangePercent) != null ? R(p.regularMarketChangePercent) * 100 : null,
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
  };
  for(let i = 0; i < COMPANIES.length; i += 4){ await Promise.all(COMPANIES.slice(i, i + 4).map(one)); await sleep(200); }
  await writeJSON('companies.json', { updated: new Date().toISOString(), source: 'Yahoo Finance (différé)', items });
  log(`entreprises : ${items.length - errs.length}/${COMPANIES.length}, erreurs : ${errs.join(', ') || 'aucune'}`);
  if(items.length === errs.length) throw new Error('aucune fiche récupérée');
  return { count: items.length - errs.length, note: errs.length ? `${errs.length} en erreur` : '' };
}
