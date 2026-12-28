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


// ---------- Investing.com (widget public officiel) : semaine en cours ----------
const INV_URL = 'https://sslecal2.investing.com/?columns=exc_flags,exc_currency,exc_importance,exc_actual,exc_forecast,exc_previous&importance=1,2,3&countries=5,72,4,35,12,6,25,43,37,22,17,10,26&calType=week&timeZone=55&lang=5';
const INV_CC = { 'United States':'US', 'Euro Zone':'EZ', 'Euro_Zone':'EZ', Germany:'DE', France:'FR', Italy:'IT', Spain:'ES', 'United Kingdom':'UK', United_Kingdom:'UK', Japan:'JP', Switzerland:'CH', Canada:'CA', Australia:'AU', 'New Zealand':'NZ', New_Zealand:'NZ', China:'CN' };
const CUR_CC = { USD:'US', EUR:'EZ', GBP:'UK', JPY:'JP', CHF:'CH', CAD:'CA', AUD:'AU', NZD:'NZ', CNY:'CN' };
function numFr(s){ let t = String(s || '').replace(/&nbsp;|\s/g, '').trim(); if(!t) return null; if(t.includes(',') && t.includes('.')) t = t.replace(/\./g, ''); return num(t.replace(/,/g, '.')) }
function kindFr(n){
  if (/taux d'intérêt|taux directeur|décision|procès-verbal|minutes|discours|conférence de presse|témoigne|rapport sur la politique/i.test(n)) return 'cb';
  if (/ipc|prix|inflation|pce|salaire|rémunération|revenu moyen/i.test(n)) return 'infl';
  if (/chômage|emploi|inscriptions|nfp|adp|jolts|licenciement|embauche/i.test(n)) return 'jobs';
  if (/confiance|sentiment|zew|ifo|tankan|climat des affaires|moral/i.test(n)) return 'sent';
  if (/logement|immobili|construction|permis de bâtir|hypothéc/i.test(n)) return 'housing';
  if (/pétrole|brut|gaz|essence|baker hughes/i.test(n)) return 'energy';
  return 'growth';
}
const upFr = n => /chômage|inscriptions|déficit|stocks|licenciement/i.test(n) ? -1 : 1;
const strip = h => h.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
async function investingWeek(){
  const html = await get(INV_URL, { timeout: 25000 });
  const rows = html.split(/<tr\b/).slice(1).filter(r => /id="eventRowId_\d+"/.test(r));
  const out = [];
  for (const r of rows) {
    const id = r.match(/id="eventRowId_(\d+)"/)[1];
    const ts = (r.match(/event_timestamp="([^"]+)"/) || [])[1]; if (!ts) continue;
    const t = Date.parse(ts.replace(' ', 'T') + 'Z'); if (!isFinite(t)) continue;
    const td = cls => { const m = r.match(new RegExp('<td[^>]*class="[^"]*\\b' + cls + '\\b[^"]*"[^>]*>([\\s\\S]*?)</td>')); return m ? m[1] : '' };
    const cur = strip(td('flagCur')); if (!CUR_CC[cur]) continue;
    const flag = (td('flagCur').match(/ceFlags\s+([A-Za-z_ ]+?)"/) || [])[1] || '';
    const sent = td('sentiment'); if (/férié|Holiday/i.test(strip(sent))) continue;
    const imp = (sent.match(/grayFullBullishIcon/g) || []).length || 1;
    const cc = INV_CC[flag.trim()] || CUR_CC[cur];
    let name = strip(td('event'));
    if (['DE', 'FR', 'IT', 'ES'].includes(cc)) name = COUNTRY[cc][1] + ' : ' + name;
    const ac = numFr(strip(td('act'))), fc = numFr(strip(td('fore'))), pv = numFr(strip(td('prev')));
    const [, country] = COUNTRY[cc] || ['', cc];
    out.push({ id: 'inv:' + id, cc, cur, country, name, nameFr: name, kind: kindFr(name), imp, cons: !!fc,
      t: new Date(t).toISOString(), day: new Date(t).toISOString().slice(0, 10), timeTxt: '', period: '',
      rows: (fc || pv || ac) ? [{ label: name, u: (fc || pv || ac || {}).u || '', pre: (fc || pv || ac || {}).p || '', prev: pv?.v ?? null, fc: fc?.v ?? null, lo: null, hi: null, actual: ac?.v ?? null, up: upFr(name) }] : [],
      fetched: new Date().toISOString(), src: 'https://fr.investing.com/economic-calendar/', inv: true });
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
  // Semaine en cours : données Investing.com (elles remplacent Econoday + ForexFactory sur cette semaine)
  let invN = 0;
  const wk0 = mondayOf(new Date(now)).getTime(), wk1 = wk0 + 7 * 864e5;
  const inWeek = e => { const x = Date.parse(e.t || (e.day + 'T12:00:00Z')); return x >= wk0 && x < wk1 };
  let final = events;
  try {
    const inv = await investingWeek();
    if (inv.length >= 20) {
      // on garde la fourchette min/max d'Econoday quand le même chiffre est retrouvé (même devise, même heure, même prévision)
      for (const e of inv) {
        const r = e.rows[0]; if (!r) continue;
        const m = events.find(o => !o.ff && !o.inv && o.cur === e.cur && o.t && Math.abs(Date.parse(o.t) - Date.parse(e.t)) <= 10 * 6e4 && o.rows.some(x => x.fc != null && r.fc != null && Math.abs(x.fc - r.fc) < 1e-9 && (x.lo != null || x.hi != null)));
        if (m) { const x = m.rows.find(x => x.fc != null && Math.abs(x.fc - r.fc) < 1e-9); r.lo = x.lo; r.hi = x.hi }
      }
      final = [...events.filter(e => !inWeek(e)), ...inv]; invN = inv.length;
      const smp = inv.filter(e => e.rows[0]?.prev != null).slice(0, 3).map(e => `${e.cur} ${e.name} → act ${e.rows[0].actual} / prév ${e.rows[0].fc} / préc ${e.rows[0].prev}${e.rows[0].lo != null ? ' / min ' + e.rows[0].lo : ''}`);
      log('Investing exemples : ' + smp.join(' | '));
    } else log('Investing : seulement ' + inv.length + ' événements lus, on garde Econoday');
  } catch (e) { log('Investing : ' + e.message) }
  // Archive : on garde les publications passées des 60 derniers jours (sans doublons)
  const keep = new Map(final.map(e => [e.id, e]));
  for (const o of prev.events) if (!keep.has(o.id) && o.t && now - Date.parse(o.t) < 75 * 864e5 && !(invN && inWeek(o) && !o.inv)) keep.set(o.id, o);
  const all = [...keep.values()].sort((a, b) => (Date.parse(a.t || a.day) - Date.parse(b.t || b.day)));
  await writeJSON('calendar.json', { updated: new Date().toISOString(), source: invN ? 'Investing.com (semaine en cours) + Econoday' : 'Econoday + ForexFactory', events: all });
  log(`calendrier : ${invN} événements Investing.com cette semaine, ${events.length} Econoday/ForexFactory, ${fetched} pages lues, ${errors} erreurs`);
  if (errors > 15) throw new Error(`${errors} fiches d'événement illisibles`);
  return { count: all.length, note: `${fetched} fiches mises à jour` };
}
