import { plainMath } from './plainmath';
// Questions written by Gemma (on the device) for flashcards and quizzes, with choices:
// how many, which format, how hard, what to focus on, and example questions to imitate.
//
// - The whole material is covered: it is cut into parts and the questions are shared out among all the parts
//   (a model given a long text tends to ask only about its beginning).
// - No two questions alike: each request sees the questions already made, and near-duplicates are dropped.
// - Example questions belong to ONE series only: they live in the series object (never saved), are used as
//   examples of style and level, never as content, and a new series starts without them.
// - Each question can be judged at once: 👎 replaces it with a new one from the same part of the material.
import { askGemma } from './gemma';

export type GenFormat = 'qa' | 'mc' | 'tf' | 'cloze' | 'mix';
export type GenLevel = 'facile' | 'media' | 'difficile' | 'mista';
export interface GenOptions {
  count: number;
  format: GenFormat;
  level: GenLevel;
  /** Topics to focus on (empty = everything). */
  focus: string;
  /** Example questions for this series only (style and level, not content). */
  examples: string;
}
export interface GenItem {
  id: string;
  kind: 'qa' | 'mc' | 'tf' | 'cloze';
  q: string;
  a: string;
  options?: string[];
  correct?: number;
  /** Which part of the material it comes from (to make a replacement from the same part). */
  part: number;
  /** The user's quick judgement. */
  vote?: 'up' | 'down';
}
export const DEFAULT_GEN: GenOptions = { count: 10, format: 'mix', level: 'media', focus: '', examples: '' };

const PART = 2600;
const PER_CALL = 6;
/** The material in parts of about PART characters, cut between paragraphs or sentences. */
export function splitMaterial(text: string): string[] {
  const paras = text.split(/\n{2,}|\n(?=[-•*\d])/).map((p) => p.trim()).filter(Boolean);
  const out: string[] = [];
  let cur = '';
  for (const p of paras) {
    if (p.length > PART) {
      // A very long paragraph: by sentences.
      // (A "sentence" still too long, e.g. a transcription without full stops: by words.)
      const sentences = p.split(/(?<=[.!?;])\s+/).flatMap((s) => {
        if (s.length <= PART) return [s];
        const bits: string[] = []; let b = '';
        for (const w of s.split(/\s+/)) { if (b.length + w.length + 1 > PART && b) { bits.push(b); b = ''; } b += (b ? ' ' : '') + w; }
        if (b) bits.push(b);
        return bits;
      });
      for (const s of sentences) { if (cur.length + s.length > PART && cur) { out.push(cur); cur = ''; } cur += (cur ? ' ' : '') + s; }
      continue;
    }
    if (cur.length + p.length > PART && cur) { out.push(cur); cur = ''; }
    cur += (cur ? '\n' : '') + p;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const words = (s: string) => new Set(fold(s).split(/[^a-z0-9]+/).filter((w) => w.length > 3));
/** How alike two questions are (share of words in common). */
export function likeness(a: string, b: string): number {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return 0;
  let n = 0; for (const w of A) if (B.has(w)) n++;
  return n / Math.min(A.size, B.size);
}

/** How many questions for each part: in proportion to its length, every part at least one when there are enough. */
export function shareOut(parts: string[], count: number, focus = ''): number[] {
  const f = [...words(focus)];
  // With a focus, the parts that talk about it weigh much more (the others may get none).
  const weight = parts.map((p) => { const len = Math.max(200, p.length); if (!f.length) return len; const fp = fold(p); const hits = f.filter((w) => fp.includes(w)).length; return hits ? len * (1 + 3 * hits) : len * 0.05; });
  const total = weight.reduce((a, b) => a + b, 0);
  const n = parts.map(() => 0);
  if (!f.length && count >= parts.length) { for (let i = 0; i < n.length; i++) n[i] = 1; }
  let left = count - n.reduce((a, b) => a + b, 0);
  // The rest by weight (largest remainders first).
  const exact = weight.map((w) => (w / total) * left);
  exact.forEach((x, i) => { n[i] += Math.floor(x); });
  left = count - n.reduce((a, b) => a + b, 0);
  exact.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0]).slice(0, left).forEach(([, i]) => n[i]++);
  return n;
}

const FORMAT_TEXT: Record<Exclude<GenFormat, 'mix'>, string> = {
  qa: 'domanda aperta con risposta breve (una o due frasi)',
  mc: 'scelta multipla con 4 opzioni, una sola giusta, le sbagliate plausibili',
  tf: 'affermazione vero/falso (metà vere e metà false), con la spiegazione in una frase',
  cloze: 'frase da completare: una parola o espressione chiave sostituita da ___',
};
const LEVEL_TEXT: Record<GenLevel, string> = {
  facile: 'facili: definizioni e fatti principali',
  media: 'di media difficoltà: concetti, cause, relazioni',
  difficile: 'difficili: ragionamento, confronti, applicazioni, casi',
  mista: 'di difficoltà varia, dalle più facili alle più difficili',
};
/** Different angles, rotated over the parts, so the questions do not all sound the same. */
const ANGLES = ['definizioni e significati', 'cause e conseguenze (perché)', 'confronti e differenze', 'esempi e applicazioni', 'dati, nomi, date, formule', 'passaggi di un procedimento'];
const KINDS: Exclude<GenFormat, 'mix'>[] = ['qa', 'mc', 'tf', 'cloze'];

const uidq = () => Math.random().toString(36).slice(2, 10);
const SYSTEM = 'Prepari domande di verifica per uno studente, solo dal materiale fornito, corrette e senza inventare. Prima di scrivere una risposta controlla che sia giusta secondo il materiale (per vero/falso: scrivi prima la spiegazione, poi decidi). Scrivi tutto in italiano, mai parole inglesi come true o false. Formule in testo semplice (x², √x, ∫, →), mai LaTeX. Rispondi sempre e solo con JSON valido.';

function prompt(part: string, n: number, o: GenOptions, kinds: Exclude<GenFormat, 'mix'>[], made: string[], angle: string, avoid?: string) {
  const ex = o.examples.trim();
  return [
    `Materiale (una parte degli appunti):\n"""\n${part}\n"""`,
    `Scrivi ${n} domande in italiano su QUESTA parte, ${LEVEL_TEXT[o.level]}.`,
    `Formato: ${kinds.map((k) => FORMAT_TEXT[k]).join('; oppure ')}.`,
    o.focus.trim() ? `Concentrati su: ${o.focus.trim()}.` : '',
    `Varia il tipo di domanda; questa volta privilegia: ${angle}. Ogni domanda su un punto diverso del materiale.`,
    made.length ? `NON ripetere né riformulare queste domande già fatte:\n${made.slice(-14).map((q) => '- ' + q).join('\n')}` : '',
    avoid ? `Questa domanda non è piaciuta, scrivine una diversa: ${avoid}` : '',
    // Examples: only how to ask (style, length, level), never what to ask about.
    ex ? `Esempi di domande da imitare SOLO nello stile, nella lunghezza e nel livello (NON usarne gli argomenti, i dati o le parole: le domande devono riguardare solo il materiale sopra):\n<<<\n${ex.slice(0, 1000)}\n>>>` : '',
    'Rispondi solo con un array JSON: [{"tipo": "qa|mc|tf|cloze", "d": "domanda", "r": "risposta (per tf: la spiegazione, che comincia con Vero o Falso)", "opzioni": ["…"] (solo mc), "giusta": 0 (indice, solo mc), "vero": true|false (solo tf)}]',
  ].filter(Boolean).join('\n\n');
}

/** The complete {…} objects of a JSON array, also when the answer was cut short before its end. */
export function jsonObjects(t: string): unknown[] {
  const start = t.indexOf('[');
  if (start < 0) return [];
  const end = t.lastIndexOf(']');
  if (end > start) { try { const a = JSON.parse(t.slice(start, end + 1)); if (Array.isArray(a)) return a; } catch { /* below */ } }
  const out: unknown[] = [];
  let depth = 0, from = -1, inStr = false, esc = false;
  for (let i = start + 1; i < t.length; i++) {
    const c = t[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{') { if (depth++ === 0) from = i; }
    else if (c === '}' && depth > 0 && --depth === 0) { try { out.push(JSON.parse(t.slice(from, i + 1))); } catch { /* a broken one is skipped */ } }
  }
  return out;
}

export function parseItems(t: string, part: number): GenItem[] {
  const arr = jsonObjects(t);
  if (!arr.length) return [];
  const out: GenItem[] = [];
  for (const x of arr as Record<string, unknown>[]) {
    if (!x || typeof x.d !== 'string' || !x.d.trim()) continue;
    const kind = (['qa', 'mc', 'tf', 'cloze'].includes(String(x.tipo)) ? x.tipo : 'qa') as GenItem['kind'];
    // 1.9.07: formulas in plain text (no LaTeX), and no «Vero o falso?» repeated by the model (toCard adds it).
    const q = plainMath(x.d).replace(/^\s*(vero\s+o\s+falso\s*[?:.]\s*)+/i, '').trim();
    if (Array.isArray(x.opzioni)) x.opzioni = x.opzioni.map((o) => plainMath(String(o)));
    let r = plainMath(String(x.r ?? '').trim());
    if (kind === 'mc') {
      const opts = Array.isArray(x.opzioni) ? x.opzioni.map(String).filter(Boolean) : [];
      // The small model often copies the «giusta: 0» of the format: when its own answer text names exactly one
      // option, that option is the right one (seen on the tablet: answer B written, index 0 given).
      const norm = (v: string) => v.toLowerCase().replace(/^[a-d][).:]\s*/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
      const nr = norm(r);
      const hit = nr ? opts.map((o, k) => [norm(o), k] as const).filter(([o]) => o && (o === nr || (o.length > 3 && nr.includes(o)) || (nr.length > 3 && o.includes(nr)))) : [];
      const exact = hit.filter(([o]) => o === nr);
      const g = exact.length === 1 ? exact[0][1] : hit.length === 1 ? hit[0][1] : Number(x.giusta);
      if (opts.length >= 2 && g >= 0 && g < opts.length) { out.push({ id: uidq(), kind, q, a: opts[g], options: opts, correct: g, part }); continue; }
      if (r) out.push({ id: uidq(), kind: 'qa', q, a: r, part });
    } else if (kind === 'tf') {
      let v = x.vero === true || /^(v(ero)?|true|s[iì])$/i.test(String(x.vero ?? '').trim());
      // The explanation is written before the verdict: when it begins with «Vero»/«Falso», that is what the model meant.
      const said = /^\s*(vero|falso)\b/i.exec(r);
      if (said) v = said[1].toLowerCase() === 'vero';
      // «false»/«true» alone (in English) is no explanation.
      r = r.replace(/^\s*(vero|falso|true|false)\s*[.,:;—–-]*\s*/i, '').trim();
      if (/^(true|false)$/i.test(r)) r = '';
      out.push({ id: uidq(), kind, q, a: (v ? 'Vero' : 'Falso') + (r ? ' — ' + r : ''), options: ['Vero', 'Falso'], correct: v ? 0 : 1, part });
    } else if (r) out.push({ id: uidq(), kind, q, a: r, part });
  }
  return out;
}

/** 1.9.07: two questions on the same idea (about half of a quiz on the tablet): almost the same words, or
 *  the same answer to a differently worded question (true/false and multiple choice compared by the asked fact). */
function sameIdea(x: GenItem, g: GenItem): boolean {
  if (likeness(x.q, g.q) > 0.5) return true;
  const n = (t: string) => t.toLowerCase().replace(/^(vero|falso)\s*[—-]\s*/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const a = n(x.a), b = n(g.a);
  return a.length > 3 && a === b && x.kind !== 'tf' && g.kind !== 'tf';
}

/**
 * One series of questions. Its options (examples included) stay inside it: "Altre domande" and the
 * replacements of the questions judged 👎 use them; a new series starts from new options.
 */
export class Series {
  readonly parts: string[];
  items: GenItem[] = [];
  private turn = 0;
  /** Set when the panel is closed: no more questions are asked. */
  stopped = false;
  stop() { this.stopped = true; }
  constructor(material: string, readonly opts: GenOptions) { this.parts = splitMaterial(material); }

  private kindsFor(i: number): Exclude<GenFormat, 'mix'>[] {
    return this.opts.format === 'mix' ? [KINDS[i % KINDS.length], KINDS[(i + 1) % KINDS.length]] : [this.opts.format];
  }
  private keep(got: GenItem[], want: number): GenItem[] {
    const kept: GenItem[] = [];
    for (const g of got) {
      if (kept.length >= want) break;
      if ([...this.items, ...kept].some((x) => sameIdea(x, g))) continue; // near-duplicate
      kept.push(g);
    }
    return kept;
  }
  /** Few questions per call: the model's memory (4096 tokens) holds the part, the prompt and about 6 answers. */
  private async ask(part: number, n: number, avoid?: string): Promise<GenItem[]> {
    const got: GenItem[] = [];
    for (let left = n; left > 0; left -= PER_CALL) {
      if (this.stopped) break;
      const batch = await this.askOnce(part, Math.min(PER_CALL, left), avoid);
      got.push(...batch.filter((g) => ![...this.items, ...got].some((x) => sameIdea(x, g))));
    }
    return got;
  }
  private async askOnce(part: number, n: number, avoid?: string): Promise<GenItem[]> {
    const angle = ANGLES[(part + this.turn++) % ANGLES.length];
    const out = await askGemma({ system: SYSTEM, prompt: prompt(this.parts[part], n, this.opts, this.kindsFor(part + this.turn), this.items.map((x) => x.q), angle, avoid), temperature: 0.55, maxTokens: 230 * n + 150 });
    return parseItems(out, part);
  }

  /** count more questions (the first time: the number chosen), shared over all the parts. */
  async more(count = this.opts.count, onProgress?: (done: number, total: number) => void): Promise<GenItem[]> {
    const share = shareOut(this.parts, count, this.opts.focus);
    const total = share.reduce((a, b) => a + b, 0);
    const fresh: GenItem[] = [];
    for (let i = 0; i < this.parts.length; i++) {
      if (!share[i]) continue;
      if (this.stopped) break;
      let got = this.keep(await this.ask(i, share[i]), share[i]);
      // Too many duplicates: once more for the missing ones.
      if (got.length < share[i]) got = [...got, ...this.keep((await this.ask(i, share[i] - got.length)).filter((g) => !got.some((x) => likeness(x.q, g.q) > 0.6)), share[i] - got.length)];
      this.items.push(...got); fresh.push(...got);
      onProgress?.(fresh.length, total);
    }
    return fresh;
  }

  /** A question judged "replace" (thumb down): replaced by a new one from the same part of the material. */
  async replace(id: string): Promise<GenItem | null> {
    const i = this.items.findIndex((x) => x.id === id);
    if (i < 0) return null;
    const old = this.items[i];
    const got = this.keep(await this.ask(old.part, 1, old.q), 1)[0];
    if (!got) return null;
    this.items[i] = got;
    return got;
  }
}

/** A question as a flashcard (front, back). */
export function toCard(x: GenItem): { front: string; back: string } {
  if (x.kind === 'mc') return { front: `${x.q}\n${x.options!.map((o, i) => `${'ABCD'[i] ?? i + 1}) ${o}`).join('\n')}`, back: `${'ABCD'[x.correct!] ?? ''}) ${x.a}` };
  if (x.kind === 'tf') return { front: `Vero o falso? ${x.q}`, back: x.a };
  return { front: x.q, back: x.a };
}
/** A question for the deck's quiz (multiple choice, true/false, or open). */
export function toQuiz(x: GenItem): { q: string; options?: string[]; correct?: number; answer?: string } {
  if ((x.kind === 'mc' || x.kind === 'tf') && x.options) return { q: x.kind === 'tf' ? `Vero o falso? ${x.q}` : x.q, options: x.options, correct: x.correct };
  return { q: x.q, answer: x.a };
}
