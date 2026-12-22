// Gemma on the device for studying (Android and PC, after the download in Settings → Intelligenza artificiale):
// summary / explanation / translation of a selection or a page, questions answered from your own notes (with the
// note, page and minute they come from), and a quiz made from a note. Nothing leaves the device.
import { askGemma } from './gemma';
import type { InkBlock, Note } from './db';
import { mindLines, scanNotes } from './db';
import { fmtTime } from './recorder';
import { $t } from './i18n';
/** What is typed in the text boxes and sticky notes of a page. */
const boxText = (p: { items?: { type: string; text?: string }[] }) => (p.items ?? []).filter((i) => i.type === 'sticky' && i.text?.trim()).map((i) => i.text!.trim()).join('\n');

export type Assist = 'riassunto' | 'spiega' | 'traduci';
export const TRANSLATE_TO: { id: string; label: string }[] = [
  { id: 'italiano', label: $t("Italiano") }, { id: 'inglese', label: $t("Inglese") }, { id: 'francese', label: $t("Francese") },
  { id: 'spagnolo', label: $t("Spagnolo") }, { id: 'tedesco', label: $t("Tedesco") }, { id: 'portoghese', label: $t("Portoghese") },
];
const SYS = "Sei un assistente di studio. Rispondi in modo chiaro e fedele al testo, senza inventare informazioni.";
/** Gemma reads about 4000 tokens: a longer text is cut for a translation (the start), and for a summary or an
 *  explanation it is condensed from all of it (see digest). */
const MAX_IN = 7000;
const cut = (t: string) => (t.length > MAX_IN ? t.slice(0, MAX_IN) + ' […]' : t);

/**
 * A long text (a 500-page PDF, a big note) condensed to `max` characters taken from all of it, not only the start:
 * the text is divided into equal parts, and from each part the sentences that best carry the words of the whole
 * text are kept, in their order. Fast (no AI) and it covers the beginning, the middle and the end alike.
 */
export function digest(text: string, max = MAX_IN): string {
  const t = text.replace(/\s+\n/g, '\n').trim();
  if (t.length <= max) return t;
  // PDF text breaks every printed line: sentences are cut only at their own punctuation (or a blank line).
  const sents = t.split(/\n\s*\n/).flatMap((b) => b.replace(/\s*\n\s*/g, ' ').split(/(?<=[.!?;])\s+/)).map((x) => x.trim()).filter((x) => x.length > 25 && x.length < 600);
  if (!sents.length) return cut(t);
  const words = (x: string) => fold(x).split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !STOP.has(w));
  const tf = new Map<string, number>();
  for (const x of sents) for (const w of new Set(words(x))) tf.set(w, (tf.get(w) ?? 0) + 1);
  // Words in almost every sentence (headers, page footers) say little.
  const common = sents.length * 0.3;
  // Words already taken count less: the kept sentences say different things, not the same thing many times.
  const seen = new Set<string>();
  const score = (x: string) => { const ws = words(x); let v = 0; for (const w of new Set(ws)) { const f = tf.get(w) ?? 0; if (f > 1 && f < common) v += Math.log(1 + f) * (seen.has(w) ? 0.25 : 1); } return v / Math.sqrt(4 + ws.length); };
  const taken = new Set<string>();
  const parts = Math.min(24, Math.max(4, Math.round(t.length / 20000)));
  const per = Math.floor(max / parts) - 8;
  const out: string[] = [];
  for (let k = 0; k < parts; k++) {
    const seg = sents.slice(Math.floor((k * sents.length) / parts), Math.floor(((k + 1) * sents.length) / parts));
    const keep: { x: string; i: number }[] = [];
    let used = 0;
    // A few picks per part, each time the best sentence given what is already taken (a sample of long parts).
    const pool = seg.length > 400 ? seg.filter((_, i) => i % Math.ceil(seg.length / 400) === 0) : seg;
    for (let n = 0; n < 6 && used < per * 0.9; n++) {
      let b: { x: string; i: number; s: number } | null = null;
      pool.forEach((x, i) => { if (taken.has(x) || used + x.length + 1 > per) return; const v = score(x); if (!b || v > b.s) b = { x, i, s: v }; });
      if (!b) break;
      const c = b as { x: string; i: number; s: number };
      keep.push(c); used += c.x.length + 1; taken.add(fold(c.x)); taken.add(c.x); for (const w of words(c.x)) seen.add(w);
    }
    if (keep.length) out.push(keep.sort((a, b) => a.i - b.i).map((b) => b.x).join(' '));
  }
  return out.join('\n…\n');
}

/** Summary, explanation or translation of a piece of text (the text of a selection, a page or a note). */
export function assistText(kind: Assist, text: string, onText?: (t: string) => void, to = 'inglese') {
  const long = kind !== 'traduci' && text.trim().length > MAX_IN;
  const t = kind === 'traduci' ? cut(text.trim()) : digest(text);
  // A long text arrives as the key sentences of every part, joined by "…": the AI is told so.
  const note = long ? 'Il testo è molto lungo: qui sotto ci sono le frasi principali di tutte le sue parti, in ordine, separate da «…». ' : '';
  const prompt = kind === 'riassunto'
    ? `${note}Riassumi in italiano, con un elenco puntato breve dei punti principali e una frase finale di sintesi.${/^\[(Testo|Scritto|Registrazione|Elenco|Mappa)/m.test(t) ? ' Il testo ha più parti, indicate tra parentesi quadre (testo scritto, scrittura a mano, registrazioni): riassumile tutte, non solo la più lunga.' : ''} Non scrivere frasi introduttive come «Ecco il riassunto».\n\n${t}`
    : kind === 'spiega'
      ? `${note}Spiega in italiano, in modo semplice come a uno studente, cosa significa questo testo; se ci sono termini difficili o formule, spiegali uno per uno:\n\n${t}`
      : `Traduci in ${to} questo testo. Scrivi solo la traduzione, mantenendo gli a capo e le formule:\n\n${t}`;
  return askGemma({ system: SYS, prompt, temperature: kind === 'traduci' ? 0.1 : 0.3, maxTokens: 900, onText });
}

// ---- "Chiedi alle tue note" ----
export interface Source { n: number; note: string; title: string; page?: string; pageNo?: number; rec?: { id: string; t: number }; text: string }
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const STOP = new Set('il lo la i gli le un uno una di a da in con su per tra fra e o ma che chi cosa come quando dove perche perché non si mi ti ci vi del della dei delle degli al allo alla ai agli alle dal dalla nel nella nei sul sulla è sono era essere ha hanno ho quale quali quanto questo questa quello quella'.split(' '));
const terms = (q: string) => [...new Set(fold(q).split(/[^a-z0-9àèéìòù]+/).filter((w) => w.length > 2 && !STOP.has(w)))];

/** Every piece of text the notes hold: typed text, handwriting read, PDF pages, recordings (by minute). */
function pieces(n: Note, over = 200): Omit<Source, 'n'>[] {
  const out: Omit<Source, 'n'>[] = [];
  const title = n.title || $t("Nota senza titolo");
  for (const b of n.blocks) {
    // Long texts are split (a little overlap), so the part that answers is found and fits.
    // (over = 0: whole, for the text of a note.)
    const step = over ? 1200 : Infinity;
    const split = (t: string) => { for (let k = 0; k < t.length; k += step) out.push({ note: n.id, title, text: t.slice(k, k + step + over) }); };
    if (b.type === 'text' && b.text.trim()) split(b.text);
    else if (b.type === 'checklist') split(b.items.map((i) => i.text).join('\n'));
    else if (b.type === 'mind') split(mindLines(b).map((l) => '  '.repeat(l.depth) + l.text).join('\n'));
    else if (b.type === 'ink') {
      const ink = b as InkBlock;
      (ink.pages ?? []).forEach((p, i) => {
        const t = [p.title, p.hw, boxText(p), p.text].filter(Boolean).join('\n');
        // Long PDF pages are split, so the part that answers is found.
        for (let k = 0; k < t.length; k += step) out.push({ note: n.id, title, page: p.id, pageNo: i + 1, text: t.slice(k, k + step + over) });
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

/** Gemma holds 4096 tokens in all (on Android and on the PC): the notes it reads are what is left after the
 *  instructions and the answer.  */
const CTX_TOKENS = 4096;
// Kept on the safe side (2.6 characters per token) and not too long: on a tablet's processor every 1000
// characters more is several seconds more before the answer starts.
const budgetFor = (answerTokens: number) => Math.min(8000, (CTX_TOKENS - answerTokens - 400) * 2.6);

export type AskStyle = 'breve' | 'precisa' | 'punti' | 'approfondita';
export const ASK_STYLES: { id: AskStyle; label: string; hint: string }[] = [
  { id: 'breve', label: $t("Breve"), hint: $t("Due o tre frasi") },
  { id: 'precisa', label: $t("Precisa"), hint: $t("Solo l’essenziale, con le definizioni esatte degli appunti") },
  { id: 'punti', label: $t("A punti"), hint: $t("Un elenco puntato, comodo da ripassare") },
  { id: 'approfondita', label: $t("Approfondita"), hint: $t("Spiegata per bene, con gli esempi degli appunti; legge più materiale e ci mette di più") },
];
const STYLE: Record<AskStyle, { how: string; tokens: number; max: number }> = {
  breve: { how: 'Rispondi in italiano in due o tre frasi al massimo.', tokens: 260, max: 6 },
  precisa: { how: 'Rispondi in italiano in modo preciso ed essenziale: usa i termini e le definizioni esatte degli appunti, niente frasi di contorno.', tokens: 520, max: 8 },
  punti: { how: 'Rispondi in italiano con un elenco puntato breve (una riga per punto), seguito da una frase finale di sintesi.', tokens: 600, max: 8 },
  approfondita: { how: 'Rispondi in italiano in modo approfondito e ordinato: spiega il concetto passo per passo, collega le parti tra loro e riporta gli esempi presenti negli appunti.', tokens: 1000, max: 14 },
};

export interface AskOptions {
  /** Only these notes (none = all the notes). */
  notes?: string[];
  style?: AskStyle;
  /** When the notes are not enough, the AI may add what it knows, written apart and marked. */
  general?: boolean;
  /** What it is doing, for the panel (e.g. "Leggo le note: 1 di 3"). */
  onStatus?: (s: string) => void;
}

/** Every piece of the notes allowed (all of them, or only the ones chosen), read one note at a time. */
async function allPieces(only?: string[]) {
  const ids = only?.length ? new Set(only) : null;
  const per = await scanNotes((n) => !n.deletedAt && !n.purged && !n.secure && (!ids || ids.has(n.id)) && pieces(n));
  return per.flat();
}

/** The pieces that best match the question (a simple score of the words it shares, rarer words count more). */
export async function findSources(q: string, max = 6, only?: string[]): Promise<Source[]> {
  return rank(q, await allPieces(only)).slice(0, max).map((p, i) => ({ ...p, n: i + 1 }));
}
function rank(q: string, ps: Omit<Source, 'n'>[]): Omit<Source, 'n'>[] {
  const ws = terms(q);
  if (!ws.length) return [];
  const all = ps.map((p) => ({ p, f: fold(p.text + ' ' + p.title) }));
  const df = new Map(ws.map((w) => [w, all.filter((x) => x.f.includes(w)).length]));
  return all.map(({ p, f }) => {
    let s = 0;
    for (const w of ws) { const c = f.split(w).length - 1; if (c) s += (1 + Math.log(c)) * Math.log(1 + all.length / (df.get(w) || 1)); }
    return { p, s: s / Math.sqrt(1 + f.length / 600) };
  }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.p);
}

export const sourceLabel = (s: Source) => s.rec ? `${s.title} · ${fmtTime(s.rec.t)}` : s.pageNo ? `${s.title} · ${$t("pag. {0}", [s.pageNo])}` : s.title;
const block = (s: Source) => `[${s.n}] (${sourceLabel(s)})\n${s.text.trim()}\n\n`;

/** The material for a question: with notes chosen and little text, all of it in order (any question works,
 *  even "riassumi"); otherwise the best pieces first. `room` is how much fits. */
export async function pickMaterial(q: string, o: AskOptions, room: number, max: number): Promise<Source[]> {
  const ps = await allPieces(o.notes);
  const total = ps.reduce((a, p) => a + p.text.length + 60, 0);
  let chosen: Omit<Source, 'n'>[];
  if (o.notes?.length && total <= room) chosen = ps;
  else {
    chosen = rank(q, ps).slice(0, max);
    // Chosen notes but no word of the question in them ("di cosa parla?"): their text from the start.
    if (!chosen.length && o.notes?.length) chosen = ps;
  }
  return chosen.map((p, i) => ({ ...p, n: i + 1 }));
}

/** The question answered with what the notes say, citing them as [1], [2]… */
export async function askNotes(q: string, onText?: (t: string) => void, o: AskOptions = {}): Promise<{ answer: string; sources: Source[] }> {
  const st = STYLE[o.style ?? 'breve'];
  const room = budgetFor(st.tokens);
  const deep = o.style === 'approfondita';
  // The deep answer reads up to three times as much: first what is useful is taken from each part, then answered.
  const sources = await pickMaterial(q, o, deep ? room * 3 : room, deep ? st.max * 2 : st.max);
  const general = !!o.general;
  if (!sources.length && !general) return { answer: '', sources };
  let used: Source[] = [], ctx = '', extracted = false;
  for (const s of sources) { const piece = block(s); if (ctx.length + piece.length > room) break; ctx += piece; used = [...used, s]; }
  if (deep && used.length < sources.length) {
    const parts: { text: string; srcs: Source[] }[] = [];
    let cur = { text: '', srcs: [] as Source[] };
    for (const s of sources) {
      const piece = block(s);
      if (cur.text && cur.text.length + piece.length > room) { parts.push(cur); cur = { text: '', srcs: [] }; }
      cur.text += piece.length > room ? piece.slice(0, room) : piece; cur.srcs.push(s);
    }
    if (cur.text) parts.push(cur);
    const read = parts.slice(0, 3);
    const notesOut: string[] = [];
    for (const [i, { text: part }] of read.entries()) {
      o.onStatus?.($t("Leggo le note: {0} di {1}", [i + 1, read.length]));
      const x = await askGemma({
        system: SYS,
        prompt: `Appunti:\n\n${part}Domanda: ${q}\n\nRiporta in italiano, in forma di elenco, solo le informazioni di questi appunti utili per rispondere alla domanda, ognuna con il numero dell'appunto tra parentesi quadre, per esempio [2]. Se non c'è niente di utile scrivi solo: niente.`,
        temperature: 0.1, maxTokens: 450,
      });
      if (!/^\s*niente\.?\s*$/i.test(x)) notesOut.push(x.trim());
    }
    o.onStatus?.('');
    ctx = notesOut.length ? notesOut.join('\n') + '\n\n' : '';
    used = read.flatMap((x) => x.srcs);
    extracted = true;
  }
  const rules = general
    ? " Usa prima di tutto gli appunti forniti e dopo ogni informazione presa da lì indica tra parentesi quadre il numero dell'appunto, per esempio [2]. Se negli appunti manca qualcosa di utile puoi aggiungerlo da quello che sai, ma solo alla fine, in un paragrafo a parte che inizia con «Fuori dagli appunti:», senza numeri tra parentesi."
    : " Usa solo gli appunti forniti. Dopo ogni informazione indica tra parentesi quadre il numero dell'appunto da cui viene, per esempio [2]. Se negli appunti la risposta non c'è, dillo.";
  const answer = await askGemma({
    system: SYS + rules,
    prompt: `${ctx.trim() ? `${extracted ? 'Informazioni prese dagli appunti' : 'Appunti'}:\n\n${ctx}` : 'Negli appunti non c\'è niente su questo.\n\n'}Domanda: ${q}\n\n${st.how}`,
    temperature: 0.2, maxTokens: st.tokens, onText,
  });
  return { answer, sources: used };
}

// ---- quiz from a note ----
/** All the text of a note (typed, handwriting read, PDF, recordings), for a quiz or a summary. */
export const noteText = (n: Note) => pieces(n, 0).map((p) => p.text).join('\n\n');
/** 1.9.07: the same, with each kind of content named («Testo», «Scritto a mano, pagina 2», «Registrazione»), so a
 *  summary covers all of them: on the tablet it summarised only the recording and left out the typed text and the
 *  handwriting. */
export function noteTextParts(n: Note): string {
  const out: string[] = [];
  for (const b of n.blocks) {
    if (b.type === 'text' && b.text.trim()) out.push(`[Testo scritto]\n${b.text.trim()}`);
    else if (b.type === 'checklist' && b.items.length) out.push(`[Elenco]\n${b.items.map((i) => '- ' + i.text).join('\n')}`);
    else if (b.type === 'mind') out.push(`[Mappa]\n${mindLines(b).map((l) => '  '.repeat(l.depth) + l.text).join('\n')}`);
    else if (b.type === 'ink') {
      const ink = b as InkBlock;
      (ink.pages ?? []).forEach((p, i) => {
        if (p.hw?.trim()) out.push(`[Scritto a mano, pagina ${i + 1}]\n${[p.title, p.hw].filter(Boolean).join('\n')}`);
        const boxes = boxText(p);
        if (boxes) out.push(`[Caselle di testo, pagina ${i + 1}]\n${boxes}`);
        if (p.text?.trim()) out.push(`[Testo della pagina ${i + 1}]\n${p.text.trim()}`);
      });
      for (const r of ink.audio ?? []) {
        const t = (r.transcript ?? []).map((x) => x.text).join(' ').trim();
        if (t) out.push(`[Registrazione${r.title ? ': ' + r.title : ''}]\n${t}`);
      }
    }
  }
  return out.join('\n\n');
}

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
