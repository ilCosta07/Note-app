// The study assistant's panel (Gemma on the device), opened from anywhere with an 'ai-assist' event:
//  { mode: 'riassunto' | 'spiega' | 'traduci', text, note? } — about a selection, a page or a note;
//  { mode: 'ask', q?, note? } — "Chiedi alle tue note", answered with the notes it comes from: which notes
//    (all, this note, the ones chosen or a folder) and how (short, precise, as a list, in depth) can be chosen;
//  { mode: 'quiz', note } — questions and answers from a note, kept as flashcards.
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { toCard } from '../aigen';
const GenPanel = lazy(() => import('./GenPanel'));
import { Volume2, Check, Copy, FolderOpen, GraduationCap, ListPlus, MessageCircleQuestion, RotateCcw, Sparkles, Square, X } from 'lucide-react';
import { gemmaReady, gemmaOnDevice, gemmaCancel, warmGemma } from '../gemma';
import { useGemmaStage } from './useGemmaStage';
import { db, scanNotes } from '../db';
import { getOrgs, pathOf, subtree } from '../orgs';
import { ASK_STYLES, assistText, askNotes, noteText, quizFrom, sourceLabel, TRANSLATE_TO, type AskStyle, type Assist, type Source } from '../aiassist';
import { notify } from '../dialogs';
import { canSpeak, speak } from '../speak';
import { $t } from '../i18n';
import { aiHtml, aiNoteHtml, aiPlain } from '../aimd';
import { TextIn } from './TextField';

type Req = { mode: Assist; text: string; note?: string } | { mode: 'ask'; q?: string; note?: string } | { mode: 'quiz'; note: string };
type Brief = { id: string; title: string; folder?: string; updatedAt: number };
const load = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v == null ? d : (JSON.parse(v) as T); } catch { return d; } };
const keep = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };
/** 1.9.05: the last answers (summary, explanation, translation) of this session: asked again for the same text,
 *  the panel shows them at once instead of starting over (e.g. after closing it by mistake). */
const answers = new Map<string, string>();
const keyOf = (d: { mode: string; text: string; note?: string }, lang: string) => {
  let h = 0;
  for (let i = 0; i < d.text.length; i++) h = (h * 31 + d.text.charCodeAt(i)) | 0;
  return `${d.mode}|${d.mode === 'traduci' ? lang : ''}|${d.note ?? ''}|${d.text.length}|${h}`;
};
const TITLES: Record<Req['mode'], string> = { riassunto: $t("Riassunto"), spiega: $t("Spiegazione"), traduci: $t("Traduzione"), ask: $t("Chiedi alle tue note"), quiz: $t("Quiz dalla nota") };

export default function AssistPanel() {
  const [req, setReq] = useState<Req | null>(null);
  const [out, setOut] = useState('');
  const [busy, setBusy] = useState(false);
  const [to, setTo] = useState(() => { try { return localStorage.getItem('translateTo') || 'inglese'; } catch { return 'inglese'; } });
  const [q, setQ] = useState('');
  const [sources, setSources] = useState<Source[]>([]);
  const [cards, setCards] = useState<{ front: string; back: string }[]>([]);
  const runId = useRef(0);
  // What the AI is doing while nothing is written yet (loading the model, reading), with the seconds waited.
  const stage = useGemmaStage();
  const [gen, setGen] = useState<{ note: string; title: string; text: string } | null>(null);
  // "Chiedi alle tue note": which notes (none chosen = all), how to answer, and whether the AI may add what it knows.
  const [only, setOnly] = useState<string[]>([]);
  const [style, setStyleS] = useState<AskStyle>(() => load<AskStyle>('askStyle', 'breve'));
  const [general, setGeneralS] = useState(() => load('askGeneral', false));
  const [picking, setPicking] = useState(false);
  const [status, setStatus] = useState('');
  const setStyle = (v: AskStyle) => { setStyleS(v); keep('askStyle', v); };
  const setGeneral = (v: boolean) => { setGeneralS(v); keep('askGeneral', v); };

  useEffect(() => {
    const f = async (e: Event) => {
      const d = (e as CustomEvent<Req>).detail;
      if (!(await gemmaReady())) {
        notify(gemmaOnDevice ? $t("Questa funzione usa l’intelligenza artificiale sul dispositivo: scaricala in Impostazioni → Funzioni → Intelligenza artificiale (una volta sola, poi funziona senza internet).") : $t("L’intelligenza artificiale funziona nell’app Android e nell’app per PC."));
        return;
      }
      warmGemma();
      setReq(d); setOut(''); setSources([]); setCards([]); setQ(d.mode === 'ask' ? d.q ?? '' : ''); setOnly([]); setPicking(false); setStatus('');
      if (d.mode === 'riassunto' || d.mode === 'spiega' || d.mode === 'traduci') {
        const had = answers.get(keyOf(d, to));
        if (had) setOut(had); else void run(d, to);
      }
      if (d.mode === 'quiz') {
        const n = await db.notes.get(d.note);
        const text = n ? noteText(n) : '';
        if (text.trim().length < 80) { setReq(null); notify($t("In questa nota c’è troppo poco testo per un quiz (la scrittura a mano viene letta dopo qualche secondo; le registrazioni servono trascritte).")); return; }
        setGen({ note: d.note, title: n?.title || $t("Nota"), text });
      }
    };
    addEventListener('ai-assist', f);
    return () => removeEventListener('ai-assist', f);
  }, [to]); // eslint-disable-line react-hooks/exhaustive-deps

  // Esc (PC) closes it: a tap outside no longer does once something is written.
  useEffect(() => {
    if (!req || gen) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.dlg-backdrop')) close(); };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (d: Req, lang: string) => {
    if (d.mode !== 'riassunto' && d.mode !== 'spiega' && d.mode !== 'traduci') return;
    const id = ++runId.current;
    const had = answers.get(keyOf(d, lang));
    if (had) { setBusy(false); setOut(had); return; }
    setBusy(true); setOut('');
    try {
      const t = await assistText(d.mode, d.text, (x) => { if (runId.current === id) setOut(x); }, lang);
      if (t.trim()) answers.set(keyOf(d, lang), t.trim());
      if (runId.current === id) setOut(t.trim() || $t("L’IA non ha scritto niente: riprova."));
    }
    catch (e) { if (runId.current === id) setOut($t("Non è riuscito: {0}", [e instanceof Error ? e.message : String(e)])); }
    finally { if (runId.current === id) setBusy(false); }
  };
  const ask = async () => {
    const question = q.trim();
    if (!question) return;
    const id = ++runId.current;
    setBusy(true); setOut(''); setSources([]); setPicking(false);
    try {
      const r = await askNotes(question, (x) => { if (runId.current === id) setOut(x); }, { notes: only, style, general, onStatus: (x) => { if (runId.current === id) setStatus(x); } });
      if (runId.current !== id) return;
      if (!r.sources.length && !r.answer) setOut(only.length ? $t("Nelle note scelte non ho trovato niente su questo. Prova con altre parole o scegli altre note.") : $t("Nelle tue note non ho trovato niente su questo. Prova con altre parole."));
      else { setOut(r.answer); setSources(r.sources); }
    } catch (e) { if (runId.current === id) setOut($t("Non è riuscito: {0}", [e instanceof Error ? e.message : String(e)])); }
    finally { if (runId.current === id) { setBusy(false); setStatus(''); } }
  };
  const quiz = async (noteId: string) => {
    const n = await db.notes.get(noteId);
    const text = n ? noteText(n) : '';
    if (text.trim().length < 80) { setOut($t("In questa nota c’è troppo poco testo per un quiz (la scrittura a mano viene letta dopo qualche secondo; le registrazioni servono trascritte).")); return; }
    const id = ++runId.current;
    setBusy(true);
    try { const c = await quizFrom(text, 6, (x) => { if (runId.current === id) setOut(x); }); if (runId.current === id) { setCards(c); if (!c.length) setOut($t("Non sono riuscito a preparare le domande: riprova.")); } }
    catch (e) { setOut($t("Non è riuscito: {0}", [e instanceof Error ? e.message : String(e)])); }
    finally { if (runId.current === id) setBusy(false); }
  };
  /** "Ferma": stops the answer being written, keeping what is there. */
  const stop = () => { if (gemmaOnDevice) void gemmaCancel(); runId.current++; setBusy(false); setStatus(''); };
  /** «Rifai»: the same request written again from the start. */
  const redo = () => { if (!req || (req.mode !== 'riassunto' && req.mode !== 'spiega' && req.mode !== 'traduci')) return; answers.delete(keyOf(req, to)); void run(req, to); };
  const close = () => {
    // Closing while Gemma is writing stops it: otherwise the next request would wait for an answer nobody reads.
    if (busy && gemmaOnDevice) void gemmaCancel();
    runId.current++; setReq(null); setBusy(false);
  };
  if (gen) return (
    <Suspense fallback={null}>
      <GenPanel title={$t("Quiz e flashcard: {0}", [gen.title])} material={gen.text} purpose="cards" onClose={() => { setGen(null); setReq(null); }}
        onCards={(items) => void import('./Deck').then(async (m) => { await m.addCardsTo(items.map(toCard), { note: gen.note, label: gen.title }, $t("Quiz: {0}", [gen.title])); setGen(null); setReq(null); })} />
    </Suspense>
  );
  if (!req) return null;
  const openSource = (s: Source) => {
    dispatchEvent(new CustomEvent('open-link', { detail: { note: s.note, ...(s.page ? { page: s.page } : {}) } }));
    if (s.rec) setTimeout(() => dispatchEvent(new CustomEvent('open-rec', { detail: { note: s.note, rec: s.rec!.id, t: s.rec!.t } })), 500);
    close();
  };
  // The answer with its [1], [2] as buttons that open the place they come from.
  // (1.9.05: written as Markdown by the AI, shown formatted without asterisks.)
  const escAttr = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const html = out ? aiHtml(out, sources.length ? (n) => { const s = sources.find((x) => x.n === n); return s ? `<button class="cite" data-cite="${n}" title="${escAttr(sourceLabel(s))}">[${n}]</button>` : null; } : undefined) : '';
  const onOut = (e: React.MouseEvent) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-cite]');
    const s = b && sources.find((x) => x.n === +b.dataset.cite!);
    if (s) openSource(s);
  };
  const plain = () => aiPlain(out.replace(/\[\d+\]/g, ''));
  const redoable = (req.mode === 'riassunto' || req.mode === 'spiega' || req.mode === 'traduci') && !busy && !!out;
  const note = 'note' in req ? req.note : undefined;
  return (
    // 1.9.05: a tap outside by mistake no longer throws away an answer being written or already written:
    // with something in the panel only «Chiudi» (X, Esc) closes it.
    <div className="sheet-backdrop" onPointerDown={(e) => { e.stopPropagation(); if (!busy && !out) close(); }}>
      <div className="sheet assist" role="dialog" aria-label={TITLES[req.mode]} onPointerDown={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="panel-head"><b>{req.mode === 'ask' ? <MessageCircleQuestion size={17} /> : req.mode === 'quiz' ? <GraduationCap size={17} /> : <Sparkles size={17} />} {TITLES[req.mode]}</b>
          <button className="icon small" onClick={close} aria-label={$t("Chiudi")}><X size={18} /></button></div>
        {req.mode === 'traduci' && (
          <div className="ink-row wrap">
            {TRANSLATE_TO.map((l) => <button key={l.id} className={to === l.id ? 'chip on' : 'chip'} onClick={() => { setTo(l.id); try { localStorage.setItem('translateTo', l.id); } catch { /* ignore */ } void run(req, l.id); }}>{l.label}</button>)}
          </div>
        )}
        {req.mode === 'ask' && (
          <form className="assist-ask" onSubmit={(e) => { e.preventDefault(); void ask(); }}>
            <TextIn autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={$t("Per esempio: cos’è la derivata di una funzione composta?")} aria-label={$t("Domanda")} />
            {/* Two different buttons (keys): one reused would turn into "Chiedi" during the click and ask again. */}
            {busy ? <button key="stop" type="button" className="btn" onClick={(e) => { e.preventDefault(); stop(); }}><Square size={14} /> {$t("Ferma")}</button> : <button key="ask" className="btn primary" disabled={!q.trim()}>{$t("Chiedi")}</button>}
          </form>
        )}
        {req.mode === 'ask' && !busy && (
          <AskOptions only={only} setOnly={setOnly} here={req.note} style={style} setStyle={setStyle} general={general} setGeneral={setGeneral} picking={picking} setPicking={setPicking} />
        )}
        {(out || busy) && (out
          ? <div className="assist-out ai-md" aria-live="polite" onClick={onOut} dangerouslySetInnerHTML={{ __html: html }} />
          : <div className="assist-out" aria-live="polite"><span className="muted">{status || stage || $t("Sto pensando…")}</span></div>)}
        {sources.length > 0 && !busy && (
          <div className="assist-src"><span className="muted small">{$t("Dalle tue note:")}</span>
            {sources.map((s) => <button key={s.n} className="chip" onClick={() => openSource(s)}>[{s.n}] {sourceLabel(s)}</button>)}
          </div>
        )}
        {cards.length > 0 && !busy && (
          <div className="assist-cards">
            {cards.map((c, i) => <details key={i}><summary>{c.front}</summary><p>{c.back}</p></details>)}
          </div>
        )}
        {!busy && out && (
          <div className="ink-row wrap">
            {cards.length > 0 && note && <button className="btn primary" onClick={() => void import('./Deck').then(async (m) => { const n = await db.notes.get(note); await m.addCardsTo(cards, { note, label: n?.title || $t("Nota") }, $t("Quiz: {0}", [n?.title || $t("Nota")])); })}><GraduationCap size={16} /> {$t("Tienile come flashcard")}</button>}
            {note && cards.length === 0 && <button className="btn" onClick={() => { dispatchEvent(new CustomEvent('append-text', { detail: { note, text: plain(), html: aiNoteHtml(out.replace(/\[\d+\]/g, '')) } })); close(); }}><ListPlus size={16} /> {$t("Aggiungi alla nota")}</button>}
            <button className="btn" onClick={() => void navigator.clipboard?.writeText(cards.length ? cards.map((c) => `D: ${c.front}\nR: ${c.back}`).join('\n\n') : plain())}><Copy size={16} /> {$t("Copia")}</button>
            {redoable && <button className="btn" onClick={redo} title={$t("Scrivi di nuovo da capo")}><RotateCcw size={16} /> {$t("Rifai")}</button>}
            {canSpeak() && !busy && <button className="btn" onClick={() => void speak(cards.length ? cards.map((c) => `${c.front}\n${c.back}`).join('\n\n') : plain(), { title: $t("Risposta dell’IA") })}><Volume2 size={16} /> {$t("Ascolta")}</button>}
          </div>
        )}
        <p className="muted small">{$t("Fatto dall’intelligenza artificiale sul dispositivo: può sbagliare, controlla sempre.")}</p>
      </div>
    </div>
  );
}

/** The options of "Chiedi alle tue note": the notes it reads (all, this one, chosen ones or a folder's),
 *  the kind of answer, and whether the AI may add what it knows (written apart). */
function AskOptions({ only, setOnly, here, style, setStyle, general, setGeneral, picking, setPicking }: {
  only: string[]; setOnly: (v: string[]) => void; here?: string; style: AskStyle; setStyle: (v: AskStyle) => void;
  general: boolean; setGeneral: (v: boolean) => void; picking: boolean; setPicking: (v: boolean) => void;
}) {
  const [notes, setNotes] = useState<Brief[]>([]);
  const [find, setFind] = useState('');
  useEffect(() => {
    let alive = true;
    // Only titles and folders: the notes are read one at a time and their pages are not kept.
    void scanNotes((n): Brief | null => (!n.deletedAt && !n.purged && !n.secure ? { id: n.id, title: n.title || $t("Senza titolo"), folder: n.folder, updatedAt: n.updatedAt } : null))
      .then((l) => { if (alive) setNotes(l.sort((a, b) => b.updatedAt - a.updatedAt)); });
    return () => { alive = false; };
  }, []);
  const byId = new Map(notes.map((n) => [n.id, n]));
  const isHere = !!here && only.length === 1 && only[0] === here;
  const toggle = (id: string) => setOnly(only.includes(id) ? only.filter((x) => x !== id) : [...only, id]);
  const folders = getOrgs().folders.filter((f) => notes.some((n) => n.folder && subtree(f.id).has(n.folder)));
  const inFolder = (fid: string) => { const t = subtree(fid); return notes.filter((n) => n.folder && t.has(n.folder)).map((n) => n.id); };
  const f = find.trim().toLowerCase();
  const shown = notes.filter((n) => !f || n.title.toLowerCase().includes(f)).slice(0, 60);
  return (
    <div className="ask-opts">
      <div className="ask-row"><span className="muted small">{$t("Fonti")}</span>
        <div className="ink-row wrap">
          <button className={!only.length ? 'chip on' : 'chip'} onClick={() => { setOnly([]); setPicking(false); }}>{$t("Tutte le note")}</button>
          {here && byId.has(here) && <button className={isHere ? 'chip on' : 'chip'} onClick={() => { setOnly([here]); setPicking(false); }}>{$t("Questa nota")}</button>}
          <button className={only.length && !isHere ? 'chip on' : 'chip'} onClick={() => setPicking(!picking)} aria-expanded={picking}>
            {only.length && !isHere ? $t("Note scelte: {0}", [only.length]) : $t("Scegli le note…")}</button>
        </div>
      </div>
      {only.length > 0 && !isHere && !picking && (
        <div className="ink-row wrap">{only.map((id) => <button key={id} className="chip" onClick={() => toggle(id)} title={$t("Togli")}>{byId.get(id)?.title ?? '…'} <X size={12} /></button>)}</div>
      )}
      {picking && (
        <div className="ask-pick">
          <TextIn type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder={$t("Cerca una nota")} aria-label={$t("Cerca una nota")} />
          {folders.length > 0 && !f && (
            <div className="ink-row wrap">{folders.map((fo) => {
              const ids = inFolder(fo.id), all = ids.length > 0 && ids.every((id) => only.includes(id));
              return <button key={fo.id} className={all ? 'chip on' : 'chip'} onClick={() => setOnly(all ? only.filter((x) => !ids.includes(x)) : [...new Set([...only, ...ids])])}>
                <FolderOpen size={13} /> {pathOf(fo.id).map((x) => x.name).join(' / ')} ({ids.length})</button>;
            })}</div>
          )}
          <div className="ask-list" role="list">
            {shown.map((n) => (
              <button key={n.id} role="listitem" className={only.includes(n.id) ? 'ask-note on' : 'ask-note'} onClick={() => toggle(n.id)} aria-pressed={only.includes(n.id)}>
                <span className="ask-box">{only.includes(n.id) && <Check size={13} />}</span>{n.title}
              </button>
            ))}
            {!shown.length && <p className="muted small">{$t("Nessuna nota con questo nome.")}</p>}
          </div>
          <div className="ink-row"><button className="btn primary" onClick={() => setPicking(false)}>{$t("Fatto")}</button>{only.length > 0 && <button className="btn" onClick={() => setOnly([])}>{$t("Togli tutte")}</button>}</div>
        </div>
      )}
      <div className="ask-row"><span className="muted small">{$t("Risposta")}</span>
        <div className="seg mini" role="group" aria-label={$t("Tipo di risposta")}>
          {ASK_STYLES.map((s) => <button key={s.id} className={style === s.id ? 'on' : ''} onClick={() => setStyle(s.id)} title={s.hint}>{s.label}</button>)}
        </div>
      </div>
      <p className="muted small ask-hint">{ASK_STYLES.find((s) => s.id === style)?.hint}</p>
      <label className="check-opt"><input type="checkbox" checked={general} onChange={(e) => setGeneral(e.target.checked)} />{$t("Se negli appunti manca qualcosa, completa con quello che sa l’IA (scritto a parte)")}</label>
    </div>
  );
}
