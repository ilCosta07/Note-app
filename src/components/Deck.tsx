// Flashcards and quizzes: the deck screen (inside its note), the card editor, the review and the quiz.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { toCard, toQuiz, type GenItem } from '../aigen';
const GenPanel = lazy(() => import('./GenPanel'));
import { ImagePlus, Image as ImageIcon, Mic, Send, Square, MessagesSquare, BookOpenCheck, CalendarClock, Check, ChevronRight, Download, EyeOff, Eraser, GraduationCap, Link2, ListChecks, PenLine, Pencil, Plus, Sparkles, Trash2, Undo2, Upload, Volume2, VolumeX, X, ArrowUpRight } from 'lucide-react';
import { db, noteText, openNote, saveNote, uid, type Note } from '../db';
import { drawAll, type Stroke } from '../ink';
import { logCard } from '../studylog';
import '../extras.css';
import { canSpeak, sayNow, stopSpeak } from '../speak';
import { $t, currentLang, locale } from '../i18n';
import { ask, choose, confirmAsk, notify, toast } from '../dialogs';
import { openTarget } from '../links';
import { gemmaReady } from '../gemma';
import { imageCards, wordy, type Mask, aiTutor, type TutorTurn, addCloze, aiGrade, ANSWERS, answer, answerText, askText, clozeCards, clozeNumbers, deckOf, deckQuiz, dueList, examPlan, exportCards, isDeck, parseCards, preview, span, stats, today, type Answer, type Card, type CardSource, type CardsBlock, type QuizQuestion } from '../study';
import { TextIn, TextArea } from './TextField';
import { plainMath } from '../plainmath';

const tr = (s: string, a?: (string | number)[]) => $t(s, a);
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
/** Card text with **bold** (the hidden part of a sentence, once shown) and line breaks. */
const rich = (s: string) => esc(plainMath(s)).replace(/\*\*([\s\S]+?)\*\*/g, '<b class="cz">$1</b>').replace(/\n/g, '<br>');
const DAY = 86_400_000;
/** Open where a card comes from: the page of the notes, or the moment of the recording. */
function goSrc(src: CardSource) {
  openTarget(src);
  if (src.rec != null && src.t != null) setTimeout(() => void import('../recorder').then((m) => m.seekTo(src.rec!, src.t!)), 900);
}

// ---------- handwriting on a card ----------
const PAD_W = 600;
/** A small writing area: the strokes are kept in its own units (600 wide), so they fit any screen. */
export function InkPad({ strokes, onChange, height = 180 }: { strokes: Stroke[]; onChange: (s: Stroke[]) => void; height?: number }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const cur = useRef<number[] | null>(null);
  const k = () => (cv.current ? cv.current.clientWidth / PAD_W : 1);
  const draw = () => {
    const c = cv.current; if (!c) return;
    // Taller when the writing needs it (handwriting brought from a page).
    let maxY = 0; for (const st of strokes) for (let i = 1; i < st.pts.length; i += 3) maxY = Math.max(maxY, st.pts[i]);
    const need = Math.ceil((maxY + 24) * k());
    if (need > c.clientHeight) c.style.height = `${need}px`;
    const dpr = devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr * k(), 0, 0, dpr * k(), 0, 0); ctx.clearRect(0, 0, PAD_W, h / k());
    const live: Stroke[] = cur.current ? [{ tool: 'pen', color: 'ink', size: 2.4, pressure: false, pts: cur.current }] : [];
    drawAll(ctx, [...strokes, ...live], getComputedStyle(c).color || '#1c1d21');
  };
  useEffect(draw);
  const pt = (e: React.PointerEvent) => { const r = cv.current!.getBoundingClientRect(); return [(e.clientX - r.left) / k(), (e.clientY - r.top) / k(), e.pressure || 0.5]; };
  return (
    <div className="inkpad">
      <canvas ref={cv} style={{ height, touchAction: 'none' }}
        onPointerDown={(e) => { e.preventDefault(); try { (e.target as HTMLElement).setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } cur.current = pt(e); draw(); }}
        onPointerMove={(e) => { if (!cur.current) return; cur.current.push(...pt(e)); draw(); }}
        onPointerUp={() => { const p = cur.current; cur.current = null; if (p) onChange([...strokes, { tool: 'pen', color: 'ink', size: 2.4, pressure: false, pts: p.length > 3 ? p : [...p, p[0] + 0.5, p[1], p[2]] }]); }} />
      <div className="inkpad-btns">
        <button className="icon" disabled={!strokes.length} onClick={() => onChange(strokes.slice(0, -1))} aria-label={$t("Annulla tratto")}><Undo2 size={16} /></button>
        <button className="icon" disabled={!strokes.length} onClick={() => onChange([])} aria-label={$t("Cancella")}><Eraser size={16} /></button>
      </div>
    </div>
  );
}

/** Handwriting of a card, scaled to the width available. */
export function InkView({ strokes, maxH = 260 }: { strokes: Stroke[]; maxH?: number }) {
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = cv.current; if (!c || !strokes.length) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of strokes) for (let i = 0; i < s.pts.length; i += 3) { x0 = Math.min(x0, s.pts[i]); x1 = Math.max(x1, s.pts[i]); y0 = Math.min(y0, s.pts[i + 1]); y1 = Math.max(y1, s.pts[i + 1]); }
    const pad = 8, w = c.clientWidth || 300, bw = x1 - x0 + 2 * pad, bh = y1 - y0 + 2 * pad;
    const k = Math.min(w / bw, maxH / bh, 1.6), dpr = devicePixelRatio || 1;
    c.style.height = `${Math.ceil(bh * k)}px`;
    c.width = Math.round(w * dpr); c.height = Math.round(bh * k * dpr);
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * ((w - bw * k) / 2) - dpr * k * (x0 - pad), -dpr * k * (y0 - pad));
    drawAll(ctx, strokes, getComputedStyle(c).color || '#1c1d21');
  }, [strokes, maxH]);
  return strokes.length ? <canvas ref={cv} className="inkview" /> : null;
}

// ---------- the card editor ----------
export interface CardDraft { kind: 'basic' | 'cloze' | 'image'; front: string; back: string; frontInk: Stroke[]; backInk: Stroke[]; src?: CardSource;
  /** Picture cards: the stored picture, or a PNG (base64) to store (from the lasso), and the covered parts. */
  image?: string; imagePng?: string; masks?: Mask[] }
const emptyDraft = (): CardDraft => ({ kind: 'basic', front: '', back: '', frontInk: [], backInk: [] });

// ---------- pictures with covered parts ----------
function useFileUrl(hash?: string) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!hash) { setUrl(null); return; }
    let u = '', alive = true;
    void import('../files').then(async ({ getFile }) => { const b = await getFile(hash); if (b && alive) { u = URL.createObjectURL(b); setUrl(u); } });
    return () => { alive = false; if (u) URL.revokeObjectURL(u); };
  }, [hash]);
  return url;
}

/** The picture with its covered parts: drag to cover a part, tap a cover to remove it. */
function MaskEditor({ image, masks, onChange }: { image: string; masks: Mask[]; onChange: (m: Mask[]) => void }) {
  const url = useFileUrl(image);
  const box = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<Mask | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const at = (e: React.PointerEvent) => { const r = box.current!.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }; };
  return (
    <div ref={box} className="mask-ed" style={{ touchAction: 'none' }}
      onPointerDown={(e) => { if ((e.target as HTMLElement).closest('.mask')) return; e.preventDefault(); try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } start.current = at(e); }}
      onPointerMove={(e) => { const s0 = start.current; if (!s0) return; const p = at(e); setDraft({ x: Math.min(s0.x, p.x), y: Math.min(s0.y, p.y), w: Math.abs(p.x - s0.x), h: Math.abs(p.y - s0.y) }); }}
      onPointerUp={() => { start.current = null; if (draft && draft.w > 0.015 && draft.h > 0.015) onChange([...masks, draft]); setDraft(null); }}>
      {url && <img src={url} alt="" draggable={false} />}
      {masks.map((m, i) => <button key={i} className="mask" style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%`, width: `${m.w * 100}%`, height: `${m.h * 100}%` }} onClick={() => onChange(masks.filter((_, j) => j !== i))} aria-label={$t("Togli la copertura {0}", [i + 1])}>{i + 1}</button>)}
      {draft && <div className="mask drawing" style={{ left: `${draft.x * 100}%`, top: `${draft.y * 100}%`, width: `${draft.w * 100}%`, height: `${draft.h * 100}%` }} />}
    </div>
  );
}

/** A picture card: all parts covered, the asked one marked "?"; once answered, that part shows. */
export function ImageCard({ card, shown, small }: { card: Card; shown: boolean; small?: boolean }) {
  const url = useFileUrl(card.image);
  return (
    <div className={small ? 'img-card small' : 'img-card'}>
      {url && <img src={url} alt="" draggable={false} />}
      {(card.masks ?? []).map((m, i) => (i === card.mask && shown ? null
        : <span key={i} className={i === card.mask ? 'mask ask' : 'mask'} style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%`, width: `${m.w * 100}%`, height: `${m.h * 100}%` }}>{i === card.mask ? '?' : ''}</span>))}
      {shown && card.masks?.[card.mask ?? 0] && <span className="mask-shown" style={{ left: `${card.masks[card.mask ?? 0].x * 100}%`, top: `${card.masks[card.mask ?? 0].y * 100}%`, width: `${card.masks[card.mask ?? 0].w * 100}%`, height: `${card.masks[card.mask ?? 0].h * 100}%` }} />}
    </div>
  );
}

export function CardEditor({ title, initial, decks, onSave, onClose }: {
  title: string; initial?: Partial<CardDraft>; decks?: { id: string; title: string }[];
  onSave: (d: CardDraft, deckId?: string) => void; onClose: () => void;
}) {
  const [d, setD] = useState<CardDraft>(() => ({ ...emptyDraft(), ...Object.fromEntries(Object.entries(initial ?? {}).filter(([, v]) => v !== undefined)) }));
  const [deck, setDeck] = useState(decks?.[0]?.id ?? '');
  const [pen, setPen] = useState<{ front: boolean; back: boolean }>({ front: !!initial?.frontInk?.length, back: !!initial?.backInk?.length });
  const ta = useRef<HTMLTextAreaElement>(null);
  const set = (p: Partial<CardDraft>) => setD((o) => ({ ...o, ...p }));
  const ok = d.kind === 'cloze' ? clozeNumbers(d.front).length > 0 : d.kind === 'image' ? !!d.image && !!d.masks?.length : (d.front.trim() || d.frontInk.length) && (d.back.trim() || d.backInk.length);
  const imgIn = useRef<HTMLInputElement>(null);
  const storePic = async (b: Blob) => { const { addFile } = await import('../files'); set({ image: await addFile(b, b.type || 'image/png'), masks: [] }); };
  // A picture of the circled part (from the lasso) is stored when the picture card is chosen.
  const toImage = async () => {
    set({ kind: 'image' });
    if (!d.image && d.imagePng) { const bin = Uint8Array.from(atob(d.imagePng), (c) => c.charCodeAt(0)); await storePic(new Blob([bin], { type: 'image/png' })); }
  };
  const hide = () => {
    const el = ta.current; if (!el) return;
    if (el.selectionEnd <= el.selectionStart) { toast($t("Seleziona prima la parola da nascondere")); return; }
    set({ front: addCloze(d.front, el.selectionStart, el.selectionEnd) });
  };
  return (
    <div className="sheet-backdrop" onPointerDown={onClose}>
      <div className="sheet card-editor" role="dialog" aria-label={title} onPointerDown={(e) => e.stopPropagation()}>
        <div className="sheet-head"><b>{title}</b><button className="icon" onClick={onClose} aria-label={$t("Chiudi")}><X size={20} /></button></div>
        <div className="opts">
          {decks && decks.length > 0 && (
            <label className="ce-row"><span>{$t("Mazzo")}</span>
              <select value={deck} onChange={(e) => setDeck(e.target.value)}>
                {decks.map((x) => <option key={x.id} value={x.id}>{x.title || $t("Mazzo senza titolo")}</option>)}
                <option value="">{$t("Nuovo mazzo…")}</option>
              </select>
            </label>
          )}
          <div className="seg full">
            <button className={d.kind === 'basic' ? 'on' : ''} onClick={() => set({ kind: 'basic' })}>{$t("Domanda e risposta")}</button>
            <button className={d.kind === 'cloze' ? 'on' : ''} onClick={() => set({ kind: 'cloze', ...(!d.front.trim() && d.back.trim() ? { front: d.back, back: '' } : {}) })}>{$t("Completa la frase")}</button>
            <button className={d.kind === 'image' ? 'on' : ''} onClick={() => void toImage()}>{$t("Immagine")}</button>
          </div>
          {d.kind === 'image' && (
            <div className="ce-side">
              {d.image ? <>
                <p className="muted small">{$t("Trascina sull’immagine per coprire una parte (es. un nome in uno schema); tocca una copertura per toglierla. Una carta per ogni parte coperta.")}</p>
                <MaskEditor image={d.image} masks={d.masks ?? []} onChange={(m) => set({ masks: m })} />
                <div className="row"><button className="btn" onClick={() => imgIn.current?.click()}><ImageIcon size={16} /> {$t("Cambia immagine")}</button><span className="muted small">{$t("{0} {0|parte coperta|parti coperte}", [d.masks?.length ?? 0])}</span></div>
              </> : <button className="btn" onClick={() => imgIn.current?.click()}><ImagePlus size={16} /> {$t("Scegli un’immagine")}</button>}
              <TextIn value={d.front} onChange={(e) => set({ front: e.target.value })} className="ce-caption" placeholder={$t("Domanda (facoltativa), es. “Nomina le parti del cuore”")} aria-label={$t("Domanda")} />
              <input ref={imgIn} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) await storePic(f); }} />
            </div>
          )}
          {d.kind !== 'image' && <div className="ce-side">
            <div className="ce-label"><span>{d.kind === 'cloze' ? $t("Frase") : $t("Domanda")}</span>
              {d.kind === 'basic' && <button className={pen.front ? 'chip on' : 'chip'} onClick={() => setPen({ ...pen, front: !pen.front })}><PenLine size={14} /> {$t("A mano")}</button>}</div>
            <TextArea ref={ta} autoFocus={!d.front} rows={d.kind === 'cloze' ? 4 : 2} value={d.front} onChange={(e) => set({ front: e.target.value })}
              placeholder={d.kind === 'cloze' ? $t("Scrivi la frase, seleziona una parola e tocca “Nascondi”") : $t("Cosa vuoi chiederti?")} aria-label={d.kind === 'cloze' ? $t("Frase") : $t("Domanda")} />
            {d.kind === 'cloze' && <div className="row"><button className="btn" onClick={hide}><EyeOff size={16} /> {$t("Nascondi la parola selezionata")}</button><span className="muted small">{$t("Una carta per ogni parola nascosta")}</span></div>}
            {d.kind === 'basic' && pen.front && <InkPad strokes={d.frontInk} onChange={(s) => set({ frontInk: s })} />}
          </div>}
          {d.kind === 'basic' && (
            <div className="ce-side">
              <div className="ce-label"><span>{$t("Risposta")}</span>
                <button className={pen.back ? 'chip on' : 'chip'} onClick={() => setPen({ ...pen, back: !pen.back })}><PenLine size={14} /> {$t("A mano")}</button></div>
              <TextArea rows={3} value={d.back} onChange={(e) => set({ back: e.target.value })} placeholder={$t("La risposta")} aria-label={$t("Risposta")} />
              {pen.back && <InkPad strokes={d.backInk} onChange={(s) => set({ backInk: s })} />}
            </div>
          )}
          {d.src && <p className="muted small"><Link2 size={13} /> {$t("Collegata a: {0}", [d.src.label || $t("appunti")])}</p>}
          <button className="btn primary" disabled={!ok} onClick={() => onSave({ ...d, frontInk: pen.front ? d.frontInk : [], backInk: pen.back ? d.backInk : [] }, deck || undefined)}><Check size={16} /> {$t("Salva la carta")}</button>
        </div>
      </div>
    </div>
  );
}

/** Cards from a draft (a sentence with three hidden words gives three cards). */
export function draftToCards(d: CardDraft, old: Card[] = []): Card[] {
  if (d.kind === 'cloze') return clozeCards(d.front, { src: d.src }, old);
  if (d.kind === 'image') return imageCards(d.image!, d.masks ?? [], { front: d.front.trim(), src: d.src }, old);
  const o = old[0];
  return [{ id: o?.id ?? uid(), kind: 'basic', front: d.front.trim(), back: d.back.trim(), frontInk: d.frontInk.length ? d.frontInk : undefined, backInk: d.backInk.length ? d.backInk : undefined, src: d.src, sched: o?.sched, first: o?.first, created: o?.created ?? Date.now() }];
}

/** The cards made from one sentence or one picture (edited and deleted together). */
const sameGroup = (a: Card, b: Card) => a === b || (a.kind === 'cloze' && b.kind === 'cloze' && a.front === b.front) || (a.kind === 'image' && b.kind === 'image' && a.image === b.image && a.created === b.created);

// ---------- the deck, inside its note ----------
export function DeckView({ note, block, onChange }: { note: Note; block: CardsBlock; onChange: (b: CardsBlock) => void }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  const st = stats(block, now);
  const [mode, setMode] = useState<'none' | 'review' | 'quiz' | 'add' | 'ai' | 'import' | 'tutor'>('none');
  const [edit, setEdit] = useState<Card | null>(null);
  const [quiz, setQuiz] = useState<QuizQuestion[] | null>(null);
  const [ai, setAi] = useState(false);
  useEffect(() => { void gemmaReady().then(setAi); }, []);
  const [busy, setBusy] = useState('');
  const [q, setQ] = useState('');
  const days = block.exam ? Math.round((block.exam - today()) / DAY) : null;

  const put = (cards: Card[]) => onChange({ ...block, cards });
  const addCards = (cs: Card[]) => put([...block.cards, ...cs]);
  const saveEdit = (d: CardDraft) => {
    if (!edit) { addCards(draftToCards(d)); toast($t("Carta aggiunta")); return; }
    const group = block.cards.filter((c) => sameGroup(c, edit));
    const fresh = draftToCards(d, group);
    const i = block.cards.indexOf(group[0]);
    const rest = block.cards.filter((c) => !group.includes(c));
    put([...rest.slice(0, i), ...fresh, ...rest.slice(i)]);
    setEdit(null);
  };
  const remove = async (c: Card) => {
    if (!(await confirmAsk($t("Eliminare questa carta?"), { danger: true, ok: $t("Elimina") }))) return;
    put(block.cards.filter((x) => !sameGroup(x, c)));
  };
  const genFromNote = async () => {
    const all = (await db.notes.toArray()).filter((n) => !n.deletedAt && !n.purged && !n.enc && n.id !== note.id && !isDeck(n)).sort((a, b) => b.updatedAt - a.updatedAt);
    if (!all.length) { void notify($t("Non ci sono note da cui creare le carte.")); return; }
    const folderName = new Map((await import('../orgs')).getOrgs().folders.map((f) => [f.id, f.name] as const));
    // 1.9.07: every note (not only the 12 newest), with its folder, a search field and a list that scrolls.
    const i = await choose($t("Da quale nota creo le carte?"), all.map((n) => ({ label: n.title || $t("Senza titolo"), hint: [n.folder ? (folderName.get(n.folder) ?? '') : '', new Date(n.updatedAt).toLocaleDateString()].filter(Boolean).join(' · ') })));
    if (i == null || i < 0) return;
    const src = await openNote(all[i]);
    const text = noteText(src).trim();
    if (text.length < 40) { void notify($t("Questa nota ha poco testo riconosciuto: scrivi qualcosa in più o fai riconoscere la scrittura a mano.")); return; }
    // Choices (how many, format, difficulty, focus, examples) and a quick judgement of each card first.
    setGen({ purpose: 'cards', title: $t("Carte da: {0}", [src.title || $t("Senza titolo")]), material: text, from: src });
  };
  const [gen, setGen] = useState<{ purpose: 'cards' | 'quiz'; title: string; material: string; from?: Note } | null>(null);
  const [picked, setPicked] = useState<{ from: Note; list: { front: string; back: string; on: boolean }[] } | null>(null);
  const startQuiz = async (withAi: boolean) => {
    setMode('none');
    if (!withAi) {
      const qs = deckQuiz(block, 10);
      if (qs.length < 2) { void notify($t("Servono almeno due carte con la risposta per fare un quiz.")); return; }
      setQuiz(qs); return;
    }
    const material = block.cards.filter(wordy).map((c) => `${askText(c)} — ${answerText(c).replace(/\*\*/g, '')}`).join('\n\n');
    setGen({ purpose: 'quiz', title: $t("Quiz con l’IA"), material });
  };
  const fileIn = useRef<HTMLInputElement>(null);
  const [paste, setPaste] = useState('');
  const importText = (text: string) => {
    const got = parseCards(text);
    if (!got.length) { void notify($t("Non ho trovato carte: serve una carta per riga, domanda e risposta separate da tabulazione, virgola o punto e virgola.")); return; }
    addCards(got.flatMap((g) => (clozeNumbers(g.front).length ? clozeCards(g.front, {}) : [{ id: uid(), kind: 'basic' as const, front: g.front, back: g.back, created: Date.now() }])));
    toast($t("{0} {0|carta importata|carte importate}", [got.length]));
  };

  const list = useMemo(() => {
    const seen = new Set<string>();
    const t = q.trim().toLowerCase();
    return block.cards.filter((c) => {
      const key = c.kind === 'cloze' ? 'c:' + c.front : c.kind === 'image' ? `i:${c.image}:${c.created}` : '';
      if (key) { if (seen.has(key)) return false; seen.add(key); }
      return !t || (c.front + ' ' + c.back).toLowerCase().includes(t);
    });
  }, [block.cards, q]);

  return (
    <section className="deck">
      {gen && <Suspense fallback={null}><GenPanel title={gen.title} material={gen.material} purpose={gen.purpose} onClose={() => setGen(null)}
        onCards={(items: GenItem[]) => { const src = gen.from; addCards(items.map(toCard).map((c) => ({ id: uid(), kind: 'basic' as const, front: c.front, back: c.back, created: Date.now(), ...(src ? { src: { note: src.id, label: src.title || $t("Nota") } } : {}) }))); toast($t("{0} {0|carta aggiunta|carte aggiunte}", [items.length])); setGen(null); }}
        onQuiz={(items: GenItem[]) => { setQuiz(items.map(toQuiz)); setGen(null); }} /></Suspense>}
      <div className="deck-top">
        <div className="deck-stats">
          <div><b>{st.due}</b><span>{$t("da ripassare")}</span></div>
          <div><b>{st.fresh}</b><span>{$t("nuove")}</span></div>
          <div><b>{st.learning}</b><span>{$t("in corso")}</span></div>
          <div><b>{st.known}</b><span>{$t("imparate")}</span></div>
        </div>
        <button className="btn primary big" disabled={!st.due} onClick={() => setMode('review')}><BookOpenCheck size={18} /> {st.due ? $t("Ripassa ({0})", [st.due]) : st.nextDue ? $t("Prossimo ripasso tra {0}", [span(st.nextDue, now, tr)]) : $t("Niente da ripassare")}</button>
        <div className="deck-actions">
          <button className="btn" onClick={() => setMode('quiz')} disabled={block.cards.length < 2}><ListChecks size={16} /> {$t("Quiz")}</button>
          {ai && <button className="btn" onClick={() => setMode('tutor')} disabled={!block.cards.some(wordy)}><MessagesSquare size={16} /> {$t("Interrogami")}</button>}
          <button className="btn" onClick={() => setMode('add')}><Plus size={16} /> {$t("Carta")}</button>
          {ai && <button className="btn" onClick={() => void genFromNote()}><Sparkles size={16} /> {$t("Crea da una nota")}</button>}
          <button className="btn" onClick={() => setMode('import')}><Upload size={16} /> {$t("Importa / esporta")}</button>
        </div>
        <label className="deck-exam"><CalendarClock size={16} />
          <span>{days == null ? $t("Data dell’esame (facoltativa)") : days > 0 ? $t("Esame tra {0} {0|giorno|giorni}: i ripassi si concentrano prima di quel giorno", [days]) : days === 0 ? $t("L’esame è oggi: in bocca al lupo!") : $t("L’esame è passato")}</span>
          <input type="date" value={block.exam ? new Date(block.exam).toLocaleDateString('sv-SE') : ''} onChange={(e) => {
            const v = e.target.value, exam = v ? new Date(v + 'T00:00:00').getTime() : undefined;
            // Reviews already planned after the exam are brought to the day before it.
            const last = exam ? Math.max(Date.now(), exam - DAY) : 0;
            onChange({ ...block, exam, cards: exam ? block.cards.map((c) => (c.sched && c.sched.due > last ? { ...c, sched: { ...c.sched, due: last } } : c)) : block.cards });
          }} aria-label={$t("Data dell’esame")} />
          {block.exam && <button className="icon" onClick={() => onChange({ ...block, exam: undefined })} aria-label={$t("Togli la data")}><X size={14} /></button>}
        </label>
        {block.exam && days != null && days > 0 && <ExamPlan block={block} now={now} />}
        {busy && <p className="muted small deck-busy"><Sparkles size={14} /> {busy}</p>}
        {!!block.quizzes?.length && <p className="muted small">{$t("Ultimo quiz: {0}%", [Math.round(block.quizzes.at(-1)!.score * 100)])}</p>}
      </div>

      {block.cards.length > 6 && <TextIn className="search deck-search" placeholder={$t("Cerca tra le carte")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={$t("Cerca tra le carte")} />}
      <ul className="deck-list">
        {list.map((c) => {
          const n = c.kind !== 'basic' ? block.cards.filter((x) => sameGroup(x, c)).length : 0;
          return (
            <li key={c.id} className={c.off ? 'deck-card off' : 'deck-card'}>
              <div className="dc-main" onClick={() => setEdit(c)}>
                {c.kind === 'image' && <ImageCard card={{ ...c, mask: -1 }} shown={false} small />}
                <div className="dc-front" dangerouslySetInnerHTML={{ __html: c.kind === 'cloze' ? rich(c.front.replace(/\{\{c\d+::([\s\S]*?)(?:::[\s\S]*?)?\}\}/g, '**$1**')) : rich(c.front) || (c.kind === 'image' ? '' : `<i>${$t("scritta a mano")}</i>`) }} />
                {c.kind === 'basic' && <div className="dc-back" dangerouslySetInnerHTML={{ __html: rich(c.back) || (c.backInk ? `<i>${$t("scritta a mano")}</i>` : '') }} />}
                <div className="dc-meta">
                  {c.kind === 'cloze' && <span className="chip mini">{$t("{0} {0|parola nascosta|parole nascoste}", [n])}</span>}
                  {c.kind === 'image' && <span className="chip mini">{$t("{0} {0|parte coperta|parti coperte}", [n])}</span>}
                  {(c.frontInk || c.backInk) && <span className="chip mini"><PenLine size={11} /> {$t("a mano")}</span>}
                  {c.sched && c.sched.due > now && <span className="muted">{$t("tra {0}", [span(c.sched.due, now, tr)])}</span>}
                  {c.off && <span className="muted">{$t("sospesa")}</span>}
                </div>
              </div>
              {c.src && <button className="icon" onClick={() => goSrc(c.src!)} title={$t("Vai alla fonte")} aria-label={$t("Vai alla fonte")}><ArrowUpRight size={16} /></button>}
              <button className="icon" onClick={() => setEdit(c)} aria-label={$t("Modifica")}><Pencil size={16} /></button>
              <button className="icon" onClick={() => void remove(c)} aria-label={$t("Elimina")}><Trash2 size={16} /></button>
            </li>
          );
        })}
        {!block.cards.length && <li className="deck-empty"><GraduationCap size={28} /><p>{$t("Il mazzo è vuoto. Aggiungi una carta, importala da Anki o Quizlet, oppure crea le carte dagli appunti: col lazo cerchia una parte della pagina e tocca “Flashcard”.")}</p></li>}
      </ul>

      {mode === 'tutor' && <Tutor block={block} folder={note.folder} onChange={onChange} onClose={() => setMode('none')} />}
      {mode === 'review' && <Review block={block} folder={note.folder} onChange={onChange} onClose={() => setMode('none')} />}
      {quiz && <Quiz questions={quiz} block={block} ai={ai} onChange={onChange} onClose={() => setQuiz(null)} />}
      {(mode === 'add' || edit) && (
        <CardEditor title={edit ? $t("Modifica la carta") : $t("Nuova carta")} onClose={() => { setMode('none'); setEdit(null); }}
          initial={edit ? { kind: edit.kind, front: edit.front, back: edit.back, frontInk: edit.frontInk ?? [], backInk: edit.backInk ?? [], src: edit.src, image: edit.image, masks: edit.masks } : undefined}
          onSave={(d) => { saveEdit(d); setMode('none'); }} />
      )}
      {mode === 'quiz' && (
        <div className="sheet-backdrop" onPointerDown={() => setMode('none')}>
          <div className="sheet" onPointerDown={(e) => e.stopPropagation()}>
            <div className="sheet-head"><b>{$t("Quiz")}</b><button className="icon" onClick={() => setMode('none')} aria-label={$t("Chiudi")}><X size={20} /></button></div>
            <div className="opts">
              <button className="dlg-choice" onClick={() => void startQuiz(false)}><b><ListChecks size={16} /> {$t("Dalle carte")}</b><span>{$t("Domande a scelta multipla con le risposte delle tue carte. Subito, senza IA.")}</span></button>
              {ai && <button className="dlg-choice" onClick={() => void startQuiz(true)}><b><Sparkles size={16} /> {$t("Con l’IA")}</b><span>{$t("Domande nuove a scelta multipla e a risposta aperta, corrette con una spiegazione.")}</span></button>}
              {!ai && <p className="set-hint">{$t("Con l’intelligenza artificiale scaricata (Impostazioni > Funzioni > Intelligenza artificiale, sull’app Android) il quiz ha anche domande nuove e a risposta aperta, corrette con una spiegazione.")}</p>}
            </div>
          </div>
        </div>
      )}
      {mode === 'import' && (
        <div className="sheet-backdrop" onPointerDown={() => setMode('none')}>
          <div className="sheet" onPointerDown={(e) => e.stopPropagation()}>
            <div className="sheet-head"><b>{$t("Importa / esporta")}</b><button className="icon" onClick={() => setMode('none')} aria-label={$t("Chiudi")}><X size={20} /></button></div>
            <div className="opts">
              <p className="set-hint">{$t("Da Anki: File > Esporta > “Note in testo semplice”. Da Quizlet: Esporta, poi copia il testo. Una carta per riga: domanda e risposta separate da tabulazione, virgola o punto e virgola.")}</p>
              <button className="btn" onClick={() => fileIn.current?.click()}><Upload size={16} /> {$t("Importa un file (.txt, .csv, .tsv)")}</button>
              <TextArea className="deck-paste" rows={5} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={$t("Oppure incolla qui le carte, una per riga")} aria-label={$t("Carte da incollare")} />
              <button className="btn" disabled={!paste.trim()} onClick={() => { importText(paste); setPaste(''); setMode('none'); }}><ListChecks size={16} /> {$t("Importa il testo incollato")}</button>
              <button className="btn" disabled={!block.cards.length} onClick={async () => { const { shareFile } = await import('../exporter'); await shareFile(new Blob([exportCards(block)], { type: 'text/plain' }), note.title || $t("Mazzo"), 'txt'); }}><Download size={16} /> {$t("Esporta per Anki")}</button>
              <input ref={fileIn} type="file" accept=".txt,.csv,.tsv,text/plain,text/csv" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { importText(await f.text()); setMode('none'); } }} />
            </div>
          </div>
        </div>
      )}
      {picked && (
        <div className="sheet-backdrop" onPointerDown={() => setPicked(null)}>
          <div className="sheet" onPointerDown={(e) => e.stopPropagation()}>
            <div className="sheet-head"><b>{$t("Carte proposte")}</b><button className="icon" onClick={() => setPicked(null)} aria-label={$t("Chiudi")}><X size={20} /></button></div>
            <div className="opts">
              <p className="set-hint">{$t("Togli la spunta a quelle che non ti servono; potrai modificarle dopo.")}</p>
              <ul className="pick-list">
                {picked.list.map((p, i) => (
                  <li key={i}><label><input type="checkbox" checked={p.on} onChange={() => setPicked({ ...picked, list: picked.list.map((x, j) => (j === i ? { ...x, on: !x.on } : x)) })} />
                    <span><b>{p.front}</b><br /><span className="muted">{p.back}</span></span></label></li>
                ))}
              </ul>
              <button className="btn primary" disabled={!picked.list.some((p) => p.on)} onClick={() => {
                const src: CardSource = { note: picked.from.id, label: picked.from.title || $t("Senza titolo") };
                addCards(picked.list.filter((p) => p.on).map((p) => ({ id: uid(), kind: 'basic' as const, front: p.front, back: p.back, src, created: Date.now() })));
                toast($t("{0} {0|carta aggiunta|carte aggiunte}", [picked.list.filter((p) => p.on).length])); setPicked(null);
              }}><Check size={16} /> {$t("Aggiungi {0} {0|carta|carte}", [picked.list.filter((p) => p.on).length])}</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

// ---------- plan towards the exam ----------
function ExamPlan({ block, now }: { block: CardsBlock; now: number }) {
  const [open, setOpen] = useState(false);
  const plan = useMemo(() => examPlan(block, now), [block, now]);
  if (!plan.length) return null;
  const day = (t: number, i: number) => (i === 0 ? $t("Oggi") : i === 1 ? $t("Domani") : new Date(t).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' }));
  return (
    <div className="exam-plan">
      <button className="btn" aria-expanded={open} onClick={() => setOpen(!open)}><ListChecks size={16} /> {open ? $t("Chiudi il piano") : $t("Piano verso l’esame")}</button>
      {open && (
        <ol className="exam-days">
          {plan.map((d, i) => (
            <li key={d.day} className={i === 0 ? 'today' : ''}>
              <b>{day(d.day, i)}</b>
              <span>{d.last ? $t("Ripasso generale: {0} {0|carta|carte}, niente di nuovo", [d.reviews || block.cards.filter((c) => !c.off).length]) : [d.reviews ? (d.reviews === 1 ? $t("1 ripasso") : $t("{0} {0|ripasso|ripassi}", [d.reviews])) : '', d.fresh ? (d.fresh === 1 ? $t("1 carta nuova") : $t("{0} {0|carta nuova|carte nuove}", [d.fresh])) : ''].filter(Boolean).join(' · ') || ((block.exam ?? 0) - d.day <= 5 * 864e5 ? $t("Ripasso delle carte più difficili") : $t("Riposo"))}</span>
              {!!d.notes.length && <span className="exam-notes">{$t("Rileggi:")} {d.notes.map((n, k) => <button key={n.id} className="link" onClick={() => goSrc({ note: n.id })}>{n.label || $t("Nota")}{k < d.notes.length - 1 ? ',' : ''}</button>)}</span>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// ---------- review ----------
const ANSWER_LABEL: Record<Answer, () => string> = { 1: () => $t("Di nuovo"), 2: () => $t("Difficile"), 3: () => $t("Bene"), 4: () => $t("Facile") };

function Review({ block, folder, onChange, onClose }: { block: CardsBlock; folder?: string; onChange: (b: CardsBlock) => void; onClose: () => void }) {
  // The queue is fixed when the review starts; cards answered "di nuovo" come back at the end of it.
  const [queue, setQueue] = useState<string[]>(() => dueList(block).map((c) => c.id));
  const [shown, setShown] = useState(false);
  const [done, setDone] = useState(0);
  const latest = useRef(block); latest.current = block;
  const card = block.cards.find((c) => c.id === queue[0]);
  const next = card ? preview(card, block.exam) : null;
  const grade = (a: Answer) => {
    if (!card) return;
    const now = Date.now();
    const nc = answer(card, a, block.exam, now);
    logCard(a >= 3, folder, now);
    onChange({ ...latest.current, cards: latest.current.cards.map((c) => (c.id === card.id ? nc : c)) });
    setDone((d) => d + 1);
    setShown(false);
    // Due again within the session (still being learnt): it comes back at the end.
    setQueue((q) => (nc.sched!.due - now < 20 * 60_000 ? [...q.slice(1), card.id] : q.slice(1)));
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (!shown && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); setShown(true); }
      else if (shown && ['1', '2', '3', '4'].includes(e.key)) grade(+e.key as Answer);
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  });
  // Reading aloud: the question when the card comes, the answer when it is shown (turned on with the speaker).
  const [aloud, setAloud] = useState(() => { try { return localStorage.getItem('reviewAloud') === '1'; } catch { return false; } });
  const voice = canSpeak();
  useEffect(() => {
    if (!aloud || !voice || !card || card.kind === 'image') return;
    void sayNow(shown ? answerText(card) : askText(card));
  }, [aloud, card?.id, shown]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => stopSpeak(), []);
  const toggleAloud = () => { const v = !aloud; setAloud(v); if (!v) stopSpeak(); try { localStorage.setItem('reviewAloud', v ? '1' : '0'); } catch { /* ignore */ } };
  const total = done + queue.length;
  return (
    <div className="study-screen" role="dialog" aria-label={$t("Ripasso")}>
      <header className="study-head">
        <button className="icon" onClick={onClose} aria-label={$t("Chiudi")}><X size={22} /></button>
        {voice && <button className={aloud ? 'icon on' : 'icon'} onClick={toggleAloud} aria-pressed={aloud} aria-label={aloud ? $t("Smetti di leggere ad alta voce") : $t("Leggi le carte ad alta voce")}>{aloud ? <Volume2 size={20} /> : <VolumeX size={20} />}</button>}
        <div className="study-bar"><i style={{ width: `${total ? (done / total) * 100 : 100}%` }} /></div>
        <span className="muted small">{card ? `${done + 1} / ${total}` : ''}</span>
      </header>
      {card ? (
        <main className="study-main">
          <div key={card.id} className="study-card">
            {card.kind === 'image' ? <>
              {card.front && <div className="sc-q" dangerouslySetInnerHTML={{ __html: rich(card.front) }} />}
              <ImageCard card={card} shown={shown} />
            </> : <div className="sc-q" dangerouslySetInnerHTML={{ __html: rich(askText(card)) }} />}
            {card.frontInk && <InkView strokes={card.frontInk} />}
            {shown && <div className="sc-back">
              <hr />
              {card.kind !== 'image' && (card.kind === 'cloze' || card.back) && <div className="sc-a" dangerouslySetInnerHTML={{ __html: rich(answerText(card)) }} />}
              {card.backInk && <InkView strokes={card.backInk} />}
              {card.src && <button className="text-btn" onClick={() => { onClose(); goSrc(card.src!); }}><ArrowUpRight size={14} /> {$t("Vai alla fonte")}{card.src.label ? `: ${card.src.label}` : ''}</button>}
            </div>}
          </div>
          {!shown ? (
            <button className="btn primary big study-show" onClick={() => setShown(true)}>{$t("Mostra la risposta")}</button>
          ) : (
            <div className="study-grades">
              {ANSWERS.map((a) => (
                <button key={a} className={`grade g${a}`} onClick={() => grade(a)}>
                  <b>{ANSWER_LABEL[a]()}</b><small>{next ? span(next[a], Date.now(), tr) : ''}</small>
                </button>
              ))}
            </div>
          )}
        </main>
      ) : (
        <main className="study-main study-end">
          <GraduationCap size={42} />
          <h2>{$t("Fatto!")}</h2>
          <p>{$t("{0} {0|carta ripassata|carte ripassate}. Le prossime arrivano quando stanno per sfuggirti.", [done])}</p>
          <button className="btn primary" onClick={onClose}>{$t("Chiudi")}</button>
        </main>
      )}
    </div>
  );
}

// ---------- quiz ----------
function Quiz({ questions, block, ai, onChange, onClose }: { questions: QuizQuestion[]; block: CardsBlock; ai: boolean; onChange: (b: CardsBlock) => void; onClose: () => void }) {
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [judged, setJudged] = useState<{ score: number; comment: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [scores, setScores] = useState<number[]>([]);
  const wrong = useRef<string[]>([]);
  const q = questions[i];
  const answered = q ? (q.options ? picked != null : judged != null) : false;
  const mark = (score: number) => { setScores((s) => [...s, score]); if (score < 0.6 && q?.src) wrong.current.push(q.src); };
  const pick = (k: number) => { if (picked != null || !q) return; setPicked(k); mark(k === q.correct ? 1 : 0); };
  const check = async () => {
    if (!q || !text.trim()) return;
    if (!ai) { setJudged({ score: -1, comment: '' }); return; }
    setChecking(true);
    try { const r = await aiGrade(q.q, q.answer ?? '', text, currentLang()); setJudged(r); if (r.score >= 0) mark(r.score); }
    catch { setJudged({ score: -1, comment: $t("L’IA non è riuscita a correggere: confronta tu con la risposta.") }); }
    finally { setChecking(false); }
  };
  const self = (ok: boolean) => { setJudged({ score: ok ? 1 : 0, comment: '' }); mark(ok ? 1 : 0); };
  const nextQ = () => { setPicked(null); setText(''); setJudged(null); setI(i + 1); };
  const finished = i >= questions.length;
  const score = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
  useEffect(() => {
    if (!finished) return;
    // Cards answered wrong come back in the next review.
    const now = Date.now();
    onChange({ ...block, quizzes: [...(block.quizzes ?? []), { at: now, score, n: scores.length }].slice(-30),
      cards: block.cards.map((c) => (wrong.current.includes(c.id) && c.sched ? { ...c, sched: { ...c.sched, due: Math.min(c.sched.due, now) } } : c)) });
  }, [finished]); // eslint-disable-line react-hooks/exhaustive-deps
  const srcCard = q?.src ? block.cards.find((c) => c.id === q.src) : undefined;
  return (
    <div className="study-screen" role="dialog" aria-label={$t("Quiz")}>
      <header className="study-head">
        <button className="icon" onClick={onClose} aria-label={$t("Chiudi")}><X size={22} /></button>
        <div className="study-bar"><i style={{ width: `${(Math.min(i, questions.length) / questions.length) * 100}%` }} /></div>
        <span className="muted small">{!finished ? `${i + 1} / ${questions.length}` : ''}</span>
      </header>
      {!finished && q ? (
        <main className="study-main">
          <div key={i} className="study-card">
            <div className="sc-q" dangerouslySetInnerHTML={{ __html: rich(q.q) }} />
            {q.options ? (
              <div className="quiz-opts">
                {q.options.map((o, k) => (
                  <button key={k} className={`quiz-opt${picked != null && k === q.correct ? ' right' : ''}${picked === k && k !== q.correct ? ' wrong' : ''}`} disabled={picked != null} onClick={() => pick(k)}>
                    <span className="qo-l">{'ABCDEFG'[k]}</span><span dangerouslySetInnerHTML={{ __html: rich(o) }} />
                  </button>
                ))}
              </div>
            ) : (
              <>
                <TextArea rows={3} value={text} onChange={(e) => setText(e.target.value)} disabled={judged != null} placeholder={$t("Rispondi con parole tue")} aria-label={$t("La tua risposta")} />
                {!judged && <button className="btn" disabled={!text.trim() || checking} onClick={() => void check()}>{checking ? $t("Correggo…") : $t("Verifica")}</button>}
                {judged && <div className="quiz-judge">
                  {judged.score >= 0 && <p className={judged.score >= 0.6 ? 'ok' : 'ko'}><b>{judged.score >= 0.8 ? $t("Giusta") : judged.score >= 0.6 ? $t("Quasi giusta") : $t("Da rivedere")}</b> {judged.comment}</p>}
                  <p className="muted small">{$t("Risposta attesa:")} {q.answer}</p>
                  {judged.score < 0 && <div className="row"><span>{$t("Era giusta?")}</span><button className="btn" onClick={() => self(true)}>{$t("Sì")}</button><button className="btn" onClick={() => self(false)}>{$t("No")}</button></div>}
                </div>}
              </>
            )}
            {answered && srcCard?.src && <button className="text-btn" onClick={() => { onClose(); goSrc(srcCard.src!); }}><ArrowUpRight size={14} /> {$t("Rivedi negli appunti")}</button>}
          </div>
          {answered && (judged == null || judged.score >= 0) && <button className="btn primary big" onClick={nextQ}>{i + 1 < questions.length ? <>{$t("Avanti")} <ChevronRight size={16} /></> : $t("Vedi il risultato")}</button>}
        </main>
      ) : (
        <main className="study-main study-end">
          <GraduationCap size={42} />
          <h2>{$t("{0}% giuste", [Math.round(score * 100)])}</h2>
          <p>{score >= 0.8 ? $t("Ottimo lavoro!") : wrong.current.length ? $t("Le carte delle domande sbagliate tornano nel prossimo ripasso.") : $t("Continua a ripassare: andrà sempre meglio.")}</p>
          <button className="btn primary" onClick={onClose}>{$t("Chiudi")}</button>
        </main>
      )}
    </div>
  );
}

// ---------- "Interrogami": a conversation with the AI about the cards, typed or spoken ----------
function Tutor({ block, folder, onChange, onClose }: { block: CardsBlock; folder?: string; onChange: (b: CardsBlock) => void; onClose: () => void }) {
  const [turns, setTurns] = useState<TutorTurn[]>([]);
  const [text, setText] = useState('');
  const [thinking, setThinking] = useState(false);
  const [voice, setVoice] = useState<'off' | 'ready' | 'rec' | 'reading'>('off');
  const latest = useRef(block); latest.current = block;
  const list = useRef<HTMLDivElement>(null);
  // Most urgent cards first: due, then new, then the others.
  const cards = useMemo(() => {
    const now = Date.now();
    const w = (c: Card) => (!c.sched ? 1 : c.sched.due <= now ? 0 : 2);
    return block.cards.filter((c) => !c.off).sort((a, b) => w(a) - w(b) || (a.sched?.due ?? 0) - (b.sched?.due ?? 0));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const talk = async (h: TutorTurn[]) => {
    setThinking(true);
    try {
      const t = await aiTutor(cards, h, currentLang());
      setTurns([...h, t]);
      // A judged answer counts as a review of that card (only when it was due or new: no early reviews).
      if (t.judged && t.score != null) {
        const c = latest.current.cards.find((x) => x.id === t.judged);
        const now = Date.now();
        if (c && (!c.sched || c.sched.state === 0 || c.sched.due <= now)) {
          const a: Answer = t.score >= 0.85 ? 3 : t.score >= 0.5 ? 2 : 1;
          const nc = answer(c, a, latest.current.exam, now);
          logCard(a >= 3, folder, now);
          onChange({ ...latest.current, cards: latest.current.cards.map((x) => (x.id === c.id ? nc : x)) });
        }
      }
    } catch { setTurns([...h, { who: 'tutor', text: $t("Non riesco a rispondere adesso: riprova.") }]); }
    finally { setThinking(false); }
  };
  useEffect(() => { void talk([]); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' }); }, [turns, thinking]);
  const send = (t = text) => { const v = t.trim(); if (!v || thinking) return; setText(''); void talk([...turns, { who: 'me', text: v }]); };

  // Spoken answers: recorded here, turned into text on the device (Whisper), then sent.
  useEffect(() => { void import('../transcribe').then(async (m) => { if ((globalThis as { __sttMock?: unknown }).__sttMock || (m.engine && await m.modelReady())) setVoice('ready'); }); }, []);
  const mr = useRef<{ r: MediaRecorder; s: MediaStream; parts: Blob[] } | null>(null);
  // Closed while recording: the microphone is switched off and what was said is not sent.
  useEffect(() => () => { const m = mr.current; if (!m) return; mr.current = null; m.r.onstop = null; try { m.r.stop(); } catch { /* ignore */ } m.s.getTracks().forEach((t) => t.stop()); }, []);
  const mic = async () => {
    if (voice === 'rec' && mr.current) { mr.current.r.stop(); return; }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(s);
      const parts: Blob[] = [];
      r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      r.onstop = async () => {
        s.getTracks().forEach((t) => t.stop()); mr.current = null; setVoice('reading');
        try { const { transcribeClip } = await import('../transcribe'); const said = await transcribeClip(new Blob(parts, { type: r.mimeType })); if (said) send(said); else toast($t("Non ho sentito niente: riprova.")); }
        catch (e) { toast(String(e).includes('busy') ? $t("Sto già trascrivendo una registrazione: scrivi la risposta o riprova tra poco.") : $t("Non sono riuscito a capire: scrivi la risposta.")); }
        finally { setVoice('ready'); }
      };
      mr.current = { r, s, parts };
      r.start(); setVoice('rec');
    } catch { toast($t("Il microfono non è disponibile.")); }
  };
  const judged = turns.filter((t) => t.score != null);
  const avg = judged.length ? judged.reduce((a, t) => a + t.score!, 0) / judged.length : null;

  return (
    <div className="study-screen" role="dialog" aria-label={$t("Interrogami")}>
      <header className="study-head">
        <button className="icon" onClick={onClose} aria-label={$t("Chiudi")}><X size={22} /></button>
        <b className="tutor-title">{$t("Interrogami")}</b>
        {avg != null && <span className="muted small">{$t("{0} {0|risposta|risposte} · {1}%", [judged.length, Math.round(avg * 100)])}</span>}
      </header>
      <div ref={list} className="tutor-list">
        {turns.map((t, i) => {
          const src = t.card ? block.cards.find((c) => c.id === t.card)?.src : undefined;
          return (
            <div key={i} className={`bubble ${t.who}`}>
              {t.score != null && <span className={t.score >= 0.85 ? 'tb-score ok' : t.score >= 0.5 ? 'tb-score mid' : 'tb-score ko'}>{t.score >= 0.85 ? $t("Giusta") : t.score >= 0.5 ? $t("Quasi") : $t("Da rivedere")}</span>}
              <div dangerouslySetInnerHTML={{ __html: rich(t.text) }} />
              {src && <button className="text-btn" onClick={() => { onClose(); goSrc(src); }}><ArrowUpRight size={13} /> {$t("Rivedi negli appunti")}</button>}
            </div>
          );
        })}
        {thinking && <div className="bubble tutor typing"><i /><i /><i /></div>}
      </div>
      <div className="tutor-input">
        <TextArea rows={1} value={text} onChange={(e) => setText(e.target.value)} placeholder={voice === 'rec' ? $t("Ti ascolto… tocca di nuovo per finire") : voice === 'reading' ? $t("Trascrivo…") : $t("Rispondi o fai una domanda")}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} aria-label={$t("La tua risposta")} />
        {voice !== 'off' && <button className={voice === 'rec' ? 'icon mic on' : 'icon mic'} disabled={voice === 'reading' || thinking} onClick={() => void mic()} aria-label={voice === 'rec' ? $t("Finisci di parlare") : $t("Rispondi a voce")}>{voice === 'rec' ? <Square size={18} /> : <Mic size={20} />}</button>}
        <button className="icon send" disabled={!text.trim() || thinking} onClick={() => send()} aria-label={$t("Invia")}><Send size={18} /></button>
      </div>
    </div>
  );
}

// ---------- a card from anywhere (lasso, text, recordings) ----------
/** Ask the app to make a card: the editor opens with the deck to choose. */
export function newCardFrom(d: Partial<CardDraft>) {
  dispatchEvent(new CustomEvent('card-new', { detail: { ...d, ...(d.frontInk ? { frontInk: fitPad(d.frontInk) } : {}), ...(d.backInk ? { backInk: fitPad(d.backInk) } : {}) } }));
}
/** Handwriting from a page, moved and scaled into the card's writing area. */
function fitPad(strokes: Stroke[]): Stroke[] {
  if (!strokes.length) return strokes;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity;
  for (const s of strokes) for (let i = 0; i < s.pts.length; i += 3) { x0 = Math.min(x0, s.pts[i]); x1 = Math.max(x1, s.pts[i]); y0 = Math.min(y0, s.pts[i + 1]); }
  const k = Math.min(1.5, (PAD_W - 24) / Math.max(1, x1 - x0));
  return strokes.map((s) => ({ ...s, size: s.size * k, pts: s.pts.map((v, i) => (i % 3 === 0 ? 12 + (v - x0) * k : i % 3 === 1 ? 12 + (v - y0) * k : v)) }));
}

export function CardMaker() {
  const [d, setD] = useState<Partial<CardDraft> | null>(null);
  const [decks, setDecks] = useState<{ id: string; title: string }[]>([]);
  useEffect(() => {
    const f = async (e: Event) => {
      const all = (await db.notes.toArray()).filter((n) => !n.deletedAt && !n.purged && isDeck(n)).sort((a, b) => b.updatedAt - a.updatedAt);
      setDecks(all.map((n) => ({ id: n.id, title: n.title })));
      setD((e as CustomEvent).detail ?? {});
    };
    addEventListener('card-new', f); return () => removeEventListener('card-new', f);
  }, []);
  if (!d) return null;
  const save = async (draft: CardDraft, deckId?: string) => {
    let n = deckId ? await db.notes.get(deckId) : undefined;
    if (n) n = await openNote(n);
    if (!n) {
      const title = await ask($t("Nome del nuovo mazzo"), draft.src?.label ?? '');
      if (title == null) return;
      n = newDeck(title);
    }
    const b = deckOf(n)!;
    b.cards = [...b.cards, ...draftToCards(draft)];
    await saveNote(n);
    setD(null);
    toast($t("Carta aggiunta a “{0}”", [n.title || $t("Mazzo")]));
  };
  return <CardEditor title={$t("Nuova flashcard")} initial={d} decks={decks} onSave={(x, id) => void save(x, id)} onClose={() => setD(null)} />;
}

/** Several question/answer cards at once (e.g. the definitions of a lesson summary) into a deck chosen now. */
export async function addCardsTo(pairs: { front: string; back: string }[], src: CardSource | undefined, suggested: string) {
  if (!pairs.length) return;
  const decks = (await db.notes.toArray()).filter((n) => !n.deletedAt && !n.purged && isDeck(n)).sort((a, b) => b.updatedAt - a.updatedAt);
  const i = await choose($t("In quale mazzo metto {0|la carta|le {0} carte}?", [pairs.length]), [{ label: $t("Nuovo mazzo"), hint: suggested }, ...decks.map((d) => ({ label: d.title || $t("Mazzo senza titolo") }))]);
  if (i == null) return;
  let n: Note;
  if (i === 0) { const t = await ask($t("Nome del nuovo mazzo"), suggested); if (t == null) return; n = newDeck(t); }
  else n = await openNote(decks[i - 1]);
  const b = deckOf(n)!;
  const now = Date.now();
  b.cards = [...b.cards, ...pairs.map((p, k) => ({ id: uid(), kind: 'basic' as const, front: p.front, back: p.back, src, created: now + k }))];
  await saveNote(n);
  // The deck may be open in the other half of the screen: it shows the new cards (and does not overwrite them).
  dispatchEvent(new CustomEvent('note-updated', { detail: n.id }));
  toast($t("{0} {0|carta aggiunta|carte aggiunte} a “{1}”", [pairs.length, n.title || $t("Mazzo")]));
}

export function newDeck(title = ''): Note {
  const now = Date.now();
  return { id: uid(), title, blocks: [{ id: uid(), type: 'cards', cards: [] }], tags: [], color: 'none', pinned: false, createdAt: now, updatedAt: now, deletedAt: null, dirty: 1 };
}
