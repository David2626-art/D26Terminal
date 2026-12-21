// Positionnement des spéculateurs (COT) : CFTC, rapport officiel hebdomadaire (futures seulement)
import { get, writeJSON } from './util.mjs';

export const COT = [
  // [code CFTC, nom, catégorie, sens : +1 si une position longue = pari sur la hausse de la devise face au dollar]
  ['099741', 'Euro (EUR)', 'Devises'], ['096742', 'Livre sterling (GBP)', 'Devises'], ['097741', 'Yen (JPY)', 'Devises'], ['092741', 'Franc suisse (CHF)', 'Devises'],
  ['090741', 'Dollar canadien (CAD)', 'Devises'], ['232741', 'Dollar australien (AUD)', 'Devises'], ['112741', 'Dollar néo-zélandais (NZD)', 'Devises'], ['095741', 'Peso mexicain (MXN)', 'Devises'],
  ['098662', 'Dollar index (DXY)', 'Devises'], ['088691', 'Or', 'Matières premières'], ['084691', 'Argent', 'Matières premières'], ['085692', 'Cuivre', 'Matières premières'],
  ['067651', 'Pétrole WTI', 'Matières premières'], ['023651', 'Gaz naturel', 'Matières premières'], ['13874A', 'S&P 500 (E-mini)', 'Indices'], ['209742', 'Nasdaq 100 (E-mini)', 'Indices'],
  ['124603', 'Dow Jones (E-mini)', 'Indices'], ['043602', 'Obligations US 10 ans', 'Taux'], ['020601', 'Obligations US 30 ans', 'Taux'], ['133741', 'Bitcoin', 'Crypto']
];

export async function cot(log) {
  const codes = COT.map(c => `'${c[0]}'`).join(',');
  const since = new Date(Date.now() - 400 * 864e5).toISOString().slice(0, 10);
  const url = `https://publicreporting.cftc.gov/resource/6dca-aqww.json?$select=cftc_contract_market_code,report_date_as_yyyy_mm_dd,open_interest_all,noncomm_positions_long_all,noncomm_positions_short_all,comm_positions_long_all,comm_positions_short_all,change_in_noncomm_long_all,change_in_noncomm_short_all&$where=${encodeURIComponent(`cftc_contract_market_code in(${codes}) AND report_date_as_yyyy_mm_dd > '${since}'`)}&$order=report_date_as_yyyy_mm_dd DESC&$limit=5000`;
  const rows = await get(url, { type: 'json', timeout: 40000 });
  if (!Array.isArray(rows) || !rows.length) throw new Error('réponse CFTC vide');
  const items = COT.map(([code, name, cat]) => {
    const r = rows.filter(x => x.cftc_contract_market_code === code).sort((a, b) => a.report_date_as_yyyy_mm_dd < b.report_date_as_yyyy_mm_dd ? -1 : 1);
    if (!r.length) return null;
    const hist = r.map(x => ({ d: x.report_date_as_yyyy_mm_dd.slice(0, 10), net: +x.noncomm_positions_long_all - +x.noncomm_positions_short_all, comm: +x.comm_positions_long_all - +x.comm_positions_short_all, oi: +x.open_interest_all }));
    const l = r.at(-1), long = +l.noncomm_positions_long_all, short = +l.noncomm_positions_short_all;
    const nets = hist.map(h => h.net), mn = Math.min(...nets), mx = Math.max(...nets);
    return { code, name, cat, date: hist.at(-1).d, long, short, net: long - short, pctLong: +(long / (long + short) * 100).toFixed(1),
      chg: +l.change_in_noncomm_long_all - +l.change_in_noncomm_short_all, oi: +l.open_interest_all, commNet: hist.at(-1).comm,
      range: mx > mn ? +((long - short - mn) / (mx - mn) * 100).toFixed(0) : 50, hist: hist.slice(-52).map(h => [h.d, h.net]) };
  }).filter(Boolean);
  await writeJSON('cot.json', { updated: new Date().toISOString(), source: 'CFTC — Commitments of Traders (futures seulement)', report: items[0]?.date, items });
  log(`COT : ${items.length} marchés, rapport du ${items[0]?.date}`);
  return { count: items.length, note: `rapport du ${items[0]?.date}` };
}
