// Chiffre un résumé (Markdown) et le range dans data/mail/
// Jour :        node tools/mail-seal.mjs 2026-12-28 resume.md
// Récap mois :  node tools/mail-seal.mjs recap-2026-12 recap.md   (remplace le récap existant)
// Récap année : node tools/mail-seal.mjs recap-2026 recap.md
import { readFileSync, readdirSync } from 'node:fs';
import { seal, dir } from './mail-lib.mjs';
const [what, file] = process.argv.slice(2);
const md = file ? readFileSync(file, 'utf8').trim() : '';
if(!md){ console.error('usage : node tools/mail-seal.mjs AAAA-MM-JJ|recap-AAAA-MM|recap-AAAA fichier.md'); process.exit(1) }
if(/^recap-\d{4}(-\d{2})?$/.test(what)){ await seal(what, md, { period: what.slice(6) }); console.log('récap chiffré : data/mail/' + what + '.json') }
else if(/^\d{4}-\d{2}-\d{2}$/.test(what)){
  let id = what + '-' + new Date().toISOString().slice(11, 16).replace(':', '');
  while(readdirSync(dir).includes(id + '.json')) id = what + '-' + String(+id.slice(-4) + 1).padStart(4, '0');
  await seal(id, md, { date: what }); console.log('résumé chiffré : data/mail/' + id + '.json');
} else { console.error('période invalide : ' + what); process.exit(1) }
