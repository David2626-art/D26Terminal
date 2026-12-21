// Marchés : indices, matières premières, devises, taux (cotations différées de Yahoo Finance) + historique quotidien
import { get, readJSON, writeJSON, sleep } from './util.mjs';

export const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
// Yahoo demande un cookie de session et un jeton (« crumb »)
let YH = null;
export async function yahooSession(){
  if(YH) return YH;
  const r = await fetch('https://fc.yahoo.com/', { headers: { 'User-Agent': UA }, redirect: 'manual' }).catch(() => null);
  const ck = (r?.headers.getSetCookie?.() || []).map(c => c.split(';')[0]).join('; ');
  let crumb = '';
  try { const c = await fetch('https://query2.finance.yahoo.com/v1/test/getcrumb', { headers: { 'User-Agent': UA, Cookie: ck } }); if (c.ok) crumb = (await c.text()).trim(); } catch { }
  YH = { ck, crumb };
  return YH;
}
// Repli : Stooq (cotations et historique quotidiens)
const STQ = {'^GSPC':'^spx','^IXIC':'^ndq','^DJI':'^dji','^FCHI':'^cac','^GDAXI':'^dax','^FTSE':'^ukx','^N225':'^nkx','^HSI':'^hsi','GC=F':'gc.f','SI=F':'si.f','PL=F':'pl.f','HG=F':'hg.f','CL=F':'cl.f','BZ=F':'cb.f','NG=F':'ng.f','ZW=F':'zw.f','ZC=F':'zc.f','KC=F':'kc.f','CC=F':'cc.f','EURUSD=X':'eurusd','GBPUSD=X':'gbpusd','USDJPY=X':'usdjpy','USDCHF=X':'usdchf','AUDUSD=X':'audusd','USDCAD=X':'usdcad','NZDUSD=X':'nzdusd','EURGBP=X':'eurgbp','EURJPY=X':'eurjpy','EURCHF=X':'eurchf','USDCNY=X':'usdcny','BTC-USD':'btcusd','ETH-USD':'ethusd'};
async function stooqDaily(sym){
  const q = STQ[sym]; if(!q) throw new Error('pas de repli Stooq');
  const csv = await get(`https://stooq.com/q/d/l/?s=${encodeURIComponent(q)}&i=d`, { timeout: 12000 });
  const rows = csv.trim().split(/\r?\n/).slice(1).map(l => l.split(',')).filter(r => r.length >= 5 && !isNaN(+r[4]));
  if(!rows.length) throw new Error('Stooq vide');
  return rows.map(r => [r[0], +r[1], +r[2], +r[3], +r[4], +(r[5]||0)]);
}


export const SYMBOLS = [
  // [symbole, nom, catégorie, décimales]
  ['^GSPC', 'S&P 500', 'Indices', 2], ['^IXIC', 'Nasdaq', 'Indices', 2], ['^DJI', 'Dow Jones', 'Indices', 2], ['^RUT', 'Russell 2000', 'Indices', 2],
  ['^FCHI', 'CAC 40', 'Indices', 2], ['^GDAXI', 'DAX', 'Indices', 2], ['^STOXX50E', 'Euro Stoxx 50', 'Indices', 2], ['^FTSE', 'FTSE 100', 'Indices', 2],
  ['^N225', 'Nikkei 225', 'Indices', 2], ['^HSI', 'Hang Seng', 'Indices', 2], ['000001.SS', 'Shanghai', 'Indices', 2], ['^VIX', 'VIX (volatilité)', 'Indices', 2],
  ['GC=F', 'Or', 'Matières premières', 2], ['SI=F', 'Argent', 'Matières premières', 3], ['PL=F', 'Platine', 'Matières premières', 2], ['HG=F', 'Cuivre', 'Matières premières', 4],
  ['CL=F', 'Pétrole WTI', 'Matières premières', 2], ['BZ=F', 'Pétrole Brent', 'Matières premières', 2], ['NG=F', 'Gaz naturel', 'Matières premières', 3],
  ['ZW=F', 'Blé', 'Matières premières', 2], ['ZC=F', 'Maïs', 'Matières premières', 2], ['KC=F', 'Café', 'Matières premières', 2], ['CC=F', 'Cacao', 'Matières premières', 0],
  ['EURUSD=X', 'EUR/USD', 'Devises', 5], ['GBPUSD=X', 'GBP/USD', 'Devises', 5], ['USDJPY=X', 'USD/JPY', 'Devises', 3], ['USDCHF=X', 'USD/CHF', 'Devises', 5],
  ['AUDUSD=X', 'AUD/USD', 'Devises', 5], ['USDCAD=X', 'USD/CAD', 'Devises', 5], ['NZDUSD=X', 'NZD/USD', 'Devises', 5], ['EURGBP=X', 'EUR/GBP', 'Devises', 5],
  ['EURJPY=X', 'EUR/JPY', 'Devises', 3], ['EURCHF=X', 'EUR/CHF', 'Devises', 5], ['USDCNY=X', 'USD/CNY', 'Devises', 4], ['DX-Y.NYB', 'Dollar index (DXY)', 'Devises', 3],
  ['^IRX', 'Taux US 3 mois', 'Taux', 3], ['^FVX', 'Taux US 5 ans', 'Taux', 3], ['^TNX', 'Taux US 10 ans', 'Taux', 3], ['^TYX', 'Taux US 30 ans', 'Taux', 3],
  ['BTC-USD', 'Bitcoin', 'Crypto', 0], ['ETH-USD', 'Ethereum', 'Crypto', 2]
];
const fname = s => s.replace(/[^A-Za-z0-9]/g, '_');

export async function chart(sym, range, interval) {
  const S = await yahooSession();
  let err;
  for (const h of ['query2', 'query1']) {
    try {
      const j = await get(`https://${h}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=${range}&interval=${interval}&includePrePost=false${S.crumb ? '&crumb=' + encodeURIComponent(S.crumb) : ''}`, { type: 'json', timeout: 10000, headers: { 'User-Agent': UA, ...(S.ck ? { Cookie: S.ck } : {}) } });
      const r = j?.chart?.result?.[0]; if (!r) throw new Error(j?.chart?.error?.description || 'réponse vide');
      return r;
    } catch (e) { err = e; }
  }
  throw err;
}

// Cotations : toutes les 15 minutes
export async function quotes(log) {
  const prev = await readJSON('markets.json', { items: [] });
  const items = []; const errs = []; let lastErr = '';
  for (const [s, name, cat, dp] of SYMBOLS) {
    try {
      const r = await chart(s, '1d', '5m');
      const m = r.meta, q = r.indicators?.quote?.[0] || {};
      const closes = (q.close || []).map(v => v == null ? null : +v.toFixed(dp + 1));
      const pc = m.chartPreviousClose ?? m.previousClose;
      const price = m.regularMarketPrice;
      items.push({ s, name, cat, dp, price, prev: pc, ch: pc ? (price / pc - 1) * 100 : null, high: m.regularMarketDayHigh, low: m.regularMarketDayLow,
        t: m.regularMarketTime ? new Date(m.regularMarketTime * 1000).toISOString() : null, cur: m.currency, spark: closes.filter(v => v != null).filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 48)) === 0) });
    } catch (e) {
      try {
        const rows = await stooqDaily(s); const l = rows.at(-1), p = rows.at(-2);
        items.push({ s, name, cat, dp, price: l[4], prev: p?.[4], ch: p ? (l[4] / p[4] - 1) * 100 : null, high: l[2], low: l[3], t: new Date(l[0] + 'T22:00:00Z').toISOString(), spark: rows.slice(-30).map(r => r[4]), src: 'Stooq' });
      } catch (e2) {
        errs.push(s); lastErr = e.message; const old = prev.items.find(x => x.s === s); if (old) items.push({ ...old, stale: true });
      }
    }
    await sleep(120);
  }
  await writeJSON('markets.json', { updated: new Date().toISOString(), source: 'Yahoo Finance (différé)', items });
  log(`marchés : ${items.length - errs.length}/${SYMBOLS.length} cotations, erreurs : ${errs.join(', ') || 'aucune'}`);
  if (errs.length > SYMBOLS.length / 2) throw new Error(`${errs.length} cotations en erreur (${lastErr})`);
  return { count: items.length - errs.length, note: errs.length ? `${errs.length} en erreur` : '' };
}

// Historique quotidien (2 ans) : une fois par jour, fusionné sans doublon
export async function history(log) {
  let ok = 0; const errs = [];
  for (const [s, name, , dp] of SYMBOLS) {
    try {
      let rows;
      try {
        const r = await chart(s, '2y', '1d');
        const ts = r.timestamp || [], q = r.indicators?.quote?.[0] || {};
        rows = ts.map((t, i) => [new Date(t * 1000).toISOString().slice(0, 10), q.open?.[i], q.high?.[i], q.low?.[i], q.close?.[i], q.volume?.[i] || 0]).filter(r => r[4] != null);
      } catch (e) { rows = (await stooqDaily(s)).slice(-520); }
      rows = rows.map(r => [r[0], ...r.slice(1, 5).map(v => +(+v).toFixed(dp + 1)), r[5]]);
      const old = await readJSON(`history/${fname(s)}.json`, { rows: [] });
      const map = new Map(old.rows.map(r => [r[0], r])); rows.forEach(r => map.set(r[0], r));
      const merged = [...map.values()].sort((a, b) => a[0] < b[0] ? -1 : 1).slice(-1500);
      await writeJSON(`history/${fname(s)}.json`, { s, name, cols: ['date', 'open', 'high', 'low', 'close', 'volume'], rows: merged });
      ok++;
    } catch (e) { errs.push(s); }
    await sleep(200);
  }
  log(`historique : ${ok}/${SYMBOLS.length}`);
  if (!ok) throw new Error('aucun historique récupéré');
  return { count: ok, note: errs.length ? `${errs.length} en erreur` : '' };
}
