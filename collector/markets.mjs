// Marchés : indices, matières premières, devises, taux (cotations différées de Yahoo Finance) + historique quotidien
import { get, readJSON, writeJSON, sleep } from './util.mjs';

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

async function chart(sym, range, interval) {
  const hosts = ['query1', 'query2'];
  let err;
  for (const h of hosts) {
    try {
      const j = await get(`https://${h}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=${range}&interval=${interval}&includePrePost=false`, { type: 'json' });
      const r = j?.chart?.result?.[0]; if (!r) throw new Error(j?.chart?.error?.description || 'réponse vide');
      return r;
    } catch (e) { err = e; }
  }
  throw err;
}

// Cotations : toutes les 15 minutes
export async function quotes(log) {
  const prev = await readJSON('markets.json', { items: [] });
  const items = []; const errs = [];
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
      errs.push(s); const old = prev.items.find(x => x.s === s); if (old) items.push({ ...old, stale: true });
    }
    await sleep(120);
  }
  await writeJSON('markets.json', { updated: new Date().toISOString(), source: 'Yahoo Finance (différé)', items });
  log(`marchés : ${items.length - errs.length}/${SYMBOLS.length} cotations, erreurs : ${errs.join(', ') || 'aucune'}`);
  if (errs.length > SYMBOLS.length / 2) throw new Error(`${errs.length} cotations en erreur`);
  return { count: items.length - errs.length, note: errs.length ? `${errs.length} en erreur` : '' };
}

// Historique quotidien (2 ans) : une fois par jour, fusionné sans doublon
export async function history(log) {
  let ok = 0; const errs = [];
  for (const [s, name, , dp] of SYMBOLS) {
    try {
      const r = await chart(s, '2y', '1d');
      const ts = r.timestamp || [], q = r.indicators?.quote?.[0] || {};
      const rows = ts.map((t, i) => [new Date(t * 1000).toISOString().slice(0, 10), q.open?.[i], q.high?.[i], q.low?.[i], q.close?.[i], q.volume?.[i] || 0])
        .filter(r => r[4] != null).map(r => [r[0], ...r.slice(1, 5).map(v => +(+v).toFixed(dp + 1)), r[5]]);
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
