// Gemma on the device for studying (Android and PC, after the download in Settings → Intelligenza artificiale):
// summary / explanation / translation of a selection or a page, questions answered from your own notes (with the
// note, page and minute they come from), and a quiz made from a note. Nothing leaves the device.
import { askGemma } from './gemma';
import type { InkBlock, Note } from './db';
import { db, mindLines } from './db';
import { fmtTime } from './recorder';
import { $t } from './i18n';

export type Assist = 'riassunto' | 'spiega' | 'traduci';
export const TRANSLATE_TO: { id: string; label: string }[] = [
  { id: 'italiano', label: $t("Italiano") }, { id: 'inglese', label: $t("Inglese") }, { id: 'francese', label: $t("Francese") },
  { id: 'spagnolo', label: $t("Spagnolo") }, { id: 'tedesco', label: $t("Tedesco") }, { id: 'portoghese', label: $t("Portoghese") },
];
const SYS = "Sei un assistente di studio. Rispondi in modo chiaro e fedele al testo, senza inventare informazioni.";
/** Gemma reads about 4000 tokens: long texts are cut (the start is kept, where the topic usually is). */
const MAX_IN = 7000;
const cut = (t: string) => (t.length > MAX_IN ? t.slice(0, MAX_IN) + ' […]' : t);

/** Summary, explanation or translation of a piece of text (the text of a selection, a page or a note). */
export function assistText(kind: Assist, text: string, onText?: (t: string) => void, to = 'inglese') {
  const t = cut(text.trim());
  const prompt = kind === 'riassunto'
    ? `Riassumi in italiano, con un elenco puntato breve dei punti principali e una frase finale di sintesi:\n\n${t}`
    : kind === 'spiega'
      ? `Spiega in italiano, in modo semplice come a uno studente, cosa significa questo testo; se ci sono termini difficili o formule, spiegali uno per uno:\n\n${t}`
      : `Traduci in ${to} questo testo. Scrivi solo la traduzione, mantenendo gli a capo e le formule:\n\n${t}`;
  return askGemma({ system: SYS, prompt, temperature: kind === 'traduci' ? 0.1 : 0.3, maxTokens: 900, onText });
}

// ---- "Chiedi alle tue note" ----
export interface Source { n: number; note: string; title: string; page?: string; pageNo?: number; rec?: { id: string; t: number }; text: string }
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const STOP = new Set('il lo la i gli le un uno una di a da in con su per tra fra e o ma che chi cosa come quando dove perche perché non si mi ti ci vi del della dei delle degli al allo alla ai agli alle dal dalla nel nella nei sul sulla è sono era essere ha hanno ho quale quali quanto questo questa quello quella'.split(' '));
const terms = (q: string) => [...new Set(fold(q).split(/[^a-z0-9àèéìòù]+/).filter((w) => w.length > 2 && !STOP.has(w)))];

/** Every piece of text the notes hold: typed text, handwriting read, PDF pages, recordings (by minute). */
function pieces(n: Note): Omit<Source, 'n'>[] {
  const out: Omit<Source, 'n'>[] = [];
  const title = n.title || $t("Nota senza titolo");
  for (const b of n.blocks) {
    if (b.type === 'text' && b.text.trim()) out.push({ note: n.id, title, text: b.text });
    else if (b.type === 'checklist') { const t = b.items.map((i) => i.text).join('\n'); if (t.trim()) out.push({ note: n.id, title, text: t }); }
    else if (b.type === 'mind') { const t = mindLines(b).map((l) => '  '.repeat(l.depth) + l.text).join('\n'); if (t.trim()) out.push({ note: n.id, title, text: t }); }
    else if (b.type === 'ink') {
      const ink = b as InkBlock;
      (ink.pages ?? []).forEach((p, i) => {
        const t = [p.title, p.hw, p.text].filter(Boolean).join('\n');
        // Long PDF pages are split, so the part that answers is found.
        for (let k = 0; k < t.length; k += 1200) out.push({ note: n.id, title, page: p.id, pageNo: i + 1, text: t.slice(k, k + 1400) });
      });
      for (const r of ink.audio ?? []) {
        const segs = r.transcript ?? [];
        for (let k = 0; k < segs.length; k += 8) {
          const g = segs.slice(k, k + 10);
          out.push({ note: n.id, title: `${title} · ${r.title || $t("registrazione")}`, rec: { id: r.id, t: g[0].t0 }, text: g.map((x) => x.text).join(' ') });
        }
      }
    }
  }
  return out.filter((x) => x.text.trim().length > 8);
}

/** The pieces that best match the question (a simple score of the words it shares, rarer words count more). */
export async function findSources(q: string, max = 6): Promise<Source[]> {
  const ws = terms(q);
  if (!ws.length) return [];
  const notes = (await db.notes.toArray()).filter((n) => !n.deletedAt && !n.purged && !n.secure);
  const all = notes.flatMap(pieces).map((p) => ({ p, f: fold(p.text + ' ' + p.title) }));
  const df = new Map(ws.map((w) => [w, all.filter((x) => x.f.includes(w)).length]));
  const scored = all.map(({ p, f }) => {
    let s = 0;
    for (const w of ws) { const c = f.split(w).length - 1; if (c) s += (1 + Math.log(c)) * Math.log(1 + all.length / (df.get(w) || 1)); }
    return { p, s: s / Math.sqrt(1 + f.length / 600) };
  }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
  return scored.slice(0, max).map((x, i) => ({ ...x.p, n: i + 1 }));
}

export const sourceLabel = (s: Source) => s.rec ? `${s.title} · ${fmtTime(s.rec.t)}` : s.pageNo ? `${s.title} · ${$t("pag. {0}", [s.pageNo])}` : s.title;

/** The question answered with what the notes say, citing them as [1], [2]… */
export async function askNotes(q: string, onText?: (t: string) => void): Promise<{ answer: string; sources: Source[] }> {
  const sources = await findSources(q);
  if (!sources.length) return { answer: '', sources };
  let ctx = '', used: Source[] = [];
  for (const s of sources) { const piece = `[${s.n}] (${sourceLabel(s)})\n${s.text.trim()}\n\n`; if (ctx.length + piece.length > MAX_IN) break; ctx += piece; used = [...used, s]; }
  const answer = await askGemma({
    system: SYS + " Usa solo gli appunti forniti. Dopo ogni informazione indica tra parentesi quadre il numero dell'appunto da cui viene, per esempio [2]. Se negli appunti la risposta non c'è, dillo.",
    prompt: `Appunti:\n\n${ctx}Domanda: ${q}\n\nRispondi in italiano, in poche frasi.`, temperature: 0.2, maxTokens: 700, onText,
  });
  return { answer, sources: used };
}

// ---- quiz from a note ----
/** All the text of a note (typed, handwriting read, PDF, recordings), for a quiz or a summary. */
export const noteText = (n: Note) => pieces(n).map((p) => p.text).join('\n\n');

/** Questions and answers from a text: "D: … / R: …" pairs read from Gemma's answer. */
export async function quizFrom(text: string, count = 6, onText?: (t: string) => void): Promise<{ front: string; back: string }[]> {
  const out = await askGemma({
    system: SYS,
    prompt: `Da questi appunti prepara ${count} domande di verifica, con risposta breve e corretta presa dal testo. Scrivi ogni domanda su una riga che inizia con "D:" e la risposta sulla riga dopo, che inizia con "R:". Nient'altro.\n\n${cut(text)}`,
    temperature: 0.3, maxTokens: 900, onText,
  });
  return parseQA(out);
}
export function parseQA(t: string): { front: string; back: string }[] {
  const out: { front: string; back: string }[] = [];
  let q = '';
  for (const raw of t.split('\n')) {
    const l = raw.trim().replace(/^\d+[.)]\s*/, '').replace(/^\*\*|\*\*$/g, '');
    const m = /^(D|Domanda)\s*[:.]\s*(.+)$/i.exec(l), a = /^(R|Risposta)\s*[:.]\s*(.+)$/i.exec(l);
    if (m) q = m[2].trim();
    else if (a && q) { out.push({ front: q, back: a[2].trim() }); q = ''; }
  }
  return out;
}
