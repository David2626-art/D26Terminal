// Outils communs du robot D26Terminal
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
export const DATA = path.join(ROOT, 'data');

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36 D26Terminal/1.0';

export async function get(url, { type = 'text', timeout = 15000, headers = {}, method = 'GET', body } = {}) {
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), timeout);
    try {
      const r = await fetch(url, { method, body, signal: ctrl.signal, headers: { 'User-Agent': UA, 'Accept': '*/*', 'Accept-Language': 'en-US,en;q=0.9,fr;q=0.8', ...headers } });
      if (!r.ok) throw new Error(`HTTP ${r.status} sur ${new URL(url).host}`);
      return type === 'json' ? await r.json() : await r.text();
    } catch (e) {
      lastErr = e.name === 'AbortError' ? new Error(`délai dépassé sur ${new URL(url).host}`) : e;
      await sleep(1500);
    } finally { clearTimeout(to); }
  }
  throw lastErr;
}

export const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function readJSON(file, fallback) {
  try { return JSON.parse(await fs.readFile(path.join(DATA, file), 'utf8')); } catch { return fallback; }
}

// Écriture atomique : on n'écrase jamais un bon fichier avec un fichier à moitié écrit
export async function writeJSON(file, obj) {
  const full = path.join(DATA, file);
  await fs.mkdir(path.dirname(full), { recursive: true });
  const tmp = full + '.tmp';
  await fs.writeFile(tmp, JSON.stringify(obj, null, 0));
  await fs.rename(tmp, full);
}

export const hash = s => crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 12);

// Heure de New York (ET) -> ISO UTC, en tenant compte de l'heure d'été
export function etToUTC(y, mo, d, h, mi) {
  const guess = Date.UTC(y, mo - 1, d, h + 5, mi);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(guess)).map(p => [p.type, p.value]));
  const shown = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
  const want = Date.UTC(y, mo - 1, d, h, mi);
  return new Date(guess + (want - shown)).toISOString();
}

// "2.8%" -> {v:2.8,u:'%'} ; "190K" -> {v:190,u:'K'} ; "-16.5" -> {v:-16.5,u:''} ; "£17.0B" -> {v:17,u:'B',p:'£'}
export function num(s) {
  if (s == null) return null;
  const t = String(s).replace(/\u2212/g, '-').replace(/,/g, '').trim();
  if (!t || /^(-|—|n\/a|na)$/i.test(t)) return null;
  const m = t.match(/^([£$€¥]?)\s*(-?\d+(?:\.\d+)?)\s*(%|K|M|B|T|bp)?/i);
  if (!m) return null;
  return { v: parseFloat(m[2]), u: (m[3] || '').toUpperCase() === 'BP' ? 'bp' : (m[3] || '').toUpperCase().replace('%', '%'), p: m[1] || '' };
}

// Lecteur RSS/Atom minimal, sans dépendance
export function parseFeed(xml) {
  const items = [];
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  const tag = (b, n) => {
    const m = b.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${n}>`, 'i'));
    return m ? decode(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')).trim() : '';
  };
  for (const b of blocks) {
    let link = tag(b, 'link');
    if (!link) { const m = b.match(/<link[^>]*href="([^"]+)"/i); link = m ? m[1] : ''; }
    const date = tag(b, 'pubDate') || tag(b, 'dc:date') || tag(b, 'updated') || tag(b, 'published');
    const t = Date.parse(date);
    items.push({ title: strip(tag(b, 'title')), link: link.trim(), t: isNaN(t) ? null : new Date(t).toISOString() });
  }
  return items.filter(i => i.title && i.link);
}
export const strip = s => decode(String(s).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
export function decode(s) {
  return String(s).replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
}

export const iso = d => new Date(d).toISOString();
export const ymd = d => new Date(d).toISOString().slice(0, 10);
