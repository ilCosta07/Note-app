import { plainMath } from './plainmath';
import { $t } from './i18n';
// Flashcards and quizzes. A deck is a note with a "cards" block, so it syncs, goes to the trash, sits in
// folders and can be encrypted like every other note. Reviews are planned with FSRS (the algorithm Anki
// uses today); with an exam date the intervals shrink so everything is seen again before that day.
import { fsrs, generatorParameters, createEmptyCard, Rating, State, type Card as FsrsCard, type Grade } from 'ts-fsrs';
import type { LinkTarget, Note } from './db';
import type { Stroke } from './ink';

/** Where a card comes from: a note (page, place on the page) or a moment of a recording. */
export interface CardSource extends LinkTarget { label?: string; rec?: string; t?: number }

/** Review state, kept with plain numbers so it survives JSON (sync, backup). */
export interface Sched { due: number; s: number; d: number; sd: number; reps: number; lapses: number; steps: number; state: number; last?: number }

export interface Card {
  id: string;
  /** basic: question → answer; cloze: a sentence with hidden words ({{c1::word}}), one card per number;
   *  image: a picture with covered parts, one card per covered part. */
  kind: 'basic' | 'cloze' | 'image';
  /** Picture (stored file) and its covered parts, as fractions of its size; `mask` = the part this card asks. */
  image?: string;
  masks?: Mask[];
  mask?: number;
  front: string;
  back: string;
  /** For cloze cards: which hidden part this card asks for. */
  cloze?: number;
  /** Written with the pen instead of (or as well as) typed. */
  frontInk?: Stroke[];
  backInk?: Stroke[];
  src?: CardSource;
  sched?: Sched;
  /** When it was first studied (new cards per day are counted with it). */
  first?: number;
  /** Suspended: kept but not reviewed. */
  off?: boolean;
  created: number;
}

export interface Mask { x: number; y: number; w: number; h: number }

export interface CardsBlock {
  id: string;
  type: 'cards';
  cards: Card[];
  /** Exam day (midnight, ms): reviews are planned so everything is seen again before it. */
  exam?: number;
  /** New cards introduced per day. */
  newPerDay?: number;
  /** Quiz results, newest last (score 0–1). */
  quizzes?: { at: number; score: number; n: number }[];
}

export const isDeck = (n: Note) => n.blocks.some((b) => b.type === 'cards');
export const deckOf = (n: Note) => n.blocks.find((b): b is CardsBlock => b.type === 'cards');

const DAY = 86_400_000;
const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
export const today = () => startOfDay(Date.now());

function scheduler(exam?: number, now = Date.now()) {
  const days = exam ? Math.max(1, Math.round((exam - startOfDay(now)) / DAY)) : 0;
  return fsrs(generatorParameters({
    enable_fuzz: true,
    // Close to an exam the goal is to remember more, and no interval may jump past it.
    request_retention: days && days < 30 ? 0.93 : 0.9,
    maximum_interval: days ? Math.max(1, days - 1) : 36500,
  }));
}

const toFsrs = (s?: Sched, now = Date.now()): FsrsCard => (s
  ? { due: new Date(s.due), stability: s.s, difficulty: s.d, scheduled_days: s.sd, reps: s.reps, lapses: s.lapses, learning_steps: s.steps, state: s.state as State, last_review: s.last ? new Date(s.last) : undefined } as FsrsCard
  : createEmptyCard(new Date(now)));
const fromFsrs = (c: FsrsCard): Sched => ({ due: c.due.getTime(), s: c.stability, d: c.difficulty, sd: c.scheduled_days, reps: c.reps, lapses: c.lapses, steps: c.learning_steps, state: c.state, last: c.last_review?.getTime() });

export type Answer = 1 | 2 | 3 | 4;
export const ANSWERS: Answer[] = [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy] as Answer[];

/** The card after an answer (1 = di nuovo, 2 = difficile, 3 = bene, 4 = facile). */
export function answer(card: Card, a: Answer, exam?: number, now = Date.now()): Card {
  const r = scheduler(exam, now).next(toFsrs(card.sched, now), new Date(now), a as Grade);
  return { ...card, sched: fromFsrs(r.card), first: card.first ?? now };
}

/** When each answer would bring the card back, for the labels under the buttons. */
export function preview(card: Card, exam?: number, now = Date.now()): Record<Answer, number> {
  const r = scheduler(exam, now).repeat(toFsrs(card.sched, now), new Date(now));
  return { 1: r[Rating.Again].card.due.getTime(), 2: r[Rating.Hard].card.due.getTime(), 3: r[Rating.Good].card.due.getTime(), 4: r[Rating.Easy].card.due.getTime() };
}

/** "10 min", "3 g", "2 mesi": how long until a date. */
export function span(due: number, now = Date.now(), t: (s: string, a?: (string | number)[]) => string = (s) => s): string {
  const m = Math.max(1, Math.round((due - now) / 60_000));
  if (m < 60) return t('{0} min', [m]);
  const h = Math.round(m / 60);
  if (h < 24) return t('{0} h', [h]);
  const d = Math.round(h / 24);
  if (d < 31) return t('{0} g', [d]);
  const mo = Math.round(d / 30);
  if (mo < 12) return t('{0} mesi', [mo]);
  return t('{0} anni', [Math.round(d / 365)]);
}

export const isNew = (c: Card) => !c.sched || c.sched.state === State.New;

/** Cards to see now: those due, then new ones up to the day's limit (fewer already introduced today). */
export function dueList(b: CardsBlock, now = Date.now()): Card[] {
  const live = b.cards.filter((c) => !c.off);
  const due = live.filter((c) => !isNew(c) && c.sched!.due <= now).sort((x, y) => x.sched!.due - y.sched!.due);
  const startedToday = live.filter((c) => (c.first ?? 0) >= startOfDay(now)).length;
  // Before an exam the new cards must all fit in the days that are left.
  const left = b.exam ? Math.max(1, Math.round((b.exam - startOfDay(now)) / DAY)) : 0;
  const fresh = live.filter(isNew);
  const perDay = left ? Math.max(b.newPerDay ?? 20, Math.ceil(fresh.length / left)) : b.newPerDay ?? 20;
  return [...due, ...fresh.slice(0, Math.max(0, perDay - startedToday))];
}

export interface DeckStats { total: number; fresh: number; due: number; learning: number; known: number; nextDue?: number }
export function stats(b: CardsBlock, now = Date.now()): DeckStats {
  const live = b.cards.filter((c) => !c.off);
  const notNew = live.filter((c) => !isNew(c));
  const later = notNew.filter((c) => c.sched!.due > now).map((c) => c.sched!.due);
  return {
    total: live.length,
    fresh: live.filter(isNew).length,
    due: dueList(b, now).length,
    learning: notNew.filter((c) => c.sched!.state === State.Learning || c.sched!.state === State.Relearning).length,
    known: notNew.filter((c) => c.sched!.state === State.Review && c.sched!.s >= 21).length,
    nextDue: later.length ? Math.min(...later) : undefined,
  };
}

// ---- cloze: "La capitale della Francia è {{c1::Parigi}}" ----
const CLOZE = /\{\{c(\d+)::([\s\S]*?)(?:::([\s\S]*?))?\}\}/g;
export const clozeNumbers = (text: string) => [...new Set([...text.matchAll(CLOZE)].map((m) => +m[1]))].sort((a, b) => a - b);
/** The sentence with the asked part hidden ("[…]" or its hint) and the others shown. */
export function clozeFront(text: string, n: number) {
  return text.replace(CLOZE, (_, k, word, hint) => (+k === n ? `[${hint || '…'}]` : word));
}
export function clozeBack(text: string, n: number) {
  return text.replace(CLOZE, (_, k, word) => (+k === n ? `**${word}**` : word));
}
/** Hide a word: wraps the selected part of the text as the next cloze. */
export function addCloze(text: string, start: number, end: number) {
  if (end <= start) return text;
  const next = (clozeNumbers(text).at(-1) ?? 0) + 1;
  return text.slice(0, start) + `{{c${next}::${text.slice(start, end)}}}` + text.slice(end);
}
/** One card per hidden part (keeps the review state of the parts that already existed). */
export function clozeCards(text: string, base: Omit<Card, 'id' | 'kind' | 'front' | 'back' | 'cloze' | 'created'>, old: Card[] = []): Card[] {
  return clozeNumbers(text).map((n) => {
    const o = old.find((c) => c.cloze === n);
    return { ...base, ...(o ? { id: o.id, sched: o.sched, created: o.created } : { id: crypto.randomUUID(), created: Date.now() }), kind: 'cloze', front: text, back: '', cloze: n };
  });
}

/** What the card asks and what it answers, as text. */
export const askText = (c: Card) => (c.kind === 'cloze' ? clozeFront(c.front, c.cloze ?? 1) : c.front);
export const answerText = (c: Card) => (c.kind === 'cloze' ? clozeBack(c.front, c.cloze ?? 1) : c.back);
/** Cards that can be asked in words (quizzes, the tutor): not the picture ones. */
export const wordy = (c: Card) => c.kind !== 'image' && !!(c.kind === 'cloze' || c.front.trim());

/** One card per covered part of a picture (keeps the review state of the parts that already existed). */
export function imageCards(image: string, masks: Mask[], base: { front?: string; src?: CardSource }, old: Card[] = []): Card[] {
  return masks.map((m, i) => {
    const o = old.find((c) => c.mask === i);
    return { ...(o ? { id: o.id, sched: o.sched, first: o.first, created: o.created } : { id: crypto.randomUUID(), created: Date.now() }), kind: 'image', front: base.front ?? '', back: '', image, masks, mask: i, src: base.src };
  });
}

// ---- Anki and other apps: tab- or comma-separated text, one card per line ----
export function parseCards(text: string): { front: string; back: string }[] {
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim() && !l.startsWith('#'));
  const tab = lines.some((l) => l.includes('\t'));
  const out: { front: string; back: string }[] = [];
  // Semicolons when every line has one (commas may then be part of the text), commas otherwise.
  const sep = lines.every((x) => x.includes(';')) ? ';' : ',';
  for (const l of lines) {
    let parts = tab ? l.split('\t') : splitCsv(l, sep);
    // Without tabs the answer is everything after the first separator: a comma inside it is kept.
    if (!tab && parts.length > 2) parts = [parts[0], parts.slice(1).join(sep + ' ').replace(/\s+/g, ' ')];
    const [front, back = ''] = parts.map((p) => p.trim().replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ''));
    if (front) out.push({ front, back });
  }
  return out;
}
function splitCsv(line: string, sep: string) {
  const out: string[] = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === sep) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}
/** For Anki: "File → Importa", text separated by tabs (cloze cards keep the {{c1::…}} form Anki understands). */
export function exportCards(b: CardsBlock): string {
  const seen = new Set<string>();
  const esc = (s: string) => s.replace(/\t/g, ' ').replace(/\n/g, '<br>');
  const rows = ['#separator:tab', '#html:true'];
  for (const c of b.cards) {
    if (c.kind === 'image') continue; // pictures stay in the app
    if (c.kind === 'cloze') { if (seen.has(c.front)) continue; seen.add(c.front); rows.push(esc(c.front)); }
    else rows.push(esc(c.front) + '\t' + esc(c.back));
  }
  return rows.join('\n') + '\n';
}

// ---- cards and quizzes written by the AI (Gemma, on the device) ----
export interface QuizQuestion { q: string; options?: string[]; correct?: number; answer?: string; src?: string }

function jsonArray<T>(t: string): T[] | null {
  const m = t.match(/\[[\s\S]*\]/);
  if (!m) return null;
  try { const v = JSON.parse(m[0]); return Array.isArray(v) ? v : null; } catch { return null; }
}

/** Cards from study material: question and answer pairs, short and one fact each. */
export async function aiCards(material: string, lang: string, n = 10): Promise<{ front: string; back: string }[]> {
  const { askGemma } = await import('./gemma');
  const out = await askGemma({
    system: `Scrivi ottime flashcard per studenti, ${ONLY_IT} Una sola informazione per carta, domande brevi e precise, risposte brevi, fedeli al materiale: se il materiale non lo dice, non scriverlo. Formule in testo semplice (x², √x, ∫, →), mai LaTeX.`,
    prompt: `Scrivi al massimo ${n} flashcard in italiano da questo materiale. Rispondi solo con un array JSON: [{"q": "domanda", "a": "risposta"}].\n\nMateriale:\n${material.slice(0, 6000)}`,
    temperature: 0.3, maxTokens: 1500,
  });
  return (jsonArray<{ q?: unknown; a?: unknown }>(out) ?? [])
    .map((x) => ({ front: plainMath(String(x.q ?? '').trim()), back: plainMath(String(x.a ?? '').trim()) }))
    .filter((x) => x.front && x.back);
}

/** A quiz: multiple choice (4 options, one right) and open questions with the expected answer. */
export async function aiQuiz(material: string, lang: string, mc: number, open: number): Promise<QuizQuestion[]> {
  const { askGemma } = await import('./gemma');
  const out = await askGemma({
    system: `Prepari domande d'esame corrette per studenti, solo dai loro appunti, ${ONLY_IT} Le opzioni sbagliate devono essere plausibili ma chiaramente sbagliate per chi ha studiato. Formule in testo semplice, mai LaTeX.`,
    prompt: `Scrivi in italiano ${mc} domande a scelta multipla e ${open} domande aperte da questo materiale. Rispondi solo con un array JSON:\n[{"q": "domanda", "options": ["A", "B", "C", "D"], "correct": 0}, {"q": "domanda aperta", "answer": "risposta attesa in una o due frasi"}]\n\nMateriale:\n${material.slice(0, 6000)}`,
    temperature: 0.4, maxTokens: 2000,
  });
  return (jsonArray<QuizQuestion>(out) ?? []).filter((x) => x && typeof x.q === 'string' && x.q.trim()
    && ((Array.isArray(x.options) && x.options.length >= 2 && typeof x.correct === 'number' && x.correct >= 0 && x.correct < x.options.length) || typeof x.answer === 'string'));
}

/** An open answer judged against the expected one: score 0–1 and a short comment. */
export async function aiGrade(question: string, expected: string, given: string, lang: string): Promise<{ score: number; comment: string }> {
  const { askGemma } = await import('./gemma');
  const out = await askGemma({
    system: `Sei un insegnante giusto e incoraggiante, ${ONLY_IT} Giudica solo il significato, non l'ortografia o lo stile.`,
    prompt: `Domanda: ${question}\nRisposta attesa: ${expected}\nRisposta dello studente: ${given}\nRispondi solo con un oggetto JSON: {"score": da 0.0 a 1.0, "comment": "una o due frasi in italiano: cosa è giusto, cosa manca o è sbagliato"}`,
    temperature: 0, maxTokens: 300,
  });
  const m = out.match(/\{[\s\S]*\}/);
  // An answer that cannot be read is not a wrong answer: -1 = the student judges (with the expected answer in view).
  try { const o = JSON.parse(m?.[0] ?? ''); const sc = Number(o.score); if (!Number.isFinite(sc)) throw 0; return { score: Math.max(0, Math.min(1, sc)), comment: String(o.comment ?? '') }; } catch { return { score: -1, comment: '' }; }
}

/** Without the AI: multiple-choice questions from the deck itself (other answers as wrong options). */
export function deckQuiz(b: CardsBlock, n: number): QuizQuestion[] {
  const basic = b.cards.filter((c) => !c.off && c.kind !== 'image' && (c.kind === 'cloze' || c.back.trim()));
  const pool = [...basic].sort(() => Math.random() - 0.5).slice(0, n);
  const answers = [...new Set(basic.map((c) => (c.kind === 'cloze' ? clozeHidden(c) : c.back.trim())))];
  return pool.map((c) => {
    const right = c.kind === 'cloze' ? clozeHidden(c) : c.back.trim();
    const wrong = answers.filter((a) => a !== right).sort(() => Math.random() - 0.5).slice(0, 3);
    if (wrong.length < 1) return { q: askText(c), answer: right, src: c.id };
    const options = [...wrong, right].sort(() => Math.random() - 0.5);
    return { q: askText(c), options, correct: options.indexOf(right), src: c.id };
  });
}
function clozeHidden(c: Card) {
  for (const m of c.front.matchAll(CLOZE)) if (+m[1] === (c.cloze ?? 1)) return m[2];
  return '';
}

// 1.9.07: the app is only in Italian and Gemma answered in English when the request was written in English
// (Interrogami, cards marked «false»): every request is now written in Italian and asks for Italian only.
const ONLY_IT = 'e scrivi sempre e solo in italiano (mai in inglese, nemmeno una parola come «true» o «false»).';

// ---- "Interrogami": a tutor that asks about the cards, judges the answers and answers questions ----
export interface TutorTurn { who: 'tutor' | 'me'; text: string; card?: string; judged?: string; score?: number }

/** The tutor's next message. cards: the deck (most urgent first); history: the conversation so far. */
export async function aiTutor(cards: Card[], history: TutorTurn[], lang: string): Promise<TutorTurn> {
  const { askGemma } = await import('./gemma');
  const list = cards.filter(wordy).slice(0, 30);
  const material = list.map((c, i) => `[${i + 1}] ${askText(c).replace(/\[…\]/g, '___')} — ${answerText(c).replace(/\*\*/g, '')}`).join('\n');
  const talk = history.slice(-8).map((t) => `${t.who === 'tutor' ? 'Tutor' : 'Studente'}: ${t.text}`).join('\n') || '(ancora niente: comincia con la prima domanda)';
  // 1.9.07: «non lo so» got no solution (on 7×8 the AI spoke of a division). The right answer of the card just asked
  // is given by the app itself, then the AI goes on with the next question.
  const last = history[history.length - 1], asked = [...history].reverse().find((t) => t.who === 'tutor' && t.card);
  const idk = last?.who === 'me' && /^\s*(non\s+(lo\s+)?so|non\s+ricordo|non\s+mi\s+ricordo|boh|\?+|passo|aiuto|dimmelo)\b/i.test(last.text);
  const idkCard = idk && asked ? cards.find((c) => c.id === asked.card) : undefined;
  const idkAnswer = idkCard ? answerText(idkCard).replace(/\*\*/g, '').trim() : '';
  const out = await askGemma({
    system: `Sei un tutor caloroso ed esigente, ${ONLY_IT} Interroghi uno studente SOLO sulle sue flashcard. Fai una domanda alla volta, con parole tue (non leggere la carta), e preferisci domande «perché» e «spiega». Giudica le risposte dal significato, non dalle parole: di' in breve cosa era giusto e cosa mancava, poi fai la domanda successiva. Se lo studente chiede qualcosa, rispondi solo da quello che c'è nelle carte; se le carte non lo dicono, dillo.`,
    prompt: `Carte:\n${material}\n\nConversazione:\n${talk}\n\n${idkAnswer ? `Lo studente non sa la risposta: la soluzione («${idkAnswer}») gliela mostra già l'app. Non ripeterla e non correggerla: fai subito la domanda successiva, su un'altra carta.\n\n` : ''}Scrivi in italiano il prossimo messaggio del tutor. Rispondi solo con un oggetto JSON: {"say": "il tuo messaggio in italiano", "card": numero della carta su cui è la nuova domanda (0 se nessuna), "judged": numero della carta di cui hai appena giudicato la risposta (0 se nessuna), "score": da 0.0 a 1.0 per quella risposta, oppure null}`,
    temperature: 0.5, maxTokens: 500,
  });
  const m = out.match(/\{[\s\S]*\}/);
  let o: { say?: unknown; card?: unknown; judged?: unknown; score?: unknown } = {};
  try { o = JSON.parse(m?.[0] ?? '{}'); } catch { o = { say: out.trim() }; }
  const pick = (v: unknown) => { const n = Number(v); return n >= 1 && n <= list.length ? list[n - 1].id : undefined; };
  const score = o.score == null || o.score === '' || Number.isNaN(Number(o.score)) ? undefined : Math.max(0, Math.min(1, Number(o.score)));
  const judged = pick(o.judged);
  if (idkCard) {
    const next = String(o.say ?? '').trim();
    return { who: 'tutor', text: $t("Nessun problema. La risposta è: {0}", [idkAnswer]) + (next ? '\n\n' + next : ''), card: pick(o.card), score: 0, judged: idkCard.id };
  }
  return { who: 'tutor', text: String(o.say ?? '').trim() || '…', card: pick(o.card), ...(judged && score != null ? { score, judged } : {}) };
}

// ---- plan towards the exam ----
export interface PlanDay {
  day: number; // midnight (ms)
  /** Cards already studied that come back that day. */
  reviews: number;
  /** New cards to start that day. */
  fresh: number;
  /** Notes the cards come from, to read again that day (each once, spread over the days). */
  notes: { id: string; label: string }[];
  /** The day before the exam: everything once more, no new cards. */
  last?: boolean;
}
/** Day by day until the exam (at most `max` days shown): reviews already planned, new cards spread evenly so
 *  they all start before the last day, and the notes behind the cards to read again. */
export function examPlan(b: CardsBlock, now = Date.now(), max = 14): PlanDay[] {
  if (!b.exam) return [];
  const t0 = startOfDay(now), left = Math.round((b.exam - t0) / DAY);
  if (left < 1) return [];
  const live = b.cards.filter((c) => !c.off);
  const fresh = live.filter(isNew).length;
  // New cards go in the days before the last one (the last is for a general review).
  const work = Math.max(1, left - 1);
  const startedToday = live.filter((c) => (c.first ?? 0) >= t0).length;
  const notes = [...new Map(live.filter((c) => c.src?.note).map((c) => [c.src!.note, c.src!.label || ''])).entries()];
  const days: PlanDay[] = [];
  let toStart = fresh;
  for (let i = 0; i < Math.min(left, max); i++) {
    const day = t0 + i * DAY, end = day + DAY;
    const last = i === left - 1;
    const reviews = live.filter((c) => !isNew(c) && (i === 0 ? c.sched!.due < end : c.sched!.due >= day && c.sched!.due < end)).length;
    const share = last ? 0 : Math.ceil(toStart / Math.max(1, work - i));
    const n = i === 0 ? Math.max(0, share - startedToday) : share;
    toStart = Math.max(0, toStart - n);
    const per = Math.ceil(notes.length / work);
    const mine = last ? [] : notes.slice(i * per, (i + 1) * per);
    days.push({ day, reviews, fresh: n, notes: mine.map(([id, label]) => ({ id, label })), ...(last ? { last: true } : {}) });
  }
  return days;
}
