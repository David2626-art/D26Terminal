// Calendrier économique mondial : Econoday (prévision, fourchette, précédent, résultat)
import { parse } from 'node-html-parser';
import { get, readJSON, writeJSON, etToUTC, num, sleep } from './util.mjs';

const BASE = 'https://global.econoday.com/';
const COUNTRY = {
  US: ['USD', 'États-Unis'], EZ: ['EUR', 'Zone euro'], DE: ['EUR', 'Allemagne'], FR: ['EUR', 'France'], IT: ['EUR', 'Italie'], ES: ['EUR', 'Espagne'],
  UK: ['GBP', 'Royaume-Uni'], JP: ['JPY', 'Japon'], CA: ['CAD', 'Canada'], CN: ['CNY', 'Chine'], AU: ['AUD', 'Australie'], NZ: ['NZD', 'Nouvelle-Zélande'],
  CH: ['CHF', 'Suisse'], HK: ['HKD', 'Hong Kong'], SG: ['SGD', 'Singapour'], KR: ['KRW', 'Corée du Sud'], TW: ['TWD', 'Taïwan'], IN: ['INR', 'Inde'], GL: ['', 'Monde']
};
const SKIP = /bill (auction|settlement|announcement)|note (auction|announcement)|bond auction|tips auction|frn|settlement|announcement$|money supply|balance sheet|rig count|sifma|early close|market holiday|bank holiday|equity settlement|bank reserve/i;

// Traduction française des noms d'indicateurs (du plus précis au plus général)
const FR = [
  [/^fomc meeting announcement|^fomc announcement/i, 'Décision de taux de la Fed'], [/fomc minutes/i, 'Compte rendu de la Fed (minutes)'],
  [/ecb (monetary policy )?announcement|ecb main refinancing/i, 'Décision de taux de la BCE'], [/boe announcement|bank of england announcement|mpc announcement/i, 'Décision de taux de la Banque d\'Angleterre'],
  [/boj announcement|bank of japan announcement/i, 'Décision de taux de la Banque du Japon'], [/boc announcement|bank of canada announcement/i, 'Décision de taux de la Banque du Canada'],
  [/rba (announcement|cash rate)/i, 'Décision de taux de la RBA'], [/rbnz announcement|rbnz (official )?cash rate/i, 'Décision de taux de la RBNZ'], [/snb (announcement|monetary policy)/i, 'Décision de taux de la BNS'],
  [/rba meeting minutes/i, 'Compte rendu de la RBA'], [/ecb account|ecb minutes/i, 'Compte rendu de la BCE'],
  [/employment situation/i, 'Rapport sur l\'emploi (NFP)'], [/adp/i, 'Emploi privé ADP'], [/jobless claims/i, 'Inscriptions hebdomadaires au chômage'], [/jolts/i, 'Offres d\'emploi (JOLTS)'],
  [/unemployment rate/i, 'Taux de chômage'], [/labour market|labor market|employment report/i, 'Marché du travail'],
  [/core pce|personal income and outlays/i, 'Revenus, dépenses et inflation PCE'], [/tokyo cpi/i, 'Inflation de Tokyo'], [/hicp flash|cpi flash|flash hicp/i, 'Inflation (estimation flash)'],
  [/hicp/i, 'Inflation (IPCH)'], [/cpi/i, 'Inflation (IPC)'], [/ppi/i, 'Prix à la production'], [/import (and export )?prices/i, 'Prix à l\'importation'],
  [/gdp/i, 'PIB'], [/retail sales/i, 'Ventes au détail'], [/industrial production/i, 'Production industrielle'], [/industrial profits/i, 'Profits industriels'],
  [/durable goods/i, 'Commandes de biens durables'], [/factory orders/i, 'Commandes à l\'industrie'], [/trade balance|international trade|merchandise trade/i, 'Balance commerciale'],
  [/ism manufacturing/i, 'ISM manufacturier'], [/ism services/i, 'ISM des services'], [/manufacturing pmi/i, 'PMI manufacturier'], [/services pmi/i, 'PMI des services'], [/composite pmi/i, 'PMI composite'], [/pmi/i, 'Indice PMI'],
  [/consumer confidence/i, 'Confiance des consommateurs'], [/consumer sentiment/i, 'Moral des consommateurs (Michigan)'], [/zew/i, 'Indice ZEW'], [/ifo/i, 'Climat des affaires Ifo'], [/tankan/i, 'Enquête Tankan'],
  [/business (confidence|climate)/i, 'Confiance des entreprises'], [/new home sales/i, 'Ventes de logements neufs'], [/existing home sales/i, 'Ventes de logements anciens'], [/pending home sales/i, 'Promesses de vente immobilières'],
  [/housing starts/i, 'Mises en chantier'], [/building permits/i, 'Permis de construire'], [/case-shiller|house price/i, 'Prix de l\'immobilier'], [/mortgage applications/i, 'Demandes de prêts immobiliers'],
  [/eia petroleum|crude oil/i, 'Stocks de pétrole (EIA)'], [/natural gas/i, 'Stocks de gaz naturel (EIA)'], [/api weekly oil/i, 'Stocks de pétrole (API)'],
  [/chicago fed national activity/i, 'Indice d\'activité de la Fed de Chicago'], [/richmond fed/i, 'Indice manufacturier de la Fed de Richmond'], [/philadelphia fed|philly fed/i, 'Indice de la Fed de Philadelphie'],
  [/empire state/i, 'Indice Empire State (New York)'], [/kansas city fed/i, 'Indice de la Fed de Kansas City'], [/dallas fed/i, 'Indice de la Fed de Dallas'],
  [/consumer credit/i, 'Crédit à la consommation'], [/corporate profits/i, 'Profits des entreprises'], [/public sector finances/i, 'Finances publiques'], [/current account/i, 'Balance courante'],
  [/cbi/i, 'Enquête CBI'], [/beige book/i, 'Livre beige de la Fed'], [/atlanta fed business inflation/i, 'Anticipations d\'inflation des entreprises (Fed d\'Atlanta)'],
  [/inflation expectations/i, 'Anticipations d\'inflation'], [/wages|average earnings/i, 'Salaires'], [/m3|money supply/i, 'Masse monétaire']
];
const frName = n => {
  for (const [re, f] of FR) if (re.test(n)) return f;
  const sp = n.match(/^(.*?)\s+(speaks|speech|testifies|testimony|remarks|press conference)\b/i);
  if (sp) return (/testif/i.test(sp[2]) ? 'Audition de ' : /press/i.test(sp[2]) ? 'Conférence de presse de ' : 'Discours de ') + sp[1].replace(/^Fed (Chair|Vice Chair|Governor|President)\s*/i, '').replace(/^ECB (President|Chief Economist)\s*/i, '').replace(/^BoE Governor\s*/i, '');
  return n;
};

// Type d'indicateur et sens « bon pour la devise »
function kindOf(n) {
  if (/announcement|cash rate|decision|minutes|account|beige|speaks|speech|testif|remarks|press conference/i.test(n)) return 'cb';
  if (/cpi|pce|hicp|ppi|inflation|price index|import prices|wages|earnings/i.test(n)) return 'infl';
  if (/unemployment|jobless|claims|employment|payroll|adp|jolts|labou?r/i.test(n)) return 'jobs';
  if (/confidence|sentiment|zew|ifo|tankan|business climate/i.test(n)) return 'sent';
  if (/home|housing|building|mortgage|house/i.test(n)) return 'housing';
  if (/oil|gas|petroleum/i.test(n)) return 'energy';
  return 'growth';
}
const upOf = label => /unemployment|claims|jobless|deficit|borrowing|inventor|stocks|continuing/i.test(label) ? -1 : 1;

const mondayOf = d => { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); const w = (x.getUTCDay() + 6) % 7; x.setUTCDate(x.getUTCDate() - w); return x; };

function parseWeek(html, monday) {
  const root = parse(html);
  const out = [];
  // Les colonnes (dans l'ordre) vont du lundi au vendredi, puis le week-end
  const first = root.querySelector('td.events');
  const cols = first ? first.parentNode.childNodes.filter(n => n.tagName === 'TD') : [];
  cols.forEach((td, i) => {
    const day = new Date(monday); day.setUTCDate(day.getUTCDate() + Math.min(i, 5));
    td.querySelectorAll('div.econoevents').forEach(div => {
      const a = div.querySelector('a'); if (!a) return;
      const raw = a.text.replace(/\s+/g, ' ').trim();
      const m = raw.match(/^([A-Z]{2}):\s*(.+)$/); if (!m) return;
      const [, cc, name] = m;
      if (SKIP.test(name)) return;
      const star = /\bstar\b/.test(div.getAttribute('class') || '') ? 3 : /djstar/.test(div.getAttribute('class') || '') ? 2 : 1;
      const cons = !!div.querySelector('.consensus-img');
      const tm = (div.querySelector('.evnt_dt')?.text || '').trim();
      out.push({ cc, name, imp: star, cons, time: tm, day: day.toISOString().slice(0, 10), href: new URL(a.getAttribute('href'), BASE).href });
    });
  });
  return out;
}

function parseEvent(html) {
  const root = parse(html);
  const rel = root.querySelector('td.econo-releaseinfo')?.text.replace(/\s+/g, ' ') || '';
  const m = rel.match(/Released On (\d+)\/(\d+)\/(\d{4}) (\d+):(\d+):\d+ (AM|PM)(?: For (.+))?/i);
  let t = null, period = '';
  if (m) { let h = +m[4] % 12; if (/PM/i.test(m[6])) h += 12; t = etToUTC(+m[3], +m[1], +m[2], h, +m[5]); period = (m[7] || '').trim(); }
  const title = root.querySelector('.econo-reportname')?.text.trim() || '';
  const rows = [];
  for (const tb of root.querySelectorAll('table.actual_consensus_box')) {
    const trs = tb.querySelectorAll('tr'); if (trs.length < 2) continue;
    const head = trs[0].querySelectorAll('td,th').map(c => c.text.replace(/\s+/g, ' ').trim().toLowerCase());
    const col = k => head.findIndex(h => h === k);
    const ci = { prior: col('prior'), rev: col('prior revised'), cons: col('consensus'), range: col('consensus range'), act: col('actual') };
    for (const tr of trs.slice(1)) {
      const c = tr.querySelectorAll('td').map(x => x.text.replace(/\s+/g, ' ').trim());
      if (!c[0] || c.length < 2) continue;
      const g = i => i >= 0 ? (c[i] || '') : '';
      const prior = num(g(ci.rev)) || num(g(ci.prior));
      const cons = num(g(ci.cons)), act = num(g(ci.act));
      let lo = null, hi = null;
      const rg = g(ci.range).match(/(.+?)\s+to\s+(.+)/i); if (rg) { lo = num(rg[1]); hi = num(rg[2]); }
      const u = (act || cons || prior || lo || {}).u || '';
      rows.push({ label: c[0], u, pre: (prior || cons || {}).p || '', prev: prior?.v ?? null, fc: cons?.v ?? null, lo: lo?.v ?? null, hi: hi?.v ?? null, actual: act?.v ?? null, up: upOf(c[0]) });
    }
    if (rows.length) break;
  }
  return { t, period, title, rows };
}


// ---------- FXStreet : liste complète des annonces (mêmes données qu'Investing.com : prévision, précédent, résultat) ----------
const FX_CUR = ['USD','EUR','GBP','JPY','CHF','CAD','AUD','NZD','CNY'];
const FX_CC = { US:'US', EMU:'EZ', EU:'EZ', DE:'DE', FR:'FR', IT:'IT', ES:'ES', UK:'UK', GB:'UK', JP:'JP', CH:'CH', CA:'CA', AU:'AU', NZ:'NZ', CN:'CN' };
const FX_IMP = { HIGH: 3, MEDIUM: 2, LOW: 1 };

const FXTR = [
  [/^CFTC (.+?) NC Net Positions$/i, 'Positions spéculatives nettes CFTC : $1'],
  [/^(\d+)-Month Bill Auction$/i, 'Adjudication bons du Trésor à $1 mois'], [/^(\d+)-Week Bill Auction$/i, 'Adjudication bons du Trésor à $1 semaines'],
  [/^(\d+)-(?:Year|y) (?:Note|Bond|Bund|Gilt|BTP|Bonos|OAT)? ?Auction$/i, 'Adjudication obligations à $1 ans'],
  [/^EIA Crude Oil Stocks Change$/i, 'Stocks de pétrole brut (EIA)'], [/^EIA Gasoline Stocks Change$/i, "Stocks d'essence (EIA)"], [/^EIA Distillate Stocks Change$/i, 'Stocks de distillats (EIA)'], [/^EIA Heating Oil Stocks Change$/i, 'Stocks de fioul (EIA)'], [/^EIA Natural Gas Storage Change$/i, 'Stocks de gaz naturel (EIA)'],
  [/^Baker Hughes US Oil Rig Count$/i, 'Forages pétroliers US (Baker Hughes)'],
  [/Core Harmonized Index of Consumer Prices/i, 'IPCH de base'], [/Harmonized Index of Consumer Prices/i, 'IPCH (inflation harmonisée)'],
  [/Core Consumer Price Index/i, 'IPC de base'], [/Consumer Price Index/i, 'IPC (inflation)'], [/Core Personal Consumption Expenditures/i, 'PCE de base'], [/Personal Consumption Expenditures/i, 'PCE'],
  [/Producer Price Index/i, 'Prix à la production'], [/Gross Domestic Product Annualized/i, 'PIB annualisé'], [/Gross Domestic Product/i, 'PIB'],
  [/Nonfarm Payrolls/i, 'Emplois non agricoles (NFP)'], [/ADP Employment Change/i, 'Emplois privés ADP'], [/Unemployment Rate/i, 'Taux de chômage'], [/Initial Jobless Claims/i, 'Inscriptions au chômage'], [/Continuing Jobless Claims/i, 'Inscriptions continues au chômage'],
  [/Average Hourly Earnings/i, 'Salaire horaire moyen'], [/Average Weekly Hours/i, 'Heures travaillées par semaine'], [/(Labor Force )?Participation Rate/i, 'Taux de participation'], [/Net Change in Employment/i, "Variation de l'emploi"], [/Employment Change/i, "Variation de l'emploi"], [/Labor Cash Earnings/i, 'Salaires'], [/Challenger Job Cuts/i, 'Licenciements annoncés (Challenger)'], [/JOLTS Job Openings/i, "Offres d'emploi JOLTS"],
  [/Retail Sales/i, 'Ventes au détail'], [/Industrial Production/i, 'Production industrielle'], [/Trade Balance/i, 'Balance commerciale'], [/Current Account/i, 'Balance courante'], [/Capacity Utilization/i, 'Utilisation des capacités'],
  [/Wholesale Inventories/i, 'Stocks des grossistes'], [/Retail Inventories/i, 'Stocks des détaillants'], [/Business Inventories/i, 'Stocks des entreprises'],
  [/Durable Goods Orders/i, 'Commandes de biens durables'], [/Factory Orders/i, 'Commandes industrielles'], [/Construction Spending/i, 'Dépenses de construction'], [/Construction Output/i, 'Production dans la construction'],
  [/Housing Starts/i, 'Mises en chantier'], [/Building Permits/i, 'Permis de construire'], [/Existing Home Sales/i, 'Ventes de logements anciens'], [/New Home Sales/i, 'Ventes de logements neufs'], [/Pending Home Sales/i, 'Promesses de ventes de logements'], [/Housing Price Index/i, 'Prix des logements (FHFA)'],
  [/Michigan Consumer Sentiment Index/i, 'Moral des ménages du Michigan'], [/Michigan Consumer Expectations Index/i, 'Attentes des ménages du Michigan'], [/UoM (\d+)-year Consumer Inflation Expectation/i, "Anticipations d'inflation à $1 an(s) (Michigan)"],
  [/Consumer Confidence/i, 'Confiance des consommateurs'], [/Industrial Confidence/i, "Confiance dans l'industrie"], [/Business Confidence/i, 'Confiance des entreprises'], [/Economic Sentiment Indicator/i, 'Sentiment économique'], [/Services Sentiment/i, 'Confiance dans les services'],
  [/Manufacturing PMI/i, 'PMI manufacturier'], [/Services PMI/i, 'PMI des services'], [/Composite PMI/i, 'PMI composite'], [/Non-Manufacturing PMI/i, 'PMI non manufacturier'],
  [/Leading Economic Index/i, 'Indicateur avancé'], [/Coincident Index/i, 'Indicateur coïncident'], [/Monetary Base/i, 'Base monétaire'], [/Money Supply/i, 'Masse monétaire'], [/Foreign Currency Reserves/i, 'Réserves de change'],
  [/Total Vehicle Sales/i, 'Ventes de véhicules'], [/Redbook Index/i, 'Indice Redbook (ventes)'], [/Foreign Bond Investment/i, 'Investissements étrangers en obligations'], [/Foreign Investment in Japan Stocks/i, 'Investissements étrangers en actions japonaises'],
  [/GDT Price Index/i, 'Prix des enchères laitières (GDT)'], [/RBA Commodity Index SDR/i, 'Indice des matières premières RBA'], [/ANZ Commodity Price/i, 'Prix des matières premières ANZ'], [/EU leaders summit/i, 'Sommet des dirigeants de l\'UE'],
  [/Interest Rate Decision/i, 'Décision de taux'], [/Monetary Policy Statement/i, 'Communiqué de politique monétaire'], [/Meeting Minutes|Minutes/i, 'Compte rendu'], [/Press Conference/i, 'Conférence de presse'], [/^(.+?)['’]s Speech$/i, 'Discours : $1'], [/^(.+?) Speech$/i, 'Discours : $1'], [/^(.+?) Speaks$/i, 'Discours : $1'],
  [/Imports/i, 'Importations'], [/Exports/i, 'Exportations'],
  [/^Unemployment$/i, 'Chômage'], [/U6 Underemployment Rate/i, 'Taux de sous-emploi U6'], [/ILO Unemployment/i, 'Chômage (BIT)'], [/Prices Paid/i, ': prix payés'], [/New Orders Index/i, ': nouvelles commandes'], [/Employment Index/i, ': emploi'],
  [/Budget Balance/i, 'Solde budgétaire'], [/(\d+)-(?:Month|y) (?:Letras|Obligaciones|BTF|BOT) Auction/i, 'Adjudication à $1 mois/ans'], [/API Weekly Crude Oil Stock/i, 'Stocks de pétrole brut (API)'], [/MBA Mortgage Applications/i, 'Demandes de prêts immobiliers (MBA)'],
  [/MPC Vote Rate Cut/i, 'vote : baisse de taux'], [/MPC Vote Rate Hike/i, 'vote : hausse de taux'], [/MPC Vote Rate Unchanged/i, 'vote : taux inchangés'], [/Monetary Policy Report/i, 'Rapport de politique monétaire'], [/Monetary Policy Summary/i, 'Résumé de politique monétaire'], [/Summary of Opinions/i, 'Résumé des opinions'],
  [/Unit Labor Costs/i, 'Coûts unitaires du travail'], [/Nonfarm Productivity/i, 'Productivité'], [/Consumer Credit Change/i, 'Crédit à la consommation'], [/^Real /i, ''], [/Sentix Investor Confidence/i, 'Confiance des investisseurs Sentix'], [/Eurogroup Meeting/i, "Réunion de l'Eurogroupe"], [/ECB['’]s /i, 'BCE : '], [/Fed['’]s /i, 'Fed : '], [/BoE['’]s /i, 'BoE : '], [/BoJ['’]s /i, 'BoJ : '],
  [/\(MoM\)/g, '(sur 1 mois)'], [/\(YoY\)/g, '(sur 1 an)'], [/\(QoQ\)/g, '(sur 1 trimestre)'], [/\bs\.a\b/gi, 'cvs'],
];
const fxName = n => { let t = n; for (const [re, v] of FXTR) t = t.replace(re, v); t = t.replace(/\s{2,}/g, ' ').trim(); return t === n ? frName(n) : t };

export async function fxstreet(from, to){
  const q = ['LOW', 'MEDIUM', 'HIGH'].map(v => 'volatilities=' + v).join('&');
  const url = `https://calendar-api.fxstreet.com/en/api/v1/eventDates/${from.toISOString().slice(0, 19)}Z/${to.toISOString().slice(0, 19)}Z?${q}`;
  const j = await get(url, { type: 'json', timeout: 30000, headers: { Origin: 'https://www.fxstreet.com', Referer: 'https://www.fxstreet.com/' } });
  if (!Array.isArray(j)) throw new Error('réponse FXStreet inattendue');
  const out = [];
  for (const f of j) {
    if (!FX_CUR.includes(f.currencyCode)) continue;
    const imp = FX_IMP[f.volatility]; if (!imp) continue;
    const t = Date.parse(f.dateUtc); if (!isFinite(t)) continue;
    const cc = FX_CC[f.countryCode] || ({ USD:'US', EUR:'EZ', GBP:'UK', JPY:'JP', CHF:'CH', CAD:'CA', AUD:'AU', NZD:'NZ', CNY:'CN' })[f.currencyCode];
    const [, country] = COUNTRY[cc] || ['', f.countryCode];
    let name = String(f.name || '').trim();
    const nameFr0 = fxName(name);
    const EZN = { FI:'Finlande', AT:'Autriche', IE:'Irlande', PT:'Portugal', GR:'Grèce', NL:'Pays-Bas', BE:'Belgique', SK:'Slovaquie', SI:'Slovénie', LT:'Lituanie', LV:'Lettonie', EE:'Estonie', CY:'Chypre', MT:'Malte', LU:'Luxembourg', HR:'Croatie' };
    const nameFr = ['DE', 'FR', 'IT', 'ES'].includes(cc) ? `${country} : ${nameFr0}` : f.currencyCode === 'EUR' && EZN[f.countryCode] ? `${EZN[f.countryCode]} : ${nameFr0}` : nameFr0;
    const u = f.unit === '%' ? '%' : (f.unit || '').toUpperCase() === 'B' ? 'B' : (f.unit || '').toUpperCase() === 'M' ? 'M' : (f.unit || '').toUpperCase() === 'K' ? 'K' : '';
    const pre = /^[$€£¥]$/.test(f.unit || '') ? f.unit : '';
    const uu = pre ? 'B' : u; // montants en devise : FXStreet les donne en milliards
    const has = f.actual != null || f.consensus != null || f.previous != null;
    out.push({ id: 'fx:' + f.id, cc, cur: f.currencyCode, country, name, nameFr, kind: f.isSpeech ? 'cb' : kindOf(name), imp, cons: f.consensus != null,
      t: new Date(t).toISOString(), day: new Date(t).toISOString().slice(0, 10), timeTxt: f.isAllDay ? 'Toute la journée' : '', period: '', tentative: !!f.isTentative,
      rows: has ? [{ label: name, u: uu, pre, prev: f.revised ?? f.previous ?? null, fc: f.consensus ?? null, lo: null, hi: null, actual: f.actual ?? null, up: upOf(name), better: f.isBetterThanExpected }] : [],
      fetched: new Date().toISOString(), src: 'https://www.fxstreet.com/economic-calendar', fx: true });
  }
  return out;
}

export async function calendar(log) {
  const prev = await readJSON('calendar.json', { events: [] });
  const cache = new Map(prev.events.map(e => [e.id, e]));
  const now = Date.now();
  const weeks = [mondayOf(new Date(now - 864e5 * 3)), mondayOf(new Date(now)), mondayOf(new Date(now + 7 * 864e5))];
  // Rattrapage progressif : jusqu'à 8 semaines passées, 2 semaines manquantes par passage (sert à la heatmap fondamentale)
  const haveWeek = w => prev.events.some(e => mondayOf(new Date(e.day + 'T12:00:00Z')).getTime() === w.getTime());
  const missing = [...Array(8)].map((_, i) => mondayOf(new Date(now - (i + 1) * 7 * 864e5))).filter(w => !haveWeek(w)).slice(0, 2);
  weeks.unshift(...missing);
  const uniq = [...new Map(weeks.map(w => [w.toISOString(), w])).values()];
  const found = [];
  for (const w of uniq) {
    const url = `${BASE}byweek?cust=global&day=${w.getUTCDate()}&month=${w.getUTCMonth() + 1}&year=${w.getUTCFullYear()}`;
    const html = await get(url);
    const ev = parseWeek(html, w);
    if (!ev.length) throw new Error('page semaine Econoday sans événement : structure changée ?');
    found.push(...ev);
    await sleep(500);
  }
  let fetched = 0, errors = 0;
  const t0 = Date.now();
  const one = async e => {
    const id = (e.href.match(/fid=(\d+)/) || [])[1] || (e.cc + e.name + e.day);
    const old = cache.get(id);
    const t = old?.t ? Date.parse(old.t) : Date.parse(e.day + 'T12:00:00Z');
    const near = now > t - 30 * 6e4 && now < t + 4 * 36e5;
    const stale = !old || now - Date.parse(old.fetched || 0) > (e.imp >= 2 ? 6 : 24) * 36e5;
    const missingActual = old && t < now && old.rows?.some(r => r.actual == null) && now < t + 48 * 36e5;
    let d = old;
    if ((stale || (near && old?.rows?.some(r => r.actual == null)) || missingActual) && Date.now() - t0 < 4 * 6e4) {
      try { const p = parseEvent(await get(e.href)); d = { ...p, fetched: new Date().toISOString() }; fetched++; }
      catch (err) { errors++; if (!old) d = { t: null, rows: [], fetched: null }; }
    }
    const [cur, country] = COUNTRY[e.cc] || ['', e.cc];
    return { id, cc: e.cc, cur, country, name: e.name, nameFr: frName(e.name), kind: kindOf(e.name), imp: e.imp, cons: e.cons,
      t: d?.t || null, day: e.day, timeTxt: e.time, period: d?.period || '', rows: d?.rows || [], fetched: d?.fetched || null, src: e.href };
  };
  // priorité : les plus importants et les plus proches d'abord
  const order = found.slice().sort((a, b) => b.imp - a.imp || Math.abs(Date.parse(a.day) - now) - Math.abs(Date.parse(b.day) - now));
  const events = [];
  for (let i = 0; i < order.length; i += 5) { events.push(...await Promise.all(order.slice(i, i + 5).map(one))); await sleep(150); }
  // Complément : les annonces que la page Econoday ne contient pas (calendrier ForexFactory, gratuit)
  let ffAdded = 0;
  try {
    const CC = { USD:'US', EUR:'EZ', GBP:'UK', JPY:'JP', CAD:'CA', AUD:'AU', NZD:'NZ', CHF:'CH', CNY:'CN' };
    const IMP = { High: 3, Medium: 2, Low: 1 };
    const ff = [];
    for (const w of ['thisweek', 'nextweek']) { try { const j = await get(`https://nfs.faireconomy.media/ff_calendar_${w}.json`, { type: 'json', timeout: 15000 }); if (Array.isArray(j)) ff.push(...j) } catch {} }
    for (const f of ff) {
      const imp = IMP[f.impact], cc = CC[f.country]; if (!imp || !cc) continue;
      const t = Date.parse(f.date); if (!isFinite(t)) continue;
      const [cur, country] = COUNTRY[cc] || [f.country, cc];
      const dup = events.some(e => e.cur === cur && e.t && Math.abs(Date.parse(e.t) - t) <= 20 * 6e4);
      if (dup) continue;
      const fc = num(f.forecast || ''), pv = num(f.previous || ''), ac = num(f.actual || '');
      const id = 'ff:' + cur + ':' + new Date(t).toISOString().slice(0, 16) + ':' + f.title;
      events.push({ id, cc, cur, country, name: f.title, nameFr: frName(f.title), kind: kindOf(f.title), imp, cons: !!fc,
        t: new Date(t).toISOString(), day: new Date(t).toISOString().slice(0, 10), timeTxt: '', period: '',
        rows: (fc || pv || ac) ? [{ label: f.title, u: (fc || pv || ac || {}).u || '', pre: (fc || pv || {}).p || '', prev: pv?.v ?? null, fc: fc?.v ?? null, lo: null, hi: null, actual: ac?.v ?? null, up: upOf(f.title) }] : [],
        fetched: new Date().toISOString(), src: 'https://www.forexfactory.com/calendar', ff: true });
      ffAdded++;
    }
  } catch (e) { log('ForexFactory : ' + e.message); }
  // Liste des annonces : FXStreet (complète, comme Investing.com). Econoday ne sert plus qu'aux fourchettes min / max.
  let final = events, fxN = 0, rng = 0;
  try {
    const fx = await fxstreet(new Date(mondayOf(new Date(now)).getTime() - 8 * 7 * 864e5), new Date(mondayOf(new Date(now)).getTime() + 14 * 864e5));
    if (fx.length >= 50) {
      for (const e of fx) {
        const r = e.rows[0]; if (!r || r.fc == null) continue;
        for (const o of events) {
          if (o.ff || o.cur !== e.cur || !o.t || Math.abs(Date.parse(o.t) - Date.parse(e.t)) > 15 * 6e4) continue;
          const x = o.rows.find(x => x.fc != null && Math.abs(x.fc - r.fc) < 1e-9 && (x.lo != null || x.hi != null));
          if (x) { r.lo = x.lo; r.hi = x.hi; rng++; break }
        }
      }
      final = fx; fxN = fx.length;
    } else log('FXStreet : seulement ' + fx.length + ' annonces, on garde Econoday');
  } catch (e) { log('FXStreet : ' + e.message) }
  // Archive : on garde les publications passées des 75 derniers jours (sans doublons)
  const keep = new Map(final.map(e => [e.id, e]));
  for (const o of prev.events) if (!keep.has(o.id) && o.t && now - Date.parse(o.t) < 75 * 864e5 && (!fxN || o.fx)) keep.set(o.id, o);
  const all = [...keep.values()].sort((a, b) => (Date.parse(a.t || a.day) - Date.parse(b.t || b.day)));
  await writeJSON('calendar.json', { updated: new Date().toISOString(), source: fxN ? 'FXStreet (min / max : Econoday)' : 'Econoday + ForexFactory', events: all });
  log(`calendrier : ${fxN} annonces FXStreet (${rng} avec min/max Econoday), ${events.length} Econoday/FF, ${fetched} pages lues, ${errors} erreurs`);
  if (errors > 15) throw new Error(`${errors} fiches d'événement illisibles`);
  return { count: all.length, note: `${fetched} fiches mises à jour` };
}
