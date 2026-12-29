// Actualités : flux RSS publics (titres + liens uniquement), dédoublonnés et classés
import { get, readJSON, writeJSON, parseFeed, hash } from './util.mjs';

// Traduction gratuite des titres anglais (service public de Google Traduction, sans clé), par paquets
async function translate(list) {
  const out = new Map(); let i = 0;
  while (i < list.length) {
    const pack = []; let len = 0;
    while (i < list.length && len + list[i].title.length < 1800 && pack.length < 25) { pack.push(list[i]); len += list[i].title.length + 1; i++; }
    try {
      const q = pack.map(p => p.title.replace(/\n/g, ' ')).join('\n');
      const j = await get('https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=fr&dt=t&q=' + encodeURIComponent(q), { type: 'json', timeout: 15000 });
      const lines = (j[0] || []).map(x => x[0]).join('').split('\n').map(x => x.trim());
      if (lines.length === pack.length) pack.forEach((p, k) => lines[k] && out.set(p.id, lines[k]));
      else for (const p of pack) { try { const r = await get('https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=fr&dt=t&q=' + encodeURIComponent(p.title), { type: 'json', timeout: 10000 }); out.set(p.id, (r[0] || []).map(x => x[0]).join('').trim()); } catch {} }
    } catch {}
    await new Promise(r => setTimeout(r, 300));
  }
  return out;
}


export const FEEDS = [
  // [nom, url, catégorie, langue]
  ['Bloomberg Marchés', 'https://feeds.bloomberg.com/markets/news.rss', 'bloomberg', 'en'],
  ['Bloomberg Économie', 'https://feeds.bloomberg.com/economics/news.rss', 'bloomberg', 'en'],
  ['Bloomberg Politique', 'https://feeds.bloomberg.com/politics/news.rss', 'bloomberg', 'en'],
  ['Bloomberg Tech', 'https://feeds.bloomberg.com/technology/news.rss', 'bloomberg', 'en'],
  ['Bloomberg Opinion', 'https://feeds.bloomberg.com/bview/news.rss', 'bloomberg', 'en'],
  ['John Authers', 'https://news.google.com/rss/search?q=%22John+Authers%22+when:30d&hl=en-US&gl=US&ceid=US:en', 'authers', 'en'],
  ['Le Monde Économie', 'https://www.lemonde.fr/economie/rss_full.xml', 'eco', 'fr'],
  ['France 24 Éco', 'https://www.france24.com/fr/eco-tech/rss', 'eco', 'fr'],
  ['BFM Économie', 'https://www.bfmtv.com/rss/economie/', 'eco', 'fr'],
  ['CNBC Marchés', 'https://www.cnbc.com/id/100003114/device/rss/rss.html', 'marches', 'en'],
  ['CNBC Économie', 'https://www.cnbc.com/id/20910258/device/rss/rss.html', 'eco', 'en'],
  ['CNBC Résultats', 'https://www.cnbc.com/id/15839135/device/rss/rss.html', 'resultats', 'en'],
  ['Résultats (Google Actualités)', 'https://news.google.com/rss/search?q=r%C3%A9sultats+chiffre+d%27affaires+b%C3%A9n%C3%A9fice+when:2d&hl=fr&gl=FR&ceid=FR:fr', 'resultats', 'fr'],
  ['Earnings (Google News)', 'https://news.google.com/rss/search?q=earnings+quarterly+results+when:2d&hl=en-US&gl=US&ceid=US:en', 'resultats', 'en'],
  ['MarketWatch', 'https://feeds.content.dowjones.io/public/rss/mw_topstories', 'marches', 'en'],
  ['Yahoo Finance', 'https://finance.yahoo.com/news/rssindex|https://feeds.finance.yahoo.com/rss/2.0/headline?s=%5EGSPC,EURUSD%3DX,GC%3DF,CL%3DF&region=US&lang=en-US|https://finance.yahoo.com/rss/topstories', 'marches', 'en'],
  ['ForexLive', 'https://investinglive.com/feed/news|https://www.forexlive.com/feed/news|https://investinglive.com/feed', 'forex', 'en'],
  ['Investing Forex', 'https://www.investing.com/rss/news_1.rss', 'forex', 'en'],
  ['Investing Économie', 'https://www.investing.com/rss/news_14.rss', 'eco', 'en'],
  ['Investing Matières premières', 'https://www.investing.com/rss/news_11.rss', 'matieres', 'en'],
  ['France 24 Monde', 'https://www.france24.com/fr/rss', 'geo', 'fr'],
  ['Le Monde International', 'https://www.lemonde.fr/international/rss_full.xml', 'geo', 'fr'],
  ['BBC World', 'https://feeds.bbci.co.uk/news/world/rss.xml', 'geo', 'en'],
  ['Al Jazeera', 'https://www.aljazeera.com/xml/rss/all.xml', 'geo', 'en'],
  ['BBC Business', 'https://feeds.bbci.co.uk/news/business/rss.xml', 'eco', 'en'],
  ['Fed (communiqués)', 'https://www.federalreserve.gov/feeds/press_all.xml', 'bc', 'en'],
  ['BCE (communiqués)', 'https://www.ecb.europa.eu/rss/press.html', 'bc', 'en'],
  ['Banque d\'Angleterre', 'https://www.bankofengland.co.uk/rss/news', 'bc', 'en']
];

const HOT = /\b(fed|fomc|powell|warsh|bce|ecb|lagarde|boe|boj|ueda|taux|rates?|inflation|cpi|pce|nfp|payrolls?|emploi|jobs|r[ée]cession|gdp|pib|tarif|tariffs?|droits de douane|guerre|war|sanctions?|opep|opec|p[ée]trole|oil|gold|or\b|krach|crash|faillite|default|d[ée]faut)\b/i;
const TAGS = [['USD', /\b(fed|fomc|dollars?|treasur(y|ies)|wall street|us economy|taux américains?|économie américaine|inflation américaine)\b/i], ['EUR', /\b(bce|ecb|euros?|zone euro|eurozone|lagarde)\b/i], ['GBP', /\b(boe|bank of england|sterling|livre sterling|uk economy|royaume-uni)/i],
  ['JPY', /\b(boj|bank of japan|yen|japon|japan)/i], ['OR', /(\bgold\b|\bl'or\b|\bde l'or\b|métaux précieux|\bbullion\b)/i], ['PÉTROLE', /\b(oil|pétrole|opec|opep|brent|wti)/i], ['CRYPTO', /\b(bitcoin|crypto|ethereum)/i]];
const norm = s => s.toLowerCase().replace(/[^a-z0-9à-ÿ ]/g, '').replace(/\s+/g, ' ').trim().slice(0, 90);
const cleanLink = l => l.replace(/[?#].*$/, '');

export async function news(log) {
  const prev = await readJSON('news.json', { items: [] });
  const byId = new Map(prev.items.map(i => [i.id, i]));
  const titles = new Set(prev.items.map(i => norm(i.title)));
  const known = new Set([...(prev.known || []), ...prev.items.map(i => i.id)]);
  let added = 0; const errs = []; const perFeed = {};
  for (const [src, url, cat, lang] of FEEDS) {
    try {
      let items = null, last = null;
      for (const u of url.split('|')) { try { items = parseFeed(await get(u, { timeout: 15000, headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36', Accept: 'application/rss+xml, application/xml, text/xml, */*' } })); if (items.length) break } catch (e) { last = e } }
      if (!items?.length) throw last || new Error('flux vide');
      perFeed[src] = items.length;
      for (const it of items.slice(0, 40)) {
        const id = hash(cleanLink(it.link)); const nt = norm(it.title);
        if (byId.has(id) || known.has(id) || titles.has(nt)) continue;
        byId.set(id, { id, title: it.title.slice(0, 220), link: it.link, src, cat, lang, t: it.t || new Date().toISOString(), seen: new Date().toISOString(),
          hot: HOT.test(it.title), tags: TAGS.filter(([, re]) => re.test(it.title)).map(([k]) => k) });
        titles.add(nt); added++;
      }
    } catch (e) { errs.push(src); }
  }
  const cutoff = Date.now() - 10 * 864e5;
  const items = [...byId.values()].filter(i => Date.parse(i.t) > (i.cat === 'authers' ? Date.now() - 30 * 864e5 : cutoff) && Date.parse(i.t) < Date.now() + 36e5).sort((a, b) => Date.parse(b.t) - Date.parse(a.t)).slice(0, 900);
  items.forEach(i => { if (i.cat === 'authers' || /news\.google\./.test(i.link || '')) i.title = i.title.replace(/\s+-\s+[^-]+$/, '') });
  const todo = items.filter(i => i.lang === 'en' && !i.fr).slice(0, 400);
  if (todo.length) { const tr = await translate(todo); todo.forEach(i => { const f = tr.get(i.id); if (f) i.fr = f.slice(0, 260); }); log(`traduction : ${tr.size}/${todo.length} titres`); }
  const kept = new Set(items.map(i => i.id)); added = [...byId.keys()].filter(id => !known.has(id) && kept.has(id)).length;
  const knownOut = [...new Set([...items.map(i => i.id), ...known])].slice(0, 4000);
  items.forEach(it => { it.tags = TAGS.filter(([, re]) => re.test(it.title)).map(([k]) => k) });
  await writeJSON('news.json', { updated: new Date().toISOString(), items, known: knownOut, feeds: FEEDS.map(([n, u, c, l]) => ({ n, host: new URL(u.split('|')[0]).host, c, l, ok: !errs.includes(n), count: perFeed[n] || 0 })) });
  log(`actualités : +${added} nouvelles, ${items.length} en stock, flux en erreur : ${errs.join(', ') || 'aucun'}`);
  if (errs.length > FEEDS.length / 2) throw new Error(`${errs.length} flux en erreur`);
  return { count: items.length, note: `+${added} nouvelles${errs.length ? ` · ${errs.length} flux en erreur` : ''}` };
}
