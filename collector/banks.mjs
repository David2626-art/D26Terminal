// Banques centrales : taux, prochaines réunions, consensus (Econoday), probabilités du marché (Kalshi, Polymarket), communiqués officiels (RSS)
import { parse } from 'node-html-parser';
import { get, readJSON, writeJSON, etToUTC, parseFeed, hash, sleep } from './util.mjs';

export const BANKS = [
  { id: 'FED', cur: 'USD', name: 'Réserve fédérale (Fed)', zone: 'États-Unis', match: /federal reserve/i,
    feeds: ['https://www.federalreserve.gov/feeds/press_monetary.xml', 'https://www.federalreserve.gov/feeds/speeches.xml'] },
  { id: 'ECB', cur: 'EUR', name: 'Banque centrale européenne (BCE)', zone: 'Zone euro', match: /european central bank/i,
    feeds: ['https://www.ecb.europa.eu/rss/press.html'] },
  { id: 'BOE', cur: 'GBP', name: 'Banque d\'Angleterre (BoE)', zone: 'Royaume-Uni', match: /bank of england/i,
    feeds: ['https://www.bankofengland.co.uk/rss/news'] },
  { id: 'BOJ', cur: 'JPY', name: 'Banque du Japon (BoJ)', zone: 'Japon', match: /bank of japan/i,
    feeds: ['https://www.boj.or.jp/en/rss/whatsnew.xml'] },
  { id: 'SNB', cur: 'CHF', name: 'Banque nationale suisse (BNS)', zone: 'Suisse', match: /swiss national bank/i,
    feeds: ['https://www.snb.ch/public/en/rss/pressrel'] },
  { id: 'BOC', cur: 'CAD', name: 'Banque du Canada (BoC)', zone: 'Canada', match: /bank of canada/i,
    feeds: ['https://www.bankofcanada.ca/content_type/press-releases/feed/'] },
  { id: 'RBA', cur: 'AUD', name: 'Banque de réserve d\'Australie (RBA)', zone: 'Australie', match: /reserve bank of australia/i,
    feeds: ['https://www.rba.gov.au/rss/rss-cb-media-releases.xml'] },
  { id: 'RBNZ', cur: 'NZD', name: 'Banque de réserve de N.-Zélande (RBNZ)', zone: 'Nouvelle-Zélande', match: /reserve bank of new zealand/i,
    feeds: ['https://www.rbnz.govt.nz/feeds/news'] },
  { id: 'PBOC', cur: 'CNY', name: 'Banque populaire de Chine (PBoC)', zone: 'Chine', match: /people's bank of china/i, feeds: [] }
];
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

// Tableau des taux directeurs (Econoday)
export async function cbTable(log) {
  // Le tableau d'Econoday est du HTML mal formé : on le lit avec des expressions régulières
  let rows = [], html = '';
  for (const u of ['https://us.econoday.com/centralbanks', 'https://us.econoday.com/centralbanks?cust=us&lid=0']) {
    try {
      html = await get(u);
      const seg = (html.match(/class=['"]cbank['"][\s\S]*?<\/table>/i) || [])[0] || '';
      rows = [...seg.matchAll(/<tr[^>]*>([\s\S]*?)(?=<tr|<\/tbody|<\/table)/gi)].map(m => [...m[1].matchAll(/<t[dh][^>]*>([\s\S]*?)(?=<t[dh]|<\/tr|$)/gi)].map(c => c[1].replace(/<[^>]+>/g, ' ').replace(/&nbsp;?/g, ' ').replace(/\s+/g, ' ').trim()))
        .filter(r => r.length >= 5 && !/^Central Bank$/i.test(r[0].trim()));
      if (rows.length > 5) break;
    } catch (e) { }
  }
  if (rows.length < 5) throw new Error('tableau des banques centrales introuvable');
  const prev = await readJSON('banks.json', { banks: [] });
  const out = BANKS.map(b => {
    const r = rows.find(r => b.match.test(r[0]));
    const old = prev.banks.find(x => x.id === b.id) || {};
    if (!r) return { ...old, id: b.id };
    const nm = r[2].match(/([A-Za-z]{3})-(\d+)-(\d{4})(?:\s+(\d+):(\d+))?/);
    const next = nm ? etToUTC(+nm[3], MON[nm[1].toLowerCase()], +nm[2], +(nm[4] || 12), +(nm[5] || 0)) : null;
    const lm = (r[5] || '').match(/([A-Za-z]{3})-(\d+)-(\d{4})/);
    return { ...old, id: b.id, rate: r[1], next, nextHasTime: !!(nm && nm[4]), consensus: r[3] || '', lastChangeBp: r[4] === '' ? null : parseFloat(r[4]),
      lastChangeDate: lm ? `${lm[3]}-${String(MON[lm[1].toLowerCase()]).padStart(2, '0')}-${lm[2].padStart(2, '0')}` : null };
  });
  await save(out);
  log(`banques centrales : ${out.filter(b => b.rate).length} taux lus`);
  return { count: out.filter(b => b.rate).length };
}

async function save(banks) {
  const prev = await readJSON('banks.json', { banks: [] });
  const merged = BANKS.map(b => ({ ...b, match: undefined, feeds: undefined, ...(prev.banks.find(x => x.id === b.id) || {}), ...(banks.find(x => x.id === b.id) || {}) }));
  await writeJSON('banks.json', { updated: new Date().toISOString(), banks: merged });
}

function LBL(s) {
  const t = String(s);
  if (/maintain|no change|hold|unchanged/i.test(t)) return 'Statu quo';
  const dir = /hike|increase|raise/i.test(t) ? 'Hausse' : /cut|decrease|lower/i.test(t) ? 'Baisse' : '';
  const m = t.match(/(>\s*)?(\d+)(\+)?\s*bps?/i);
  if (!dir) return t;
  if (!m) return dir;
  return `${dir} de ${m[1] || m[3] ? 'plus de ' : ''}${m[2]} pb`;
}

// Probabilités du marché : Kalshi (Fed)
export async function kalshi(log) {
  const j = await get('https://api.elections.kalshi.com/trade-api/v2/markets?series_ticker=KXFEDDECISION&status=open&limit=200', { type: 'json' });
  const byEv = {};
  for (const m of j.markets || []) (byEv[m.event_ticker] ||= []).push(m);
  const evs = Object.values(byEv).filter(ms => Date.parse(ms[0].close_time) > Date.now()).sort((a, b) => Date.parse(a[0].close_time) - Date.parse(b[0].close_time));
  if (!evs.length) throw new Error('aucun marché Kalshi ouvert');
  const pick = ms => {
    const p = ms.map(m => { const bid = +m.yes_bid_dollars || 0, ask = +m.yes_ask_dollars || 0, last = +m.last_price_dollars || 0; return { label: LBL(m.yes_sub_title || m.subtitle || ''), p: bid && ask ? (bid + ask) / 2 : last } });
    const tot = p.reduce((s, x) => s + x.p, 0) || 1;
    return p.map(x => ({ label: x.label, p: Math.round(x.p / tot * 100) })).filter(x => x.p > 0).sort((a, b) => b.p - a.p);
  };
  const meetings = evs.slice(0, 4).map(ms => ({ date: ms[0].expected_expiration_time || ms[0].close_time, outcomes: pick(ms) }));
  await save([{ id: 'FED', market: { source: 'Kalshi', url: 'https://kalshi.com/markets/kxfeddecision', meetings, at: new Date().toISOString() } }]);
  log(`Kalshi : ${meetings.length} réunions de la Fed`);
  return { count: meetings.length };
}

// Probabilités du marché : Polymarket (BCE, BoE, BoJ…) — au mieux, selon les marchés ouverts
export async function polymarket(log) {
  const targets = [['ECB', 'ECB decision', /\bECB\b|European Central Bank/i], ['BOE', 'Bank of England decision', /Bank of England|\bBoE\b/i], ['BOJ', 'Bank of Japan decision', /Bank of Japan|\bBoJ\b/i], ['BOC', 'Bank of Canada decision', /Bank of Canada/i]];
  const upd = []; let n = 0;
  for (const [id, q, re] of targets) {
    try {
      const j = await get(`https://gamma-api.polymarket.com/public-search?q=${encodeURIComponent(q)}&events_status=active&limit_per_type=10`, { type: 'json' });
      const ev = (j.events || []).filter(e => re.test(e.title || '') && !e.closed && Date.parse(e.endDate) > Date.now()).sort((a, b) => Date.parse(a.endDate) - Date.parse(b.endDate))[0];
      if (!ev) continue;
      const outs = (ev.markets || []).filter(m => !m.closed).map(m => { let pr = m.outcomePrices; try { pr = JSON.parse(pr) } catch { } return { label: (m.groupItemTitle || m.question || '').replace(/^Will .*?(decrease|increase|cut|hike|raise|lower)/i, '$1'), p: Math.round(parseFloat(pr?.[0] || 0) * 100) } })
        .filter(x => x.p > 0).sort((a, b) => b.p - a.p).slice(0, 4)
        .map(x => ({ ...x, label: LBL(x.label) }));
      if (outs.length) { upd.push({ id, market: { source: 'Polymarket', url: `https://polymarket.com/event/${ev.slug}`, meetings: [{ date: ev.endDate, title: ev.title, outcomes: outs }], at: new Date().toISOString() } }); n++; }
      await sleep(400);
    } catch (e) { log('polymarket ' + id + ' : ' + e.message); }
  }
  if (upd.length) await save(upd);
  log(`Polymarket : ${n} banques`);
  return { count: n, note: n ? '' : 'aucun marché ouvert trouvé' };
}

// Communiqués officiels des banques centrales
export async function cbFeeds(log) {
  const upd = []; const errs = [];
  for (const b of BANKS) {
    const items = [];
    for (const f of b.feeds) {
      try { items.push(...parseFeed(await get(f)).map(i => ({ ...i, id: hash(i.link) }))); }
      catch (e) { errs.push(`${b.id}: ${e.message}`); }
    }
    if (items.length) {
      const seen = new Set();
      upd.push({ id: b.id, comms: items.filter(i => !seen.has(i.id) && seen.add(i.id)).sort((a, c) => Date.parse(c.t || 0) - Date.parse(a.t || 0)).slice(0, 8) });
    }
  }
  await save(upd);
  log(`communiqués : ${upd.length} banques, erreurs : ${errs.join(' | ') || 'aucune'}`);
  if (!upd.length) throw new Error(errs.join(' | '));
  return { count: upd.reduce((s, x) => s + x.comms.length, 0), note: errs.length ? 'flux en erreur : ' + errs.map(e => e.split(':')[0]).join(', ') : '' };
}
