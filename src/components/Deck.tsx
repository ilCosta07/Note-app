// Flashcards and quizzes: the deck screen (inside its note), the card editor, the review and the quiz.
import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpenCheck, CalendarClock, Check, ChevronRight, Download, EyeOff, Eraser, GraduationCap, Link2, ListChecks, PenLine, Pencil, Plus, Sparkles, Trash2, Undo2, Upload, X } from 'lucide-react';
import { db, noteText, openNote, saveNote, uid, type Note } from '../db';
import { drawAll, type Stroke } from '../ink';
import { $t, currentLang } from '../i18n';
import { ask, choose, confirmAsk, notify, toast } from '../dialogs';
import { openTarget } from '../links';
import { gemmaReady } from '../gemma';
import { addCloze, aiCards, aiGrade, aiQuiz, ANSWERS, answer, answerText, askText, clozeCards, clozeNumbers, deckOf, deckQuiz, dueList, exportCards, isDeck, parseCards, preview, span, stats, today, type Answer, type Card, type CardSource, type CardsBlock, type QuizQuestion } from '../study';

const tr = (s: string, a?: (string | number)[]) => $t(s, a);
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
/** Card text with **bold** (the hidden part of a sentence, once shown) and line breaks. */
const rich = (s: string) => esc(s).replace(/\*\*([\s\S]+?)\*\*/g, '<b class="cz">$1</b>').replace(/\n/g, '<br>');
const DAY = 86_400_000;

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
        onPointerDown={(e) => { e.preventDefault(); (e.target as HTMLElement).setPointerCapture(e.pointerId); cur.current = pt(e); draw(); }}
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
export interface CardDraft { kind: 'basic' | 'cloze'; front: string; back: string; frontInk: Stroke[]; backInk: Stroke[]; src?: CardSource }
const emptyDraft = (): CardDraft => ({ kind: 'basic', front: '', back: '', frontInk: [], backInk: [] });

export function CardEditor({ title, initial, decks, onSave, onClose }: {
  title: string; initial?: Partial<CardDraft>; decks?: { id: string; title: string }[];
  onSave: (d: CardDraft, deckId?: string) => void; onClose: () => void;
}) {
  const [d, setD] = useState<CardDraft>(() => ({ ...emptyDraft(), ...Object.fromEntries(Object.entries(initial ?? {}).filter(([, v]) => v !== undefined)) }));
  const [deck, setDeck] = useState(decks?.[0]?.id ?? '');
  const [pen, setPen] = useState<{ front: boolean; back: boolean }>({ front: !!initial?.frontInk?.length, back: !!initial?.backInk?.length });
  const ta = useRef<HTMLTextAreaElement>(null);
  const set = (p: Partial<CardDraft>) => setD((o) => ({ ...o, ...p }));
  const ok = d.kind === 'cloze' ? clozeNumbers(d.front).length > 0 : (d.front.trim() || d.frontInk.length) && (d.back.trim() || d.backInk.length);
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
          </div>
          <div className="ce-side">
            <div className="ce-label"><span>{d.kind === 'cloze' ? $t("Frase") : $t("Domanda")}</span>
              {d.kind === 'basic' && <button className={pen.front ? 'chip on' : 'chip'} onClick={() => setPen({ ...pen, front: !pen.front })}><PenLine size={14} /> {$t("A mano")}</button>}</div>
            <textarea ref={ta} rows={d.kind === 'cloze' ? 4 : 2} value={d.front} onChange={(e) => set({ front: e.target.value })}
              placeholder={d.kind === 'cloze' ? $t("Scrivi la frase, seleziona una parola e tocca “Nascondi”") : $t("Cosa vuoi chiederti?")} aria-label={d.kind === 'cloze' ? $t("Frase") : $t("Domanda")} />
            {d.kind === 'cloze' && <div className="row"><button className="btn" onClick={hide}><EyeOff size={16} /> {$t("Nascondi la parola selezionata")}</button><span className="muted small">{$t("Una carta per ogni parola nascosta")}</span></div>}
            {d.kind === 'basic' && pen.front && <InkPad strokes={d.frontInk} onChange={(s) => set({ frontInk: s })} />}
          </div>
          {d.kind === 'basic' && (
            <div className="ce-side">
              <div className="ce-label"><span>{$t("Risposta")}</span>
                <button className={pen.back ? 'chip on' : 'chip'} onClick={() => setPen({ ...pen, back: !pen.back })}><PenLine size={14} /> {$t("A mano")}</button></div>
              <textarea rows={3} value={d.back} onChange={(e) => set({ back: e.target.value })} placeholder={$t("La risposta")} aria-label={$t("Risposta")} />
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
  const o = old[0];
  return [{ id: o?.id ?? uid(), kind: 'basic', front: d.front.trim(), back: d.back.trim(), frontInk: d.frontInk.length ? d.frontInk : undefined, backInk: d.backInk.length ? d.backInk : undefined, src: d.src, sched: o?.sched, first: o?.first, created: o?.created ?? Date.now() }];
}

// ---------- the deck, inside its note ----------
export function DeckView({ note, block, onChange }: { note: Note; block: CardsBlock; onChange: (b: CardsBlock) => void }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  const st = stats(block, now);
  const [mode, setMode] = useState<'none' | 'review' | 'quiz' | 'add' | 'ai' | 'import'>('none');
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
    const group = edit.kind === 'cloze' ? block.cards.filter((c) => c.kind === 'cloze' && c.front === edit.front) : [edit];
    const fresh = draftToCards(d, group);
    const i = block.cards.indexOf(group[0]);
    const rest = block.cards.filter((c) => !group.includes(c));
    put([...rest.slice(0, i), ...fresh, ...rest.slice(i)]);
    setEdit(null);
  };
  const remove = async (c: Card) => {
    if (!(await confirmAsk($t("Eliminare questa carta?"), { danger: true, ok: $t("Elimina") }))) return;
    put(block.cards.filter((x) => x !== c && !(c.kind === 'cloze' && x.kind === 'cloze' && x.front === c.front)));
  };
  const genFromNote = async () => {
    const all = (await db.notes.toArray()).filter((n) => !n.deletedAt && !n.purged && !n.enc && n.id !== note.id && !isDeck(n)).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 12);
    if (!all.length) { void notify($t("Non ci sono note da cui creare le carte.")); return; }
    const i = await choose($t("Da quale nota creo le carte?"), all.map((n) => ({ label: n.title || $t("Senza titolo"), hint: new Date(n.updatedAt).toLocaleDateString() })));
    if (i == null || i < 0) return;
    const src = await openNote(all[i]);
    const text = noteText(src).trim();
    if (text.length < 40) { void notify($t("Questa nota ha poco testo riconosciuto: scrivi qualcosa in più o fai riconoscere la scrittura a mano.")); return; }
    setBusy($t("Creo le carte…"));
    try {
      const made = await aiCards(text, currentLang(), 12);
      if (!made.length) { void notify($t("Non sono riuscito a creare le carte: riprova.")); return; }
      setPicked({ from: src, list: made.map((m) => ({ ...m, on: true })) });
    } finally { setBusy(''); }
  };
  const [picked, setPicked] = useState<{ from: Note; list: { front: string; back: string; on: boolean }[] } | null>(null);
  const startQuiz = async (withAi: boolean) => {
    setMode('none');
    if (!withAi) {
      const qs = deckQuiz(block, 10);
      if (qs.length < 2) { void notify($t("Servono almeno due carte con la risposta per fare un quiz.")); return; }
      setQuiz(qs); return;
    }
    setBusy($t("Preparo il quiz…"));
    try {
      const material = block.cards.map((c) => `${askText(c)} — ${answerText(c).replace(/\*\*/g, '')}`).join('\n');
      const qs = await aiQuiz(material, currentLang(), 6, 3);
      if (!qs.length) { void notify($t("Non sono riuscito a preparare il quiz: riprova.")); return; }
      setQuiz(qs);
    } finally { setBusy(''); }
  };
  const fileIn = useRef<HTMLInputElement>(null);
  const [paste, setPaste] = useState('');
  const importText = (text: string) => {
    const got = parseCards(text);
    if (!got.length) { void notify($t("Non ho trovato carte: serve una carta per riga, domanda e risposta separate da tabulazione, virgola o punto e virgola.")); return; }
    addCards(got.flatMap((g) => (clozeNumbers(g.front).length ? clozeCards(g.front, {}) : [{ id: uid(), kind: 'basic' as const, front: g.front, back: g.back, created: Date.now() }])));
    toast($t("{0} carte importate", [got.length]));
  };

  const list = useMemo(() => {
    const seen = new Set<string>();
    const t = q.trim().toLowerCase();
    return block.cards.filter((c) => {
      if (c.kind === 'cloze') { if (seen.has(c.front)) return false; seen.add(c.front); }
      return !t || (c.front + ' ' + c.back).toLowerCase().includes(t);
    });
  }, [block.cards, q]);

  return (
    <section className="deck">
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
          <button className="btn" onClick={() => setMode('add')}><Plus size={16} /> {$t("Carta")}</button>
          {ai && <button className="btn" onClick={() => void genFromNote()}><Sparkles size={16} /> {$t("Crea da una nota")}</button>}
          <button className="btn" onClick={() => setMode('import')}><Upload size={16} /> {$t("Importa / esporta")}</button>
        </div>
        <label className="deck-exam"><CalendarClock size={16} />
          <span>{days == null ? $t("Data dell’esame (facoltativa)") : days > 0 ? $t("Esame tra {0} giorni: i ripassi si concentrano prima di quel giorno", [days]) : days === 0 ? $t("L’esame è oggi: in bocca al lupo!") : $t("L’esame è passato")}</span>
          <input type="date" value={block.exam ? new Date(block.exam).toLocaleDateString('sv-SE') : ''} onChange={(e) => {
            const v = e.target.value, exam = v ? new Date(v + 'T00:00:00').getTime() : undefined;
            // Reviews already planned after the exam are brought to the day before it.
            const last = exam ? Math.max(Date.now(), exam - DAY) : 0;
            onChange({ ...block, exam, cards: exam ? block.cards.map((c) => (c.sched && c.sched.due > last ? { ...c, sched: { ...c.sched, due: last } } : c)) : block.cards });
          }} aria-label={$t("Data dell’esame")} />
          {block.exam && <button className="icon" onClick={() => onChange({ ...block, exam: undefined })} aria-label={$t("Togli la data")}><X size={14} /></button>}
        </label>
        {busy && <p className="muted small deck-busy"><Sparkles size={14} /> {busy}</p>}
        {!!block.quizzes?.length && <p className="muted small">{$t("Ultimo quiz: {0}%", [Math.round(block.quizzes.at(-1)!.score * 100)])}</p>}
      </div>

      {block.cards.length > 6 && <input className="search deck-search" placeholder={$t("Cerca tra le carte")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={$t("Cerca tra le carte")} />}
      <ul className="deck-list">
        {list.map((c) => {
          const n = c.kind === 'cloze' ? block.cards.filter((x) => x.kind === 'cloze' && x.front === c.front).length : 0;
          return (
            <li key={c.id} className={c.off ? 'deck-card off' : 'deck-card'}>
              <div className="dc-main" onClick={() => setEdit(c)}>
                <div className="dc-front" dangerouslySetInnerHTML={{ __html: c.kind === 'cloze' ? rich(c.front.replace(/\{\{c\d+::([\s\S]*?)(?:::[\s\S]*?)?\}\}/g, '**$1**')) : rich(c.front) || '✎' }} />
                {c.kind === 'basic' && <div className="dc-back" dangerouslySetInnerHTML={{ __html: rich(c.back) || (c.backInk ? '✎' : '') }} />}
                <div className="dc-meta">
                  {c.kind === 'cloze' && <span className="chip mini">{$t("{0} parole nascoste", [n])}</span>}
                  {(c.frontInk || c.backInk) && <span className="chip mini"><PenLine size={11} /> {$t("a mano")}</span>}
                  {c.sched && c.sched.due > now && <span className="muted">{$t("tra {0}", [span(c.sched.due, now, tr)])}</span>}
                  {c.off && <span className="muted">{$t("sospesa")}</span>}
                </div>
              </div>
              {c.src && <button className="icon" onClick={() => openTarget(c.src!)} title={$t("Vai alla fonte")} aria-label={$t("Vai alla fonte")}><Link2 size={16} /></button>}
              <button className="icon" onClick={() => setEdit(c)} aria-label={$t("Modifica")}><Pencil size={16} /></button>
              <button className="icon" onClick={() => void remove(c)} aria-label={$t("Elimina")}><Trash2 size={16} /></button>
            </li>
          );
        })}
        {!block.cards.length && <li className="deck-empty"><GraduationCap size={28} /><p>{$t("Il mazzo è vuoto. Aggiungi una carta, importala da Anki o Quizlet, oppure crea le carte dagli appunti: col lazo cerchia una parte della pagina e tocca “Flashcard”.")}</p></li>}
      </ul>

      {mode === 'review' && <Review block={block} onChange={onChange} onClose={() => setMode('none')} />}
      {quiz && <Quiz questions={quiz} block={block} ai={ai} onChange={onChange} onClose={() => setQuiz(null)} />}
      {(mode === 'add' || edit) && (
        <CardEditor title={edit ? $t("Modifica la carta") : $t("Nuova carta")} onClose={() => { setMode('none'); setEdit(null); }}
          initial={edit ? { kind: edit.kind, front: edit.front, back: edit.back, frontInk: edit.frontInk ?? [], backInk: edit.backInk ?? [], src: edit.src } : undefined}
          onSave={(d) => { saveEdit(d); setMode('none'); }} />
      )}
      {mode === 'quiz' && (
        <div className="sheet-backdrop" onPointerDown={() => setMode('none')}>
          <div className="sheet" onPointerDown={(e) => e.stopPropagation()}>
            <div className="sheet-head"><b>{$t("Quiz")}</b><button className="icon" onClick={() => setMode('none')} aria-label={$t("Chiudi")}><X size={20} /></button></div>
            <div className="opts">
              <button className="dlg-choice" onClick={() => void startQuiz(false)}><b><ListChecks size={16} /> {$t("Dalle carte")}</b><span>{$t("Domande a scelta multipla con le risposte delle tue carte. Subito, senza IA.")}</span></button>
              {ai && <button className="dlg-choice" onClick={() => void startQuiz(true)}><b><Sparkles size={16} /> {$t("Con l’IA")}</b><span>{$t("Domande nuove a scelta multipla e a risposta aperta, corrette con una spiegazione.")}</span></button>}
              {!ai && <p className="set-hint">{$t("Con l’intelligenza artificiale scaricata (Impostazioni → Intelligenza artificiale, sull’app Android) il quiz ha anche domande nuove e a risposta aperta, corrette con una spiegazione.")}</p>}
            </div>
          </div>
        </div>
      )}
      {mode === 'import' && (
        <div className="sheet-backdrop" onPointerDown={() => setMode('none')}>
          <div className="sheet" onPointerDown={(e) => e.stopPropagation()}>
            <div className="sheet-head"><b>{$t("Importa / esporta")}</b><button className="icon" onClick={() => setMode('none')} aria-label={$t("Chiudi")}><X size={20} /></button></div>
            <div className="opts">
              <p className="set-hint">{$t("Da Anki: File → Esporta → “Note in testo semplice”. Da Quizlet: Esporta, poi copia il testo. Una carta per riga: domanda e risposta separate da tabulazione, virgola o punto e virgola.")}</p>
              <button className="btn" onClick={() => fileIn.current?.click()}><Upload size={16} /> {$t("Importa un file (.txt, .csv, .tsv)")}</button>
              <textarea className="deck-paste" rows={5} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={$t("Oppure incolla qui le carte, una per riga")} aria-label={$t("Carte da incollare")} />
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
                toast($t("{0} carte aggiunte", [picked.list.filter((p) => p.on).length])); setPicked(null);
              }}><Check size={16} /> {$t("Aggiungi {0} carte", [picked.list.filter((p) => p.on).length])}</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

// ---------- review ----------
const ANSWER_LABEL: Record<Answer, () => string> = { 1: () => $t("Di nuovo"), 2: () => $t("Difficile"), 3: () => $t("Bene"), 4: () => $t("Facile") };

function Review({ block, onChange, onClose }: { block: CardsBlock; onChange: (b: CardsBlock) => void; onClose: () => void }) {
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
  const total = done + queue.length;
  return (
    <div className="study-screen" role="dialog" aria-label={$t("Ripasso")}>
      <header className="study-head">
        <button className="icon" onClick={onClose} aria-label={$t("Chiudi")}><X size={22} /></button>
        <div className="study-bar"><i style={{ width: `${total ? (done / total) * 100 : 100}%` }} /></div>
        <span className="muted small">{card ? `${done + 1} / ${total}` : ''}</span>
      </header>
      {card ? (
        <main className="study-main">
          <div key={card.id} className="study-card">
            <div className="sc-q" dangerouslySetInnerHTML={{ __html: rich(askText(card)) }} />
            {card.frontInk && <InkView strokes={card.frontInk} />}
            {shown && <div className="sc-back">
              <hr />
              {(card.kind === 'cloze' || card.back) && <div className="sc-a" dangerouslySetInnerHTML={{ __html: rich(answerText(card)) }} />}
              {card.backInk && <InkView strokes={card.backInk} />}
              {card.src && <button className="text-btn" onClick={() => { onClose(); openTarget(card.src!); }}><Link2 size={14} /> {$t("Vai alla fonte")}{card.src.label ? `: ${card.src.label}` : ''}</button>}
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
          <p>{$t("{0} carte ripassate. Le prossime arrivano quando stanno per sfuggirti.", [done])}</p>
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
    try { const r = await aiGrade(q.q, q.answer ?? '', text, currentLang()); setJudged(r); mark(r.score); } finally { setChecking(false); }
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
                <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} disabled={judged != null} placeholder={$t("Rispondi con parole tue")} aria-label={$t("La tua risposta")} />
                {!judged && <button className="btn" disabled={!text.trim() || checking} onClick={() => void check()}>{checking ? $t("Correggo…") : $t("Verifica")}</button>}
                {judged && <div className="quiz-judge">
                  {judged.score >= 0 && <p className={judged.score >= 0.6 ? 'ok' : 'ko'}><b>{judged.score >= 0.8 ? $t("Giusta") : judged.score >= 0.6 ? $t("Quasi giusta") : $t("Da rivedere")}</b> {judged.comment}</p>}
                  <p className="muted small">{$t("Risposta attesa:")} {q.answer}</p>
                  {judged.score < 0 && <div className="row"><span>{$t("Era giusta?")}</span><button className="btn" onClick={() => self(true)}>{$t("Sì")}</button><button className="btn" onClick={() => self(false)}>{$t("No")}</button></div>}
                </div>}
              </>
            )}
            {answered && srcCard?.src && <button className="text-btn" onClick={() => { onClose(); openTarget(srcCard.src!); }}><Link2 size={14} /> {$t("Rivedi negli appunti")}</button>}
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

export function newDeck(title = ''): Note {
  const now = Date.now();
  return { id: uid(), title, blocks: [{ id: uid(), type: 'cards', cards: [] }], tags: [], color: 'none', pinned: false, createdAt: now, updatedAt: now, deletedAt: null, dirty: 1 };
}
