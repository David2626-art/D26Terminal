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
  ['ICSA', 'Inscriptions hebdomadaires au chômage', 'w'],
  ['RECPROUSM156N', 'Probabilité de récession (modèle Chauvet-Piger)', 'm'],
  ['DFEDTARU', 'Taux directeur Fed (haut de fourchette)', 'w'],
  ['ECBDFR', 'Taux de dépôt BCE', 'w'],
  ['IRSTCB01GBM156N', 'Taux directeur Banque d\'Angleterre', 'm'],
  ['IRSTCB01JPM156N', 'Taux directeur Banque du Japon', 'm'],
  ['IRSTCB01CHM156N', 'Taux directeur Banque nationale suisse', 'm'],
  ['IRSTCB01CAM156N', 'Taux directeur Banque du Canada', 'm'],
  ['IRSTCB01AUM156N', 'Taux directeur Banque de réserve d\'Australie', 'm'],
  ['IRSTCB01NZM156N', 'Taux directeur Banque de réserve de Nouvelle-Zélande', 'm']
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

export async function recession(log) {
  const prev = await readJSON('recession.json', { series: {} });
  const series = { ...prev.series }, errs = [];
  for (const [id, name, f] of SERIES) {
    try { let r = await fred(id); if (f === 'w') r = weekly(r); series[id] = { name, src: 'FRED', rows: r.map(([d, v]) => [d, +v.toFixed(3)]) }; }
    catch (e) { errs.push(id); }
  }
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
