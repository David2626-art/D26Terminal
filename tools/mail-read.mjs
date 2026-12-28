// Déchiffre et affiche les résumés d'une période (pour préparer un récap mensuel ou annuel)
// node tools/mail-read.mjs 2026-11      → tous les jours de novembre 2026
// node tools/mail-read.mjs 2026 --recaps → les récaps mensuels de 2026
import { reindex, privateKey, open } from './mail-lib.mjs';
const [p, flag] = process.argv.slice(2);
if(!/^\d{4}(-\d{2})?$/.test(p || '')){ console.error('usage : node tools/mail-read.mjs AAAA-MM | AAAA [--recaps]'); process.exit(1) }
const pk = await privateKey(), I = reindex();
const L = flag === '--recaps' ? I.recaps.filter(r => r.kind === 'month' && r.period.startsWith(p)).sort((a, b) => a.period.localeCompare(b.period)).map(r => r.id)
  : I.entries.filter(e => e.date.startsWith(p)).sort((a, b) => a.id.localeCompare(b.id)).map(e => e.id);
for(const id of L) console.log((await open(id, pk)) + '\n');
console.error(L.length + ' élément(s) lus');
