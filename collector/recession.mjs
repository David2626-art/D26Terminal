// Indicateurs de récession à long terme : FRED (Réserve fédérale de Saint-Louis, officiel et gratuit) + S&P 500 mensuel depuis 1950 (Yahoo)
import { get, readJSON, writeJSON } from './util.mjs';
import { chart } from './markets.mjs';

// [identifiant FRED, nom, fréquence de stockage]
const SERIES = [
  ['T10Y3M', 'Écart de taux 10 ans − 3 mois', 'w'],
  ['T10Y2Y', 'Écart de taux 10 ans − 2 ans', 'w'],
  ['USREC', 'Récessions américaines (NBER)', 'm'],
  ['SAHMREALTIME', 'Règle de Sahm', 'm'],
  ['BAMLH0A0HYM2', 'Prime de risque des obligations à haut rendement', 'w'],
  ['UNRATE', 'Taux de chômage US', 'm'],
  ['FEDFUNDS', 'Taux directeur de la Fed', 'm'],
  ['DGS10', 'Taux US 10 ans', 'w'],
  ['DGS3MO', 'Taux US 3 mois', 'w'],
  ['DGS2', 'Taux US 2 ans', 'w'],
  ['DGS5', 'Taux US 5 ans', 'w'],
  ['DGS30', 'Taux US 30 ans', 'w'],
  ['CPIAUCSL', 'Indice des prix US', 'm'],
  ['ICSA', 'Inscriptions hebdomadaires au chômage', 'w'],
  ['RECPROUSM156N', 'Probabilité de récession (modèle Chauvet-Piger)', 'm'],
  ['DFEDTARU', 'Taux directeur Fed (haut de fourchette)', 'w'],
  ['ECBDFR', 'Taux de dépôt BCE', 'w']
];

async function fred(id) {
  const csv = await get(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}`, { timeout: 30000, headers: { 'User-Agent': 'Mozilla/5.0 D26Terminal' } });
  const rows = csv.trim().split(/\r?\n/).slice(1).map(l => l.split(',')).filter(r => r[1] && r[1] !== '.' && !isNaN(+r[1])).map(r => [r[0], +r[1]]);
  if (!rows.length) throw new Error('série vide');
  return rows;
}
// une valeur par semaine (la dernière de la semaine) pour alléger le fichier
function weekly(rows) {
  const out = []; let key = '';
  for (const r of rows) { const d = new Date(r[0] + 'T00:00:00Z'); const k = new Date(d - ((d.getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10); if (k === key) out[out.length - 1] = r; else { out.push(r); key = k; } }
  return out;
}

// Taux directeurs de toutes les grandes banques centrales : Banque des règlements internationaux (BRI), source officielle et gratuite
async function bisPolicy(log) {
  const areas = 'US+XM+GB+JP+CH+CA+AU+NZ', urls = [
    `https://stats.bis.org/api/v2/data/dataflow/BIS/WS_CBPOL/1.0/M.${areas}?startPeriod=2010-01&format=csv`,
    `https://stats.bis.org/api/v1/data/WS_CBPOL/M.${areas}?startPeriod=2010-01&format=csv`,
    `https://stats.bis.org/api/v1/data/BIS,WS_CBPOL,1.0/M.${areas}/all?startPeriod=2010-01&format=csv`
  ];
  for (const u of urls) {
    try {
      const csv = await get(u, { timeout: 30000, headers: { 'User-Agent': 'Mozilla/5.0 D26Terminal', Accept: 'text/csv' } });
      const lines = csv.trim().split(/\r?\n/), head = lines[0].split(',').map(h => h.replace(/"/g, '').trim());
      const ia = head.findIndex(h => /REF_AREA/i.test(h)), it = head.findIndex(h => /TIME_PERIOD/i.test(h)), iv = head.findIndex(h => /OBS_VALUE/i.test(h));
      if (ia < 0 || it < 0 || iv < 0) throw new Error('colonnes absentes');
      const out = {};
      lines.slice(1).forEach(l => { const c = l.split(',').map(x => x.replace(/"/g, '').trim()); const a = c[ia].split(':')[0], v = +c[iv]; if (!isFinite(v) || c[iv] === '') return; (out[a] ||= []).push([c[it].length === 7 ? c[it] + '-01' : c[it], v]); });
      if (Object.keys(out).length < 4) throw new Error('trop peu de pays');
      Object.values(out).forEach(r => r.sort((x, y) => x[0] < y[0] ? -1 : 1));
      return out;
    } catch (e) { log(`BRI : échec ${u.split('?')[0].slice(-40)} (${e.message})`); }
  }
  // repli : la même base de la BRI via DBnomics (miroir gratuit)
  const out = {};
  for (const a of areas.split('+')) {
    try {
      const j = await get(`https://api.db.nomics.world/v22/series/BIS/WS_CBPOL/M.${a}?observations=1&format=json`, { type: 'json', timeout: 25000 });
      const d = j?.series?.docs?.[0]; if (!d) continue;
      out[a] = d.period.map((p, i) => [p.length === 7 ? p + '-01' : p, d.value[i]]).filter(r => typeof r[1] === 'number' && r[0] >= '2010');
    } catch (e) { log(`DBnomics ${a} : ${e.message}`); }
  }
  return Object.keys(out).length >= 4 ? out : null;
}

export async function recession(log) {
  const prev = await readJSON('recession.json', { series: {} });
  const series = Object.fromEntries(Object.entries(prev.series || {}).filter(([k]) => k.startsWith('CB_') || SERIES.some(x => x[0] === k))), errs = [];
  for (const [id, name, f] of SERIES) {
    try { let r = await fred(id); if (f === 'w') r = weekly(r); series[id] = { name, src: 'FRED', rows: r.map(([d, v]) => [d, +v.toFixed(3)]) }; }
    catch (e) { errs.push(id); }
  }
  const bis = await bisPolicy(log);
  if (bis) Object.entries(bis).forEach(([a, rows]) => { series['CB_' + a] = { name: 'Taux directeur ' + a, src: 'BRI', rows }; });
  else errs.push('BRI');
  // la BRI (ou son miroir) peut avoir des mois de retard : on complète avec les décisions de taux du calendrier
  try {
    const ch = await readJSON('calhist.json', { events: [] });
    const DEC = { US: ['US', /^Fed Interest Rate Decision/i], XM: ['EZ', /^ECB (Main Refinancing Operations Rate|Deposit Facility Rate)/i], GB: ['UK', /^BoE Interest Rate Decision/i], JP: ['JP', /^BoJ Interest Rate Decision/i],
      CH: ['CH', /^SNB Interest Rate Decision/i], CA: ['CA', /^BoC Interest Rate Decision/i], AU: ['AU', /^RBA Interest Rate Decision/i], NZ: ['NZ', /^RBNZ Interest Rate Decision/i] };
    const month = new Date().toISOString().slice(0, 7);
    for (const [a, [cc, re]] of Object.entries(DEC)) {
      const S = series['CB_' + a]; if (!S?.rows?.length) continue;
      let ev = ch.events.filter(e => e[1] === cc && re.test(e[2]) && Number.isFinite(e[3]));
      if (a === 'XM') { const names = [...new Set(ev.map(e => e[2]))], lastV = S.rows.at(-1)[1]; const pick = names.map(n => [n, ev.filter(e => e[2] === n)]).sort((x, y) => Math.abs((x[1][0]?.[5] ?? x[1][0]?.[3]) - lastV) - Math.abs((y[1][0]?.[5] ?? y[1][0]?.[3]) - lastV))[0]; ev = pick ? pick[1] : [] }
      if (!ev.length) continue;
      let m = S.rows.at(-1)[0].slice(0, 7), v = S.rows.at(-1)[1];
      while (m < month) {
        const d = new Date(m + '-01T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1); m = d.toISOString().slice(0, 7);
        const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString();
        const last = ev.filter(e => e[0] < end).at(-1); if (last) v = last[3];
        S.rows.push([m + '-01', v]);
      }
      S.src = 'BRI + décisions récentes (FXStreet)';
    }
  } catch (e) { log('complément des taux directeurs : ' + e.message) }
  try {
    const c = await chart('^GSPC', 'max', '1mo'); const ts = c.timestamp || [], q = c.indicators?.quote?.[0] || {};
    const rows = ts.map((t, i) => [new Date(t * 1000).toISOString().slice(0, 10), q.close?.[i]]).filter(r => r[1] != null).map(r => [r[0], +r[1].toFixed(2)]);
    if (rows.length > 100) series.SPX = { name: 'S&P 500 (mensuel)', src: 'Yahoo Finance', rows };
  } catch (e) { errs.push('SPX'); }
  await writeJSON('recession.json', { updated: new Date().toISOString(), source: 'FRED (Réserve fédérale de Saint-Louis), NBER, Yahoo Finance', series });
  log(`récession : ${Object.keys(series).length} séries, erreurs : ${errs.join(', ') || 'aucune'}`);
  if (errs.length === SERIES.length + 1) throw new Error('aucune série récupérée');
  return { count: Object.keys(series).length - 0, note: errs.length ? `${errs.length} en erreur` : '' };
}
