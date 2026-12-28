// Chef d'orchestre du robot : lance chaque collecte à sa fréquence, enregistre l'état de chaque source
import { readJSON, writeJSON } from './util.mjs';
import { calendar } from './calendar.mjs';
import { cbTable, kalshi, polymarket, cbFeeds } from './banks.mjs';
import { quotes, history } from './markets.mjs';
import { rates, macro } from './macro.mjs';
import { news } from './news.mjs';
import { cot } from './cot.mjs';
import { companies } from './companies.mjs';
import { recession } from './recession.mjs';
import { sectors } from './sectors.mjs';
import { sentiment } from './sentiment.mjs';
import { health } from './health.mjs';

// every : minutes entre deux collectes ; publication : rythme de publication de la donnée à la source
export const JOBS = [
  { id: 'news', label: 'Actualités économiques, marchés et géopolitique', cat: 'Actualités', every: 15, fn: news, official: false,
    sources: 'Le Monde, France 24, BFM, CNBC, MarketWatch, Yahoo Finance, FXStreet, Investing, BBC, Al Jazeera, Fed, BCE, BoE (flux RSS)', publication: 'En continu' },
  { id: 'quotes', label: 'Indices, matières premières, devises, taux US', cat: 'Marchés', every: 15, fn: quotes, official: false,
    sources: 'Yahoo Finance (cotations différées d\'environ 15 min)', publication: 'En continu pendant les séances' },
  { id: 'calendar', label: 'Calendrier économique mondial (prévisions, fourchettes, résultats)', cat: 'Calendrier', every: 30, fn: calendar, official: false,
    sources: 'Econoday (consensus des économistes) — résultats publiés par les instituts officiels', publication: 'À chaque publication' },
  { id: 'kalshi', label: 'Probabilités du marché pour la Fed', cat: 'Banques centrales', every: 60, fn: kalshi, official: false,
    sources: 'Kalshi (marché régulé par la CFTC)', publication: 'En continu' },
  { id: 'polymarket', label: 'Probabilités du marché BCE, BoE, BoJ, BoC', cat: 'Banques centrales', every: 120, fn: polymarket, official: false,
    sources: 'Polymarket', publication: 'En continu, si un marché est ouvert' },
  { id: 'cbfeeds', label: 'Communiqués et discours des banques centrales', cat: 'Banques centrales', every: 30, fn: cbFeeds, official: true,
    sources: 'Sites officiels : Fed, BCE, BoE, BoJ, BNS, BoC, RBA, RBNZ', publication: 'À chaque communiqué' },
  { id: 'cbtable', label: 'Taux directeurs, prochaines réunions, consensus', cat: 'Banques centrales', every: 180, fn: cbTable, official: false,
    sources: 'Econoday (tableau des banques centrales)', publication: 'À chaque réunion' },
  { id: 'rates', label: 'Taux BCE, courbes des taux US et Japon, taux à 10 ans zone euro', cat: 'Taux', every: 360, fn: rates, official: true,
    sources: 'BCE (Data Portal), Trésor américain, Ministère des Finances du Japon', publication: 'Quotidienne (mensuelle pour les taux à 10 ans par pays)' },
  { id: 'macro', label: 'Inflation, chômage, emploi, PIB par pays', cat: 'Macroéconomie', every: 720, fn: macro, official: true,
    sources: 'BLS (États-Unis), Eurostat (zone euro, France, Allemagne, Italie, Espagne)', publication: 'Mensuelle (trimestrielle pour le PIB)' },
  { id: 'cot', label: 'Positionnement des spéculateurs (COT)', cat: 'Positionnement', every: 720, fn: cot, official: true,
    sources: 'CFTC (Commodity Futures Trading Commission), rapport Commitments of Traders', publication: 'Hebdomadaire (vendredi, positions du mardi)' },
  { id: 'history', label: 'Historique quotidien des marchés (2 ans)', cat: 'Marchés', every: 720, fn: history, official: false,
    sources: 'Yahoo Finance', publication: 'Quotidienne' },
  { id: 'sentiment', label: 'Sentiment des particuliers (forex)', cat: 'Marchés', every: 30, fn: sentiment, official: false, sources: 'Myfxbook (Community Outlook)', publication: 'En continu' },
  { id: 'sectors', label: 'Secteurs (USA et Europe)', cat: 'Marchés', every: 15, fn: sectors, official: false,
    sources: 'Yahoo Finance (fonds sectoriels SPDR et iShares STOXX Europe 600)', publication: 'En continu pendant les séances' },
  { id: 'health', label: 'Santé des économies (11 pays)', cat: 'Macro', every: 720, fn: health, official: true,
    sources: 'OCDE (Key Short-Term Economic Indicators)', publication: 'Mensuelle ou trimestrielle selon l\'indicateur' },
  { id: 'recession', label: 'Indicateurs de récession (courbe des taux, Sahm, crédit…)', cat: 'Macro', every: 720, fn: recession, official: true,
    sources: 'FRED (Réserve fédérale de Saint-Louis), NBER, Yahoo Finance', publication: 'Quotidienne à mensuelle selon la série' },
  { id: 'companies', label: 'Fiches entreprises (124 sociétés, 12 secteurs)', cat: 'Entreprises', every: 360, fn: companies, official: false,
    sources: 'Yahoo Finance (profil, ratios, résultats, avis des analystes, actualités)', publication: 'Cours en séance, comptes trimestriels' }
];

const force = process.argv.includes('--all');
const only = process.argv.find(a => a.startsWith('--only='))?.slice(7).split(',');
const status = await readJSON('status.json', { jobs: {} });
const log = m => console.log(new Date().toISOString().slice(11, 19), m);

// Groupes indépendants lancés en parallèle ; dans un groupe, les collectes s'enchaînent (même fichier)
const GROUPS = [['news'], ['quotes', 'history'], ['calendar'], ['cbtable', 'kalshi', 'polymarket', 'cbfeeds'], ['rates'], ['macro', 'cot', 'recession'], ['health'], ['sectors', 'sentiment'], ['companies']];
const LIMIT = 6 * 60e3;
async function runJob(j) {
  const st = status.jobs[j.id] || {};
  const due = force || (only ? only.includes(j.id) : !st.lastTry || Date.now() - Date.parse(st.lastTry) >= (j.every - 2) * 6e4);
  const calHot = j.id === 'calendar' && !force && !only;
  if (!due && !calHot) return;
  const t0 = Date.now();
  try {
    const r = await Promise.race([j.fn(log), new Promise((_, rej) => setTimeout(() => rej(new Error('collecte trop longue, arrêtée après 6 min')), LIMIT))]);
    status.jobs[j.id] = { ...st, lastTry: new Date().toISOString(), lastOk: new Date().toISOString(), ok: true, error: '', count: r?.count ?? null, note: r?.note || '', ms: Date.now() - t0, fails: 0 };
  } catch (e) {
    log(`ERREUR ${j.id} : ${e.message}`);
    status.jobs[j.id] = { ...st, lastTry: new Date().toISOString(), ok: false, error: String(e.message).slice(0, 300), ms: Date.now() - t0, fails: (st.fails || 0) + 1 };
  }
}
await Promise.all(GROUPS.map(async g => { for (const id of g) { const j = JOBS.find(x => x.id === id); if (j) await runJob(j); } }));

status.updated = new Date().toISOString();
status.meta = JOBS.map(({ fn, ...m }) => m);
await writeJSON('status.json', status);
log('terminé');
// index des résumés de newsletters : reconstruit à partir des fichiers (au cas où deux passages se sont croisés)
try { const fs = await import('node:fs'); const d = new URL('../data/mail/', import.meta.url);
  if (fs.existsSync(d)) { const entries = fs.readdirSync(d).filter(f => /^\d{4}-\d{2}-\d{2}-\d{4}\.json$/.test(f)).map(f => ({ id: f.slice(0, -5), date: f.slice(0, 10) })).sort((a, b) => b.id.localeCompare(a.id));
    const f = new URL('index.json', d), old = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f)).entries : [];
    if (JSON.stringify(old) !== JSON.stringify(entries)) fs.writeFileSync(f, JSON.stringify({ entries, updated: new Date().toISOString() }, null, 1)); } } catch (e) { log('index newsletters : ' + e.message) }
process.exit(0); // ferme les connexions restées ouvertes (sinon le robot attend 6 minutes pour rien)
