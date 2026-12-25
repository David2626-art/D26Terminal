// Santé des économies : indicateurs clés par pays (OCDE, base « Key Short-Term Economic Indicators », officielle et gratuite)
import { get, readJSON, writeJSON } from './util.mjs';

const AREAS = ['USA', 'EA20', 'GBR', 'JPN', 'CAN', 'AUS', 'NZL', 'CHE', 'CHN', 'FRA', 'DEU'];
const FLOW = 'OECD.SDD.STES,DSD_KEI@DF_KEI,4.0';
// indicateurs gardés (repérés par leur libellé OCDE) : on ignore le reste pour garder un fichier léger
const KEEP = /gross domestic product|consumer price|unemployment|industrial production|production of total industry|total industry|production in industry|retail trade|consumer confidence|business confidence|composite leading|long-term interest|short-term interest|exports|imports|current account|hourly earnings|employment/i;

function parseCSV(t) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur.replace(/\r$/, '')); rows.push(row); row = []; cur = ''; } else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}

export async function health(log) {
  const prev = await readJSON('health.json', { countries: {} });
  let csv = null, used = '';
  // la clé a un nombre de dimensions fixe : on essaie les longueurs possibles (la bonne répond, les autres sont refusées)
  for (let n = 7; n <= 11 && !csv; n++) {
    const key = AREAS.join('+') + '.'.repeat(n - 1);
    const url = `https://sdmx.oecd.org/public/rest/data/${FLOW}/${key}?startPeriod=2017-01&format=csvfilewithlabels`;
    try { const t = await get(url, { timeout: 90000, headers: { 'User-Agent': 'Mozilla/5.0 D26Terminal', Accept: 'application/vnd.sdmx.data+csv' } }); if (/REF_AREA/.test(t.slice(0, 2000))) { csv = t; used = `${n} dimensions`; } }
    catch (e) { /* mauvaise longueur de clé ou service indisponible */ }
  }
  if (!csv) throw new Error('OCDE : aucune réponse exploitable');
  const R = parseCSV(csv), H = R[0].map(h => h.trim());
  const ix = k => H.findIndex(h => h === k);
  const iA = ix('REF_AREA'), iM = ix('MEASURE'), iML = H.findIndex((h, i) => i > iM && /Measure/i.test(h) && !/unit/i.test(h)), iT = ix('TRANSFORMATION'), iTL = H.findIndex((h, i) => i > iT && /Transformation/i.test(h)),
        iU = ix('UNIT_MEASURE'), iUL = H.findIndex((h, i) => i > iU && /Unit of measure/i.test(h)), iF = ix('FREQ'), iP = ix('TIME_PERIOD'), iV = ix('OBS_VALUE'), iAd = ix('ADJUSTMENT'), iAc = ix('ACTIVITY');
  const C = {};
  for (const r of R.slice(1)) {
    if (r.length < H.length - 2) continue;
    const label = (r[iML] || r[iM] || '').trim(); if (!KEEP.test(label)) continue;
    const v = +r[iV]; if (r[iV] === '' || !isFinite(v)) continue;
    const id = [r[iM], r[iU], r[iT], r[iAd], r[iAc], r[iF]].join('|');
    const c = (C[r[iA]] ||= {}), s = (c[id] ||= { m: r[iM], label, unit: (r[iUL] || r[iU] || '').trim(), tr: r[iT], trLabel: (r[iTL] || r[iT] || '').trim(), adj: r[iAd], act: r[iAc], freq: r[iF], rows: [] });
    let p = r[iP]; const q = p.match(/^(\d{4})-Q(\d)$/); if (q) p = `${q[1]}-${String(q[2] * 3 - 2).padStart(2, '0')}`;
    s.rows.push([p.length === 7 ? p + '-01' : p, +v.toFixed(3)]);
  }
  Object.values(C).forEach(c => Object.values(c).forEach(s => s.rows.sort((a, b) => a[0] < b[0] ? -1 : 1)));
  const countries = { ...prev.countries, ...C };
  await writeJSON('health.json', { updated: new Date().toISOString(), source: 'OCDE (Key Short-Term Economic Indicators)', countries });
  const n = Object.values(C).reduce((s, c) => s + Object.keys(c).length, 0);
  log(`santé des économies : ${Object.keys(C).length} pays, ${n} séries (${used})`);
  if (!n) throw new Error('OCDE : aucune série reconnue');
  return { count: n, note: used };
}
