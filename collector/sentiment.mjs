// Sentiment des particuliers sur le forex (% de traders acheteurs / vendeurs)
// Source : Myfxbook « Community Outlook » (widget public, gratuit) — comptes réels reliés à Myfxbook
import { writeJSON } from './util.mjs';
const UA = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'accept-language': 'en-US,en;q=0.9' };
const URL = 'https://widgets.myfxbook.com/widgets/outlook.html?type=0&symbols=' + Array.from({ length: 120 }, (_, i) => i + 1).join(',');
export async function sentiment(log){
  const r = await fetch(URL, { headers: UA, signal: AbortSignal.timeout(30000) });
  if(!r.ok) throw new Error('Myfxbook HTTP ' + r.status);
  const t = await r.text();
  // chaque ligne : le nom de la paire, puis « vendeurs % » (rouge) et « acheteurs % » (vert)
  const pos = [...t.matchAll(/>\s*([A-Z]{6})\s*</g)].map(m => [m[1], m.index]);
  const seen = new Set(), rows = pos.filter(([s]) => !seen.has(s) && seen.add(s));
  const pairs = {};
  rows.forEach(([s, i], k) => {
    const seg = t.slice(i, k + 1 < rows.length ? rows[k + 1][1] : i + 3000);
    const pc = [...seg.matchAll(/(\d{1,3}(?:\.\d+)?)\s*%/g)].map(x => +x[1]).filter(x => x <= 100);
    if(pc.length >= 2 && Math.abs(pc[0] + pc[1] - 100) <= 2) pairs[s] = { short: pc[0], long: pc[1] };
  });
  const n = Object.keys(pairs).length;
  log(`sentiment : ${n} paires (EURUSD ${JSON.stringify(pairs.EURUSD)})`);
  if(n < 10) throw new Error('trop peu de paires lues : ' + n);
  await writeJSON('sentiment.json', { updated: new Date().toISOString(), source: 'Myfxbook Community Outlook', url: 'https://www.myfxbook.com/community/outlook', pairs });
  return { count: n };
}
