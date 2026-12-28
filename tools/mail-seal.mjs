// Chiffre un résumé de newsletters (Markdown) et le range dans data/mail/
// Usage : node tools/mail-seal.mjs 2026-12-28 resume.md
// Seule la clé PUBLIQUE est utilisée ici : personne ne peut relire le fichier sans le mot de passe de l'utilisateur.
import { webcrypto as C } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
const [date, file] = process.argv.slice(2);
if(!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !file) { console.error('usage : node tools/mail-seal.mjs AAAA-MM-JJ resume.md'); process.exit(1) }
const S = C.subtle, b64 = b => Buffer.from(b).toString('base64');
const dir = new URL('../data/mail/', import.meta.url);
const { pub } = JSON.parse(readFileSync(new URL('key.json', dir)));
const md = readFileSync(file, 'utf8').trim();
if(!md) { console.error('résumé vide'); process.exit(1) }
const rsa = await S.importKey('jwk', pub, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
const aes = await S.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
const iv = C.getRandomValues(new Uint8Array(12));
const ct = await S.encrypt({ name: 'AES-GCM', iv }, aes, new TextEncoder().encode(md));
const key = await S.encrypt({ name: 'RSA-OAEP' }, rsa, await S.exportKey('raw', aes));
let id = date + '-' + new Date().toISOString().slice(11, 16).replace(':', '');
while(readdirSync(dir).includes(id + '.json')) id = date + '-' + String(+id.slice(-4) + 1).padStart(4, '0');
writeFileSync(new URL(id + '.json', dir), JSON.stringify({ v: 1, id, date, key: b64(key), iv: b64(iv), ct: b64(ct) }));
// l'index est reconstruit à partir des fichiers présents (aucun conflit possible entre deux passages)
const idx = { entries: readdirSync(dir).filter(f => /^\d{4}-\d{2}-\d{2}-\d{4}\.json$/.test(f)).map(f => ({ id: f.slice(0, -5), date: f.slice(0, 10) })).sort((a, b) => b.id.localeCompare(a.id)), updated: new Date().toISOString() };
writeFileSync(new URL('index.json', dir), JSON.stringify(idx, null, 1));
console.log('résumé chiffré :', 'data/mail/' + id + '.json');
