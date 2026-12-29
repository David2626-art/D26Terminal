// Archive du calendrier sur 12 mois (FXStreet), pour retracer l'évolution de la note de force des devises
import { readJSON, writeJSON, sleep } from './util.mjs';
import { fxstreet } from './calendar.mjs';

const MONTHS = 20;
export async function calhist(log) {
  const prev = await readJSON('calhist.json', { months: {}, events: [] });
  const now = new Date(), months = prev.months || {};
  const keys = [];
  for (let i = MONTHS - 1; i >= 0; i--) { const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)); keys.push(d.toISOString().slice(0, 7)) }
  const byMonth = new Map(keys.map(k => [k, (prev.events || []).filter(e => e[0].startsWith(k))]));
  let fetched = 0;
  for (const k of keys) {
    const recent = keys.indexOf(k) >= keys.length - 2;
    if (months[k] && !recent) continue;
    const from = new Date(k + '-01T00:00:00Z'), to = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 1));
    try {
      const ev = await fxstreet(from, to);
      byMonth.set(k, ev.filter(e => e.rows?.[0]?.actual != null).map(e => { const r = e.rows[0]; return [e.t, e.cc, e.name, r.actual, r.fc, r.prev, r.up, e.imp] }));
      months[k] = new Date().toISOString(); fetched++;
      log(`calhist ${k} : ${byMonth.get(k).length} chiffres`);
    } catch (err) { log(`calhist ${k} : ${err.message}`) }
    await sleep(800);
  }
  const events = keys.flatMap(k => byMonth.get(k) || []).sort((a, b) => a[0] < b[0] ? -1 : 1);
  for (const k of Object.keys(months)) if (!keys.includes(k)) delete months[k];
  await writeJSON('calhist.json', { updated: new Date().toISOString(), source: 'FXStreet', fields: ['t', 'cc', 'name', 'actual', 'fc', 'prev', 'up', 'imp'], months, events });
  return { count: events.length, note: fetched + ' mois téléchargés' };
}
