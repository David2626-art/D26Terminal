// Chiffre un résumé de newsletters (Markdown) et le range dans data/mail/
// Usage : node tools/mail-seal.mjs 2026-12-28 resume.md
// Seule la clé PUBLIQUE est utilisée ici : personne ne peut relire le fichier sans le mot de passe de l'utilisateur.
import { webcrypto as C } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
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
const id = date + '-' + new Date().toISOString().slice(11, 16).replace(':', '');
writeFileSync(new URL(id + '.json', dir), JSON.stringify({ v: 1, id, date, key: b64(key), iv: b64(iv), ct: b64(ct) }));
const idxF = new URL('index.json', dir);
const idx = existsSync(idxF) ? JSON.parse(readFileSync(idxF)) : { entries: [] };
idx.entries = [{ id, date }, ...idx.entries.filter(e => e.id !== id)].sort((a, b) => b.id.localeCompare(a.id));
idx.updated = new Date().toISOString();
writeFileSync(idxF, JSON.stringify(idx, null, 1));
console.log('résumé chiffré :', 'data/mail/' + id + '.json');
