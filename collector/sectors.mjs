// Performance des secteurs (fonds indiciels sectoriels) : jour, semaine, mois — Yahoo Finance, différé
import { writeJSON, sleep } from './util.mjs';
import { chart } from './markets.mjs';

export const SECTORS = {
  US: [['XLK','Technologie'],['XLC','Communication'],['XLY','Consommation (loisirs, auto…)'],['XLP','Consommation de base'],['XLF','Banques et finance'],['XLV','Santé'],['XLE','Énergie'],['XLI','Industrie'],['XLB','Matériaux'],['XLU','Services publics'],['XLRE','Immobilier'],['SMH','Semi-conducteurs']],
  EU: [['EXV3.DE','Technologie'],['EXV1.DE','Banques'],['EXH5.DE','Assurance'],['EXH2.DE','Services financiers'],['EXV4.DE','Santé'],['EXH1.DE','Pétrole et gaz'],['EXV5.DE','Automobile'],['EXH4.DE','Industrie'],['EXV6.DE','Ressources minières'],['EXV7.DE','Chimie'],['EXH3.DE','Agroalimentaire'],['EXH7.DE','Luxe et produits de consommation'],['EXH8.DE','Distribution'],['EXV9.DE','Voyages et loisirs'],['EXV8.DE','Construction'],['EXV2.DE','Télécoms'],['EXH9.DE','Services publics'],['EXH6.DE','Médias']]
};
export async function sectors(log) {
  const out = { updated: new Date().toISOString(), source: 'Yahoo Finance (fonds sectoriels SPDR et iShares STOXX Europe 600, différé)', zones: {} }; const errs = [];
  for (const [z, L] of Object.entries(SECTORS)) {
    out.zones[z] = [];
    for (const [s, n] of L) {
      try {
        const c = await chart(s, '3mo', '1d'); const q = c.indicators?.quote?.[0] || {}, ts = c.timestamp || [];
        const cl = ts.map((t, i) => [new Date(t * 1000).toISOString().slice(0, 10), q.close?.[i]]).filter(x => x[1] != null);
        const px = c.meta?.regularMarketPrice ?? cl.at(-1)[1], prev = c.meta?.chartPreviousClose && cl.length < 2 ? c.meta.chartPreviousClose : (cl.at(-1)[0] === new Date((c.meta?.regularMarketTime || 0) * 1000).toISOString().slice(0, 10) ? cl.at(-2)?.[1] : cl.at(-1)[1]);
        const back = k => cl.length > k ? cl[cl.length - 1 - k][1] : cl[0][1];
        out.zones[z].push({ s, n, px, d: (px / prev - 1) * 100, w: (px / back(5) - 1) * 100, m: (px / back(21) - 1) * 100, spark: cl.slice(-30).map(x => +x[1].toFixed(2)) });
      } catch (e) { errs.push(s); }
      await sleep(120);
    }
  }
  await writeJSON('sectors.json', out);
  log(`secteurs : ${Object.values(out.zones).flat().length} fonds, erreurs : ${errs.join(', ') || 'aucune'}`);
  if (!Object.values(out.zones).flat().length) throw new Error('aucun secteur');
  return { count: Object.values(out.zones).flat().length, note: errs.length ? `${errs.length} en erreur` : '' };
}
