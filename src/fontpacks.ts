// Alphabets for e-books, downloaded only when a book needs them (never bundled with the app).
// The fonts come from Fontsource (Noto fonts, free licence) split in small pieces by character range:
// only the pieces with characters the book really uses are downloaded, then kept on the device.
import Dexie, { type Table } from 'dexie';
import { $t } from './i18n';

const CDN = 'https://cdn.jsdelivr.net/npm/@fontsource';

export interface Pack { id: string; label: string; pkg: string; test: RegExp; approxMB: number }
export const PACKS: Pack[] = [
  { id: 'europa', label: $t("Greco, cirillico (russo, ucraino, bulgaro…), lettere latine speciali (polacco, ceco, turco, rumeno…) e vietnamita"), pkg: 'noto-serif', test: /[Ā-ɏͰ-Ͽἀ-῿Ѐ-ԯḀ-ỿ]/u, approxMB: 0.6 },
  { id: 'armenian', label: $t("Armeno"), pkg: 'noto-serif-armenian', test: /[԰-֏]/u, approxMB: 0.05 },
  { id: 'georgian', label: $t("Georgiano"), pkg: 'noto-serif-georgian', test: /[Ⴀ-ჿⴀ-⴯Ა-Ჿ]/u, approxMB: 0.08 },
  { id: 'ethiopic', label: $t("Etiope (amarico, tigrino…)"), pkg: 'noto-serif-ethiopic', test: /[ሀ-᎟ⶀ-⷟]/u, approxMB: 0.4 },
  { id: 'sc', label: $t("Cinese semplificato"), pkg: 'noto-serif-sc', test: /[一-鿿㐀-䶿]/u, approxMB: 7 },
  { id: 'tc', label: $t("Cinese tradizionale"), pkg: 'noto-serif-tc', test: /(?!)/u, approxMB: 8 },
  { id: 'jp', label: $t("Giapponese"), pkg: 'noto-serif-jp', test: /[぀-ヿㇰ-ㇿ]/u, approxMB: 7 },
  { id: 'kr', label: $t("Coreano"), pkg: 'noto-serif-kr', test: /[가-힯ᄀ-ᇿ㄰-㆏]/u, approxMB: 6 },
];
/** Scripts whose letters change shape or run right to left: drawn with the device's own fonts instead. */
export const COMPLEX = /[֐-ࣿיִ-﷿ﹰ-﻿ऀ-෿฀-໿ༀ-࿿က-႟ក-៿᠀-᢯ꠀ-꯿]/u;

class FontDb extends Dexie {
  files!: Table<{ url: string; pack: string; data: ArrayBuffer; size: number }, string>;
  constructor() { super('note-fonts'); this.version(1).stores({ files: 'url, pack' }); }
}
const fdb = new FontDb();

interface Piece { url: string; ranges: [number, number][] }
const cssCache = new Map<string, Promise<Piece[]>>();
/** The pieces of a pack, with the characters each one covers (read from the pack's style sheet). */
function pieces(p: Pack): Promise<Piece[]> {
  if (!cssCache.has(p.id)) cssCache.set(p.id, (async () => {
    const r = await fetch(`${CDN}/${p.pkg}@5/400.css`);
    if (!r.ok) throw new Error($t("download non riuscito ({0})", [r.status]));
    const css = await r.text();
    const out: Piece[] = [];
    for (const block of css.split('@font-face').slice(1)) {
      const file = /url\(\.\/files\/([^)]+?\.woff)\)/.exec(block)?.[1];
      const range = /unicode-range:\s*([^;]+);/.exec(block)?.[1];
      if (!file || !range) continue;
      const ranges = range.split(',').map((x) => { const [a, b] = x.trim().replace(/^U\+/i, '').split('-'); return [parseInt(a, 16), parseInt(b ?? a, 16)] as [number, number]; });
      out.push({ url: `${CDN}/${p.pkg}@5/files/${file}`, ranges });
    }
    return out;
  })().catch((e) => { cssCache.delete(p.id); throw e; }));
  return cssCache.get(p.id)!;
}
/**
 * WOFF → plain TrueType, unpacked with the browser's own zlib: the PDF library's built-in unpacker
 * damages some pieces (missing letters, broken accents), the browser's does not.
 */
async function woffToSfnt(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const v = new DataView(buf);
  if (v.getUint32(0) !== 0x774f4646) return buf; // not 'wOFF'
  const flavor = v.getUint32(4), n = v.getUint16(12);
  const tables: { tag: number; off: number; comp: number; orig: number; sum: number; data?: Uint8Array }[] = [];
  for (let i = 0; i < n; i++) {
    const o = 44 + i * 20;
    tables.push({ tag: v.getUint32(o), off: v.getUint32(o + 4), comp: v.getUint32(o + 8), orig: v.getUint32(o + 12), sum: v.getUint32(o + 16) });
  }
  for (const t of tables) {
    const raw = new Uint8Array(buf, t.off, t.comp);
    if (t.comp >= t.orig) { t.data = raw; continue; }
    const ds = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate'));
    t.data = new Uint8Array(await new Response(ds).arrayBuffer());
  }
  const pad = (x: number) => (x + 3) & ~3;
  let size = 12 + 16 * n;
  for (const t of tables) size += pad(t.data!.length);
  const out = new Uint8Array(size), w = new DataView(out.buffer);
  let es = 0; while (1 << (es + 1) <= n) es++;
  w.setUint32(0, flavor); w.setUint16(4, n); w.setUint16(6, 16 << es); w.setUint16(8, es); w.setUint16(10, n * 16 - (16 << es));
  let off = 12 + 16 * n;
  tables.forEach((t, i) => {
    const o = 12 + i * 16;
    w.setUint32(o, t.tag); w.setUint32(o + 4, t.sum); w.setUint32(o + 8, off); w.setUint32(o + 12, t.data!.length);
    out.set(t.data!, off); off += pad(t.data!.length);
  });
  return out.buffer;
}

const covers = (pc: Piece, cp: number) => pc.ranges.some(([a, b]) => cp >= a && cp <= b);

/** Which packs a text needs (Chinese characters count as simplified unless the book says traditional). */
export function packsFor(text: string, lang?: string): Pack[] {
  const need = PACKS.filter((p) => p.test.test(text));
  if (/^zh-(tw|hk|hant)/i.test(lang ?? '') && need.some((p) => p.id === 'sc')) return [...need.filter((p) => p.id !== 'sc'), PACKS.find((p) => p.id === 'tc')!];
  if (/^ja/i.test(lang ?? '') && need.some((p) => p.id === 'sc')) return [...need.filter((p) => p.id !== 'sc' && p.id !== 'jp'), PACKS.find((p) => p.id === 'jp')!];
  return need;
}

/** The pieces of `pack` covering the characters of `text` (all of them when text is null). */
async function needed(pack: Pack, text: string | null) {
  const all = await pieces(pack);
  if (text === null) return all;
  // Only characters beyond Western European ones count (the book font has those).
  const cps = Array.from(new Set(Array.from(text, (c) => c.codePointAt(0)!))).filter((cp) => cp > 0xff && !(cp >= 0x2000 && cp <= 0x206f));
  return all.filter((pc) => cps.some((cp) => covers(pc, cp)));
}

/** How much is still to download for these packs and this text (bytes, estimated from what is known). */
export async function missing(packs: Pack[], text: string | null) {
  let n = 0, files = 0;
  for (const p of packs) for (const pc of await needed(p, text)) if (!(await fdb.files.get(pc.url))) { files++; n += p.id.length === 2 ? 70_000 : 40_000; }
  return { files, bytes: n };
}

/** Downloads (once) the pieces needed; returns the font files to use, each with the characters it covers. */
export async function ensure(packs: Pack[], text: string | null, progress: (s: string) => void = () => {}) {
  const out: { data: ArrayBuffer; ranges: [number, number][]; whole: boolean }[] = [];
  for (const p of packs) {
    const list = await needed(p, text);
    let i = 0;
    for (const pc of list) {
      i++;
      let row = await fdb.files.get(pc.url);
      if (!row) {
        progress($t("Scarico l’alfabeto: {0} {1}", [p.label.split(' (')[0], list.length > 1 ? `${i}/${list.length}` : '']));
        const r = await fetch(pc.url);
        if (!r.ok) throw new Error($t("download non riuscito ({0})", [r.status]));
        const data = await woffToSfnt(await r.arrayBuffer());
        row = { url: pc.url, pack: p.id, data, size: data.byteLength };
        await fdb.files.put(row);
      }
      // Pieces saved by an earlier version are still WOFF: unpack them now.
      if (new DataView(row.data).getUint32(0) === 0x774f4646) { row = { ...row, data: await woffToSfnt(row.data) }; await fdb.files.put(row); }
      // Small pieces go into the PDF whole: cutting them down loses accented letters built from two parts.
      out.push({ data: row.data, ranges: pc.ranges, whole: !['sc', 'tc', 'jp', 'kr'].includes(p.id) });
    }
  }
  return out;
}

/** Packs on this device and their size (Settings). */
export async function installed(): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  await fdb.files.each((r) => { out[r.pack] = (out[r.pack] ?? 0) + r.size; });
  return out;
}
export async function removePack(id: string) { await fdb.files.where('pack').equals(id).delete(); }
