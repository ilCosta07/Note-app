// The study assistant's panel (Gemma on the device), opened from anywhere with an 'ai-assist' event:
//  { mode: 'riassunto' | 'spiega' | 'traduci', text, note? } — about a selection, a page or a note;
//  { mode: 'ask' } — "Chiedi alle tue note", answered with the notes it comes from;
//  { mode: 'quiz', note } — questions and answers from a note, kept as flashcards.
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { toCard } from '../aigen';
const GenPanel = lazy(() => import('./GenPanel'));
import { Copy, GraduationCap, ListPlus, MessageCircleQuestion, Sparkles, X } from 'lucide-react';
import { gemmaReady, gemmaOnDevice, gemmaCancel } from '../gemma';
import { db } from '../db';
import { assistText, askNotes, noteText, quizFrom, sourceLabel, TRANSLATE_TO, type Assist, type Source } from '../aiassist';
import { notify } from '../dialogs';
import { $t } from '../i18n';

type Req = { mode: Assist; text: string; note?: string } | { mode: 'ask'; q?: string } | { mode: 'quiz'; note: string };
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
  const [gen, setGen] = useState<{ note: string; title: string; text: string } | null>(null);

  useEffect(() => {
    const f = async (e: Event) => {
      const d = (e as CustomEvent<Req>).detail;
      if (!(await gemmaReady())) {
        notify(gemmaOnDevice ? $t("Questa funzione usa l’intelligenza artificiale sul dispositivo: scaricala in Impostazioni → Funzioni → Intelligenza artificiale (una volta sola, poi funziona senza internet).") : $t("L’intelligenza artificiale funziona nell’app Android e nell’app per PC."));
        return;
      }
      setReq(d); setOut(''); setSources([]); setCards([]); setQ(d.mode === 'ask' ? d.q ?? '' : '');
      if (d.mode === 'riassunto' || d.mode === 'spiega' || d.mode === 'traduci') void run(d, to);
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

  const run = async (d: Req, lang: string) => {
    if (d.mode !== 'riassunto' && d.mode !== 'spiega' && d.mode !== 'traduci') return;
    const id = ++runId.current;
    setBusy(true); setOut('');
    try { const t = await assistText(d.mode, d.text, (x) => { if (runId.current === id) setOut(x); }, lang); if (runId.current === id) setOut(t); }
    catch (e) { if (runId.current === id) setOut($t("Non è riuscito: {0}", [e instanceof Error ? e.message : String(e)])); }
    finally { if (runId.current === id) setBusy(false); }
  };
  const ask = async () => {
    const question = q.trim();
    if (!question) return;
    const id = ++runId.current;
    setBusy(true); setOut(''); setSources([]);
    try {
      const r = await askNotes(question, (x) => { if (runId.current === id) setOut(x); });
      if (runId.current !== id) return;
      if (!r.sources.length) setOut($t("Nelle tue note non ho trovato niente su questo. Prova con altre parole."));
      else { setOut(r.answer); setSources(r.sources); }
    } catch (e) { setOut($t("Non è riuscito: {0}", [e instanceof Error ? e.message : String(e)])); }
    finally { if (runId.current === id) setBusy(false); }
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
  const withCites = (t: string) => t.split(/(\[\d+\])/).map((part, i) => {
    const m = /^\[(\d+)\]$/.exec(part), s = m && sources.find((x) => x.n === +m[1]);
    return s ? <button key={i} className="cite" onClick={() => openSource(s)} title={sourceLabel(s)}>{part}</button> : <span key={i}>{part}</span>;
  });
  const note = 'note' in req ? req.note : undefined;
  return (
    <div className="sheet-backdrop" onPointerDown={(e) => { e.stopPropagation(); close(); }}>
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
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={$t("Per esempio: cos’è la derivata di una funzione composta?")} aria-label={$t("Domanda")} />
            <button className="btn primary" disabled={busy || !q.trim()}>{$t("Chiedi")}</button>
          </form>
        )}
        {(out || busy) && <div className="assist-out" aria-live="polite">{out ? (sources.length ? withCites(out) : out) : <span className="muted">{$t("Sto pensando…")}</span>}</div>}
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
            {note && cards.length === 0 && <button className="btn" onClick={() => { dispatchEvent(new CustomEvent('append-text', { detail: { note, text: out } })); close(); }}><ListPlus size={16} /> {$t("Aggiungi alla nota")}</button>}
            <button className="btn" onClick={() => void navigator.clipboard?.writeText(cards.length ? cards.map((c) => `D: ${c.front}\nR: ${c.back}`).join('\n\n') : out)}><Copy size={16} /> {$t("Copia")}</button>
          </div>
        )}
        <p className="muted small">{$t("Fatto dall’intelligenza artificiale sul dispositivo: può sbagliare, controlla sempre.")}</p>
      </div>
    </div>
  );
}
