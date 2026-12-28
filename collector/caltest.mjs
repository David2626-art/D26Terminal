// test temporaire : quelles sources de calendrier sont lisibles depuis le robot ?
export async function caltest(log){
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
  const T = [
    ['fxstreet', 'https://calendar-api.fxstreet.com/en/api/v1/eventDates/2026-12-28T00:00:00Z/2027-01-04T00:00:00Z?volatilities=NONE&volatilities=LOW&volatilities=MEDIUM&volatilities=HIGH', { Origin: 'https://www.fxstreet.com', Referer: 'https://www.fxstreet.com/' }],
    ['nasdaq', 'https://api.nasdaq.com/api/calendar/economicevents?date=2026-12-28', { Origin: 'https://www.nasdaq.com', Referer: 'https://www.nasdaq.com/' }],
    ['investing-www', 'https://www.investing.com/economic-calendar/', {}],
    ['investing-fr', 'https://fr.investing.com/economic-calendar/', {}],
  ];
  for(const [n, u, h] of T){
    try{ const r = await fetch(u, { headers: { 'user-agent': UA, accept: 'application/json,text/html,*/*', 'accept-language': 'en-US,en;q=0.9', ...h }, signal: AbortSignal.timeout(20000) }); const t = await r.text();
      log(`caltest ${n} : HTTP ${r.status}, ${t.length} car. ${t.replace(/\s+/g, ' ').slice(0, 700)}`) }
    catch(e){ log(`caltest ${n} : ${e.message}`) }
  }
  return { count: 0 };
}
