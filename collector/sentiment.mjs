// Sentiment des particuliers sur le forex (% acheteurs / vendeurs) — sources publiques gratuites
import { writeJSON } from './util.mjs';
const PAIRS = ['EURUSD','GBPUSD','USDJPY','USDCHF','AUDUSD','USDCAD','NZDUSD','EURJPY','GBPJPY','EURGBP','AUDJPY','EURCHF','XAUUSD'];
const UA = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'accept-language': 'en-US,en;q=0.9', accept: 'text/html,application/json,*/*' };
async function get(u){ const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(25000) }); return { st: r.status, t: await r.text() } }
function grab(t, p){ // cherche « EURUSD » puis les deux premiers pourcentages qui suivent
  const re = new RegExp(p.slice(0,3) + '\\s*/?\\s*' + p.slice(3), 'g'); let m; const out = [];
  while((m = re.exec(t))){ const seg = t.slice(m.index, m.index + 1500).replace(/<[^>]+>/g, ' '); const pc = [...seg.matchAll(/(\d{1,3}(?:\.\d+)?)\s*%/g)].map(x => +x[1]).filter(x => x <= 100); if(pc.length >= 2) out.push(pc.slice(0, 4)) }
  return out;
}
export async function sentiment(log){
  const tries = [
    ['myfxbook', 'https://www.myfxbook.com/community/outlook'],
    ['myfxbook-widget', 'https://widgets.myfxbook.com/widgets/outlook.html?type=0&symbols=1,2,3,4,5,7,8,9,10,11,12,13'],
    ['fxssi', 'https://fxssi.com/tools/current-ratio'],
    ['dukascopy', 'https://www.dukascopy.com/swiss/english/marketwatch/sentiment/'],
  ];
  const found = {};
  for(const [n, u] of tries){
    try{ const r = await get(u); const ex = grab(r.t, 'EURUSD');
      log(`sentiment ${n} : HTTP ${r.st}, ${r.t.length} car., EURUSD → ${JSON.stringify(ex.slice(0, 3))}`);
      if(r.st === 200 && ex.length){ const items = {}; for(const p of PAIRS){ const g = grab(r.t, p)[0]; if(g) items[p] = g } found[n] = items; log(`  ${n} : ${Object.keys(items).length} paires ${JSON.stringify(items).slice(0, 400)}`) }
      else log(`  extrait : ${r.t.replace(/\s+/g, ' ').slice(0, 300)}`);
    }catch(e){ log(`sentiment ${n} : erreur ${e.message}`) }
  }
  await writeJSON('sentiment-test.json', { updated: new Date().toISOString(), found });
  return { count: Object.keys(found).length };
}
