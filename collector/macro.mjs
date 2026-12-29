// Taux officiels et statistiques macroéconomiques (sources officielles uniquement)
import { get, readJSON, writeJSON, sleep } from './util.mjs';

// ---------- BCE (Data Portal, SDMX JSON) ----------
async function ecb(key, n = 60) {
  const j = await get(`https://data-api.ecb.europa.eu/service/data/${key}?format=jsondata&lastNObservations=${n}&detail=dataonly`, { type: 'json', timeout: 40000 });
  const ser = Object.values(j.dataSets[0].series)[0];
  const dates = j.structure.dimensions.observation[0].values.map(v => v.id);
  return Object.entries(ser.observations).map(([i, v]) => [dates[+i], v[0]]).filter(x => x[1] != null).sort((a, b) => a[0] < b[0] ? -1 : 1);
}

// ---------- Trésor américain : courbe des taux officielle ----------
async function ustCurve() {
  const out = [];
  const now = new Date();
  for (const k of [1, 0]) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - k, 1));
    const ym = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const xml = await get(`https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value_month=${ym}`);
    for (const e of xml.match(/<m:properties>[\s\S]*?<\/m:properties>/g) || []) {
      const date = (e.match(/<d:NEW_DATE[^>]*>([^<]+)</) || [])[1]?.slice(0, 10);
      const pts = {};
      for (const m of e.matchAll(/<d:BC_(\d+)(MONTH|YEAR)[^>]*>([^<]+)</g)) pts[m[1] + (m[2] === 'MONTH' ? 'M' : 'A')] = +m[3];
      if (date) out.push({ date, pts });
    }
  }
  out.sort((a, b) => a.date < b.date ? -1 : 1);
  return out;
}

// ---------- Ministère des Finances japonais : taux des obligations d'État ----------
async function jgb() {
  const csv = await get('https://www.mof.go.jp/english/policy/jgbs/reference/interest_rate/jgbcme.csv');
  const lines = csv.trim().split(/\r?\n/);
  const hi = lines.findIndex(l => /10Y/.test(l)); if (hi < 0) throw new Error('CSV JGB illisible');
  const head = lines[hi].split(',');
  const rows = lines.slice(hi + 1).map(l => l.split(',')).filter(r => r.length > 5 && /\d/.test(r[1]));
  const last = rows.slice(-30).map(r => ({ date: r[0].replace(/\//g, '-'), pts: Object.fromEntries(head.slice(1).map((h, i) => [h.trim().replace('Y', 'A'), parseFloat(r[i + 1])]).filter(x => !isNaN(x[1]))) }));
  return last;
}

export async function rates(log) {
  const out = { updated: new Date().toISOString(), series: {}, curves: {}, errors: [] };
  const tasks = {
    ecb_dfr: () => ecb('FM/B.U2.EUR.4F.KR.DFR.LEV', 30), ecb_mro: () => ecb('FM/B.U2.EUR.4F.KR.MRR_FR.LEV', 30),
    ea_2y: () => ecb('YC/B.U2.EUR.4F.G_N_C.SV_C_YM.SR_2Y', 260), ea_10y: () => ecb('YC/B.U2.EUR.4F.G_N_C.SV_C_YM.SR_10Y', 260),
    ea_aaa_10y: () => ecb('YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y', 260),
    fr_10y: () => ecb('IRS/M.FR.L.L40.CI.0000.EUR.N.Z', 36), de_10y: () => ecb('IRS/M.DE.L.L40.CI.0000.EUR.N.Z', 36),
    it_10y: () => ecb('IRS/M.IT.L.L40.CI.0000.EUR.N.Z', 36), es_10y: () => ecb('IRS/M.ES.L.L40.CI.0000.EUR.N.Z', 36),
    eurusd_ref: () => ecb('EXR/D.USD.EUR.SP00.A', 260)
  };
  // La BCE répond parfois lentement : séries en parallèle, valeurs précédentes conservées en cas d'échec
  await Promise.all(Object.entries(tasks).map(async ([k, f], i) => { await sleep(i * 300); try { out.series[k] = await f() } catch (e) { out.errors.push(`${k}: ${e.message}`) } }));
  try { out.curves.US = await ustCurve() } catch (e) { out.errors.push('US Treasury: ' + e.message) }
  try { out.curves.JP = await jgb() } catch (e) { out.errors.push('JGB: ' + e.message) }
  const prev = await readJSON('rates.json', null);
  if (prev) { for (const k in prev.series) out.series[k] ||= prev.series[k]; for (const k in prev.curves) out.curves[k] ||= prev.curves[k]; }
  await writeJSON('rates.json', out);
  log(`taux : ${Object.keys(out.series).length} séries, erreurs : ${out.errors.join(' | ') || 'aucune'}`);
  if (Object.keys(out.series).length < 3) throw new Error(out.errors.join(' | '));
  return { count: Object.keys(out.series).length + Object.keys(out.curves).length, note: out.errors.length ? out.errors.length + ' séries en erreur' : '' };
}

// ---------- Statistiques : Eurostat (zone euro et pays) ----------
async function eurostat(ds, params, geos) {
  const variants = [params]; if (params.unit) { const { unit, ...rest } = params; variants.push(rest) }
  for (const geo of geos) for (const pv of variants) {
    try {
      const q = new URLSearchParams({ format: 'JSON', lang: 'en', geo, sinceTimePeriod: ds === 'namq_10_gdp' ? '2021-Q1' : '2022-01', ...pv });
      const j = await get(`https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/${ds}?${q}`, { type: 'json' });
      const idx = j.dimension.time.category.index;
      const rows = Object.entries(idx).map(([p, i]) => [p, j.value[i] ?? j.value[String(i)]]).filter(r => r[1] != null).sort((a, b) => a[0] < b[0] ? -1 : 1);
      if (rows.length) return { geo, rows };
    } catch (e) { }
  }
  throw new Error(`${ds} indisponible`);
}

// ---------- Statistiques : BLS (États-Unis) ----------
async function bls() {
  const y = new Date().getUTCFullYear();
  const j = await get('https://api.bls.gov/publicAPI/v2/timeseries/data/', { type: 'json', method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ seriesid: ['CUUR0000SA0', 'CUUR0000SA0L1E', 'LNS14000000', 'CES0000000001', 'CES0500000003'], startyear: String(y - 3), endyear: String(y) }) });
  if (j.status !== 'REQUEST_SUCCEEDED') throw new Error((j.message || []).join(' ') || 'BLS refusé');
  const S = {};
  for (const s of j.Results.series) S[s.seriesID] = s.data.filter(d => /^M\d\d$/.test(d.period) && d.period !== 'M13').map(d => [`${d.year}-${d.period.slice(1)}`, parseFloat(d.value)]).sort((a, b) => a[0] < b[0] ? -1 : 1);
  const yoy = a => a.map(([p, v], i) => { const o = a.find(x => x[0] === `${+p.slice(0, 4) - 1}${p.slice(4)}`); return o ? [p, +((v / o[1] - 1) * 100).toFixed(2)] : null }).filter(Boolean);
  const diff = a => a.slice(1).map(([p, v], i) => [p, Math.round(v - a[i][1])]);
  return {
    cpi: yoy(S.CUUR0000SA0 || []), core: yoy(S.CUUR0000SA0L1E || []), unemp: S.LNS14000000 || [], nfp: diff(S.CES0000000001 || []), wages: yoy(S.CES0500000003 || [])
  };
}

export async function macro(log) {
  const prev = await readJSON('macro.json', { countries: {} });
  const C = prev.countries || {}; const errs = [];
  try {
    const b = await bls();
    C.US = { name: 'États-Unis', src: 'BLS (Bureau of Labor Statistics)', ind: {
      cpi: { label: 'Inflation (IPC), sur un an', u: '%', rows: b.cpi }, core: { label: 'Inflation hors énergie et alimentation, sur un an', u: '%', rows: b.core },
      unemp: { label: 'Taux de chômage', u: '%', rows: b.unemp }, nfp: { label: 'Créations d\'emplois (NFP), sur un mois', u: 'K', rows: b.nfp },
      wages: { label: 'Salaire horaire moyen, sur un an', u: '%', rows: b.wages } } };
  } catch (e) { errs.push('BLS: ' + e.message) }
  const EU = [['EA', 'Zone euro', ['EA', 'EA21', 'EA20']], ['FR', 'France', ['FR']], ['DE', 'Allemagne', ['DE']], ['IT', 'Italie', ['IT']], ['ES', 'Espagne', ['ES']]];
  for (const [code, name, geos] of EU) {
    const ind = {};
    const add = async (k, label, u, ds, params) => { try { ind[k] = { label, u, rows: (await eurostat(ds, params, geos)).rows } } catch (e) { errs.push(`${code} ${k}`) } await sleep(200) };
    await add('cpi', 'Inflation (IPCH), sur un an', '%', 'prc_hicp_minr', { coicop18: 'TOTAL', unit: 'RCH_A' });
    await add('core', 'Inflation hors énergie et alimentation, sur un an', '%', 'prc_hicp_minr', { coicop18: 'TOT_X_NRG_FOOD', unit: 'RCH_A' });
    await add('unemp', 'Taux de chômage', '%', 'une_rt_m', { s_adj: 'SA', age: 'TOTAL', sex: 'T', unit: 'PC_ACT' });
    await add('gdp', 'Croissance du PIB, sur un trimestre', '%', 'namq_10_gdp', { unit: 'CLV_PCH_PRE', s_adj: 'SCA', na_item: 'B1GQ' });
    if (Object.keys(ind).length) C[code] = { name, src: 'Eurostat', ind: { ...(C[code]?.ind || {}), ...ind } };
  }
  await writeJSON('macro.json', { updated: new Date().toISOString(), countries: C, errors: errs });
  log(`macro : ${Object.keys(C).length} pays, erreurs : ${errs.join(', ') || 'aucune'}`);
  if (!Object.keys(C).length) throw new Error(errs.join(' | '));
  return { count: Object.values(C).reduce((s, c) => s + Object.keys(c.ind).length, 0), note: errs.length ? errs.length + ' séries en erreur' : '' };
}
