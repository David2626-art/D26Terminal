// Outils communs pour les résumés de newsletters chiffrés (data/mail/)
import { webcrypto as C } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
export const S = C.subtle;
export const dir = new URL('../data/mail/', import.meta.url);
const b64 = b => Buffer.from(b).toString('base64'), ub = s => Buffer.from(s, 'base64');
const DAY = /^(\d{4}-\d{2}-\d{2})-\d{4}\.json$/, REC = /^recap-(\d{4}(?:-\d{2})?)\.json$/;
// index reconstruit à partir des fichiers présents : jours + récaps mensuels/annuels
export function reindex(){
  const F = readdirSync(dir);
  const entries = F.filter(f => DAY.test(f)).map(f => ({ id: f.slice(0, -5), date: f.slice(0, 10) })).sort((a, b) => b.id.localeCompare(a.id));
  const recaps = F.filter(f => REC.test(f)).map(f => { const p = f.match(REC)[1]; return { id: f.slice(0, -5), period: p, kind: p.length === 4 ? 'year' : 'month' } }).sort((a, b) => b.period.localeCompare(a.period) || (a.kind === 'year' ? -1 : 1));
  writeFileSync(new URL('index.json', dir), JSON.stringify({ entries, recaps, updated: new Date().toISOString() }, null, 1));
  return { entries, recaps };
}
export async function seal(id, md, extra = {}){
  const { pub } = JSON.parse(readFileSync(new URL('key.json', dir)));
  const rsa = await S.importKey('jwk', pub, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
  const aes = await S.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
  const iv = C.getRandomValues(new Uint8Array(12));
  const ct = await S.encrypt({ name: 'AES-GCM', iv }, aes, new TextEncoder().encode(md));
  const key = await S.encrypt({ name: 'RSA-OAEP' }, rsa, await S.exportKey('raw', aes));
  writeFileSync(new URL(id + '.json', dir), JSON.stringify({ v: 1, id, ...extra, key: b64(key), iv: b64(iv), ct: b64(ct) }));
  reindex();
}
export async function privateKey(pwd = '2655'){
  const w = JSON.parse(readFileSync(new URL('key.json', dir))).wrapped;
  const base = await S.importKey('raw', new TextEncoder().encode(pwd), 'PBKDF2', false, ['deriveKey']);
  const k = await S.deriveKey({ name: 'PBKDF2', salt: ub(w.salt), iterations: w.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const pk = await S.decrypt({ name: 'AES-GCM', iv: ub(w.iv) }, k, ub(w.ct));
  return S.importKey('pkcs8', pk, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['decrypt']);
}
export async function open(id, pk){
  const E = JSON.parse(readFileSync(new URL(id + '.json', dir)));
  const aes = await S.importKey('raw', await S.decrypt({ name: 'RSA-OAEP' }, pk, ub(E.key)), 'AES-GCM', false, ['decrypt']);
  return new TextDecoder().decode(await S.decrypt({ name: 'AES-GCM', iv: ub(E.iv) }, aes, ub(E.ct)));
}
