// The recorder bar (while recording) and the player of the note's recordings.
// Recording: "● 03:12", pause/resume, stop. The audio is attached to the note; what was written meanwhile
// remembers when (tap it to hear that moment). Player: play/pause, jump ±10 s, speed, and
// "Ripercorri la scrittura": the writing appears moment by moment, what was not written yet stays faded.
import { useEffect, useRef, useState } from 'react';
import { Mic, Pause, Play, Square, X, RotateCcw, RotateCw, PenLine, Crosshair, Trash2, FileText, Copy, RefreshCw, Sparkles, Check, AudioLines, ListPlus, Bookmark, BookmarkPlus, Pencil, GripVertical, ScrollText, Layers } from 'lucide-react';
import { gemmaOnDevice, gemmaReady } from '../gemma';
import { cancelTranscription, engine as sttEngine, getWords, jobEta, modelReady, segAt, setWords, transcribeLater, useTranscribeJob } from '../transcribe';
import { addMark, fmtTime, micLevel, onClock, pauseRecording, play, rec, recElapsed, resumeRecording, setClock, startRecording, stopAndSave, useRecorder, type Recording } from '../recorder';
import { addFile, getFile } from '../files';
import { ask, notify, confirmAsk, toast, toastUndo } from '../dialogs';
import { $t } from '../i18n';
import { aiHtml, aiNoteHtml, aiPlain } from '../aimd';
import { useLiveText } from '../livestt';
import { Slider } from './Slider';

export function RecBar() {
  const r = useRecorder();
  const [, tick] = useState(0);
  useEffect(() => {
    if (r.state === 'idle') return;
    const t = window.setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [r.state]);
  // It can be moved anywhere like the pen case (drag the handle); it stays horizontal and always the same width.
  const [at, setAt] = useState<{ x: number; y: number } | null>(() => { try { return JSON.parse(localStorage.getItem('recBarAt') || 'null'); } catch { return null; } });
  const bar = useRef<HTMLDivElement>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const clampAt = (x: number, y: number) => {
    const el = bar.current, w = el?.offsetWidth ?? 300, h = el?.offsetHeight ?? 44;
    return { x: Math.round(Math.min(Math.max(4, x), innerWidth - w - 4)), y: Math.round(Math.min(Math.max(4, y), innerHeight - h - 4)) };
  };
  useEffect(() => { const f = () => setAt((a) => (a ? clampAt(a.x, a.y) : a)); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  if (r.state === 'idle') return null;
  const grip = {
    onPointerDown: (e: React.PointerEvent) => { const b = bar.current!.getBoundingClientRect(); drag.current = { dx: e.clientX - b.left, dy: e.clientY - b.top }; try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } e.preventDefault(); },
    onPointerMove: (e: React.PointerEvent) => { const d = drag.current; if (d) setAt(clampAt(e.clientX - d.dx, e.clientY - d.dy)); },
    onPointerUp: () => { if (!drag.current) return; drag.current = null; setAt((a) => { try { localStorage.setItem('recBarAt', JSON.stringify(a)); } catch { /* ignore */ } return a; }); },
    onDoubleClick: () => { setAt(null); try { localStorage.removeItem('recBarAt'); } catch { /* ignore */ } },
  };
  return (
    <div ref={bar} className={at ? 'rec-bar moved' : 'rec-bar'} role="status" style={at ? { left: at.x, top: at.y } : undefined}>
      <span className="rec-grip" {...grip} aria-label={$t("Sposta il registratore (doppio tocco: torna al centro)")} title={$t("Trascina per spostare; doppio tocco per rimetterlo al centro")}><GripVertical size={16} /></span>
      <span className={`rec-dot${r.state === 'paused' ? ' paused' : ''}`} />
      {r.state === 'recording' && <MicMeter />}
      <span className="rec-time">{fmtTime(recElapsed())}</span>
      {r.state === 'recording'
        ? <button className="icon" onClick={pauseRecording} aria-label={$t("Pausa")} title={$t("Pausa")}><Pause size={18} /></button>
        : <button className="icon" onClick={resumeRecording} aria-label={$t("Riprendi")} title={$t("Riprendi")}><Mic size={18} /></button>}
      {r.state === 'recording' && <button className="icon rec-mark" onClick={() => { const t = addMark(); if (t != null) toast($t("Segnalibro a {0}", [fmtTime(t)])); }} aria-label={$t("Segna questo momento")} title={$t("Segna questo momento (lo ritrovi nel lettore)")}><BookmarkPlus size={17} />{rec.marks.length > 0 && <small>{rec.marks.length}</small>}</button>}
      <button className="icon" onClick={() => void stopAndSave()} aria-label={$t("Ferma e salva")} title={$t("Ferma e salva")}><Square size={16} /></button>
      <LiveLine />
    </div>
  );
}

/** How loud the microphone hears now: five small bars (a far voice should light at least two). Drawn without
 *  React re-rendering the bar, a few times a second. */
function MicMeter() {
  const el = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const t = window.setInterval(() => {
      const e = el.current; if (!e) return;
      const db = 20 * Math.log10(micLevel() + 1e-9);
      const on = Math.max(0, Math.min(5, Math.round((db + 62) / 9)));
      e.dataset.level = String(Math.round(db));
      e.style.setProperty('--on', String(on));
      e.childNodes.forEach((c, i) => (c as HTMLElement).classList.toggle('on', i < on));
    }, 150);
    return () => clearInterval(t);
  }, []);
  return <span ref={el} className="rec-meter" aria-hidden="true" title={$t("Quanto forte sente il microfono")}>{[0, 1, 2, 3, 4].map((i) => <i key={i} />)}</span>;
}

/** The live transcription under the recording bar: the last thing said (tap for more lines). */
function LiveLine() {
  const live = useLiveText();
  const [open, setOpen] = useState(false);
  if (!live.on) return null;
  const segs = live.segs, tail = live.tail;
  const shown = open ? segs.slice(-8) : [];
  const empty = !segs.length && !tail.length;
  // Closed: one line of fixed width with the end of what was just said (the start is cut, not the bar widened).
  const recent = [...segs.slice(-2), ...tail].map((x) => x.text.trim()).join(' ');
  const line = recent.length > 70 ? '…' + recent.slice(-70).replace(/^\S*\s/, '') : recent;
  return (
    <button className={open ? 'rec-live open' : 'rec-live'} onClick={() => setOpen(!open)} aria-expanded={open} title={$t("Trascrizione dal vivo (tocca per vederne di più)")}>
      {empty ? <span className="muted">{live.working ? $t("Ascolto…") : $t("Il testo compare qui mentre parli")}</span> : <>
        {open ? <>
          {shown.map((s, i) => <span key={i}>{s.text}</span>)}
          {tail.length > 0 && <span className="live-tail">{tail.map((s) => s.text).join(' ')}</span>}
        </> : <span className="live-line"><bdi>{line.replace(/^…/, '')}</bdi></span>}
      </>}
    </button>
  );
}

/** Starts recording for this note when the toolbar asks ('rec-start'). */
export function useRecStart(noteId: string) {
  useEffect(() => {
    if (!noteId) return;
    const f = async () => {
      if (rec.state !== 'idle') return;
      try { await startRecording(noteId); }
      catch { notify($t("Non riesco a usare il microfono. Controlla il permesso nelle impostazioni del dispositivo.")); }
    };
    addEventListener('rec-start', f);
    return () => removeEventListener('rec-start', f);
  }, [noteId]);
}

const SPEEDS = [1, 1.25, 1.5, 2, 0.75];

export function Player({ recs, noteId, noteTitle, onDelete, onSummary, onUpdate, onClose }: { recs: Recording[]; noteId: string; noteTitle: string; onDelete: (id: string) => void; onSummary: (id: string, text: string) => void; onUpdate?: (r: Recording) => void; onClose: () => void }) {
  const [cur, setCur] = useState(() => recs.find((r) => r.id === play.rec) ?? recs[recs.length - 1]);
  const audio = useRef<HTMLAudioElement | null>(null);
  const [, tick] = useState(0);
  const [speed, setSpeed] = useState(1);
  const pendingSeek = useRef<number | null>(null);
  const [showText, setShowText] = useState(() => { try { return localStorage.getItem('recShowText') !== '0'; } catch { return true; } });
  const toggleText = () => setShowText((v) => { try { localStorage.setItem('recShowText', v ? '0' : '1'); } catch { /* ignore */ } return !v; });
  const textBox = useRef<HTMLDivElement>(null);
  const [sum, setSum] = useState<{ id: string; p: number } | null>(null);
  const [showSum, setShowSum] = useState(false);
  const curNow = recs.find((r) => r.id === cur?.id) ?? cur;
  const playedFile = curNow ? (curNow.useClean && curNow.clean ? curNow.clean : curNow.file) : '';
  // "Voce più chiara": made once (a cleaned copy is kept), then switched on and off; the original is never changed.
  const [cleaning, setCleaning] = useState<number | null>(null);
  const toggleClean = async () => {
    const r = curNow;
    if (!r || !onUpdate || cleaning !== null) return;
    if (r.useClean) { onUpdate({ ...r, useClean: false }); toast($t("Audio originale")); return; }
    if (r.clean) { onUpdate({ ...r, useClean: true }); return; }
    const b = await getFile(r.file);
    if (!b) { notify($t("Audio non trovato su questo dispositivo.")); return; }
    setCleaning(0);
    try {
      const { cleanRecording } = await import('../voicefilter');
      const out = await cleanRecording(b, (p) => setCleaning(p));
      const hash = await addFile(out, 'audio/wav');
      onUpdate({ ...r, clean: hash, useClean: true });
      toastUndo($t("Voce più chiara: rumore di fondo attenuato"), () => onUpdate({ ...r, clean: hash, useClean: false }));
    } catch (e) { notify($t("Non sono riuscito a pulire l’audio: {0}", [e instanceof Error ? e.message : String(e)])); }
    finally { setCleaning(null); }
  };
  useEffect(() => onClock(() => tick((n) => n + 1)), []);

  // Load the chosen recording.
  useEffect(() => {
    if (!cur) return;
    let url = '';
    let alive = true;
    const a = new Audio();
    a.preload = 'auto';
    audio.current = a;
    setClock({ rec: cur.id, t: 0, playing: false });
    const now = recs.find((r) => r.id === cur.id) ?? cur;
    getFile(now.useClean && now.clean ? now.clean : now.file).then((b) => {
      if (!alive || !b) { if (alive && !b) notify($t("Audio non trovato su questo dispositivo.")); return; }
      url = URL.createObjectURL(b);
      a.src = url;
      a.playbackRate = speed;
      if (pendingSeek.current != null) { a.currentTime = pendingSeek.current / 1000; pendingSeek.current = null; }
    });
    let raf = 0;
    const loop = () => { setClock({ t: a.currentTime * 1000 }); if (!a.paused) raf = requestAnimationFrame(loop); };
    a.onplay = () => { setClock({ playing: true }); raf = requestAnimationFrame(loop); };
    a.onpause = () => { cancelAnimationFrame(raf); setClock({ playing: false, t: a.currentTime * 1000 }); };
    a.onseeked = () => setClock({ t: a.currentTime * 1000 });
    a.onended = () => setClock({ playing: false });
    return () => { alive = false; cancelAnimationFrame(raf); a.pause(); a.src = ''; if (url) URL.revokeObjectURL(url); };
  }, [cur?.id, playedFile]);

  // Closing the player: the writing goes back to normal.
  useEffect(() => () => setClock({ rec: '', t: 0, playing: false, replay: false }), []);

  // Tap on the writing → jump there (and play).
  useEffect(() => {
    const f = (e: Event) => {
      const d = (e as CustomEvent<{ rec: string; t: number }>).detail;
      const r = recs.find((x) => x.id === d.rec);
      if (!r) return;
      if (r.id !== cur?.id) { pendingSeek.current = d.t; setCur(r); return; }
      const a = audio.current;
      if (!a) return;
      a.currentTime = d.t / 1000;
      setClock({ t: d.t });
      void a.play().catch(() => {});
    };
    addEventListener('rec-seek', f);
    return () => removeEventListener('rec-seek', f);
  }, [recs, cur?.id]);

  const live = recs.find((r) => r.id === cur?.id) ?? cur;
  const job = useTranscribeJob(live?.id);
  const segs = live?.transcript ?? (job?.segs.length ? job.segs : undefined);
  const curSeg = segs ? segAt(segs, play.t) : -1;
  useEffect(() => {
    if (!play.playing || curSeg < 0) return;
    const el = textBox.current?.querySelector(`[data-i="${curSeg}"]`) as HTMLElement | null;
    if (el && textBox.current) textBox.current.scrollTo({ top: el.offsetTop - textBox.current.clientHeight / 3, behavior: 'smooth' });
  }, [curSeg]);
  const startText = async () => {
    if (!live) return;
    if (!(await modelReady())) { notify($t("Per trascrivere serve il modello sul dispositivo: scaricalo in Impostazioni > Funzioni > Trascrizione (una volta sola, poi funziona senza internet).")); return; }
    // The clearer voice, when chosen, is also easier to transcribe.
    const f = live.useClean && live.clean ? live.clean : live.file;
    const b = await getFile(f);
    if (b) transcribeLater({ recId: live.id, noteId, blob: b, prompt: noteTitle, file: f });
  };
  const makeSummary = async () => {
    if (!live || !segs) return;
    if (!(await gemmaReady())) { notify($t("Il riassunto usa l’intelligenza artificiale sul dispositivo: scaricala in Impostazioni > Funzioni > Intelligenza artificiale.")); return; }
    // 1.9.07: a recording with (almost) no words is not summarised: the AI built key points on a single invented sentence.
    const words = segs.map((x) => x.text).join(' ').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
    if (words < 25) { notify($t("In questa registrazione ho sentito troppo poche parole per fare un riassunto.")); return; }
    const recId = live.id;
    setSum({ id: recId, p: 0 });
    try {
      const { summarizeLesson } = await import('../lessonsummary');
      const text = await summarizeLesson(segs, noteTitle, (p) => setSum({ id: recId, p }));
      onSummary(recId, text);
      setShowSum(true);
    } catch (e) { notify($t("Riassunto non riuscito: {0}", [e instanceof Error ? e.message : String(e)])); }
    finally { setSum(null); }
  };
  // Correcting the text by hand: tap a sentence to fix it. The words corrected are remembered as the model's
  // vocabulary (Impostazioni → Funzioni → Trascrizione → Parole difficili), so the next transcriptions get them right.
  const [fixing, setFixing] = useState(false);
  const fixSeg = async (i: number) => {
    if (!live || !segs || !onUpdate) return;
    const old = segs[i];
    const t = await ask($t("Correggi la frase ({0})", [fmtTime(old.t0)]), old.text.trim());
    if (t === null || t.trim() === old.text.trim()) return;
    const next = segs.map((x, j) => (j === i ? { ...x, text: t.trim() } : x));
    onUpdate({ ...live, transcript: next, liveText: undefined });
    const learnt = learnWords(old.text, t);
    if (learnt.length) toast($t("Imparate per le prossime trascrizioni: {0}", [learnt.join(', ')]));
  };
  const seekText = (t: number) => { const el = audio.current; if (!el) return; el.currentTime = t / 1000; setClock({ t }); void el.play().catch(() => {}); };
  if (!cur) return null;
  const a = audio.current;
  const dur = a && isFinite(a.duration) && a.duration > 0 ? a.duration * 1000 : cur.dur;
  const jump = (ms: number) => { if (a) a.currentTime = Math.max(0, Math.min(dur / 1000, a.currentTime + ms / 1000)); };
  return (
    <div className="rec-player">
      {live?.title && <p className="rp-title">{live.title}</p>}
      <div className="rp-row">
        <button className="icon" onClick={() => jump(-10000)} aria-label={$t("Indietro di 10 secondi")}><RotateCcw size={18} /></button>
        <button className="icon rp-play" onClick={() => { if (!a) return; if (a.paused) void a.play().catch(() => {}); else a.pause(); }} aria-label={play.playing ? $t("Pausa") : $t("Riproduci")}>
          {play.playing ? <Pause size={20} /> : <Play size={20} />}
        </button>
        <button className="icon" onClick={() => jump(10000)} aria-label={$t("Avanti di 10 secondi")}><RotateCw size={18} /></button>
        <span className="rp-time">{fmtTime(play.t)} / {fmtTime(dur)}</span>
        <button className="chip" onClick={() => { const s = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]; setSpeed(s); if (a) a.playbackRate = s; }} title={$t("Velocità")}>{String(speed).replace('.', ',')}×</button>
        <button className="icon" onClick={onClose} aria-label={$t("Chiudi")}><X size={18} /></button>
      </div>
      <div className="rp-seekbox">
        <Slider className="rp-seek" noInput noSteps label={$t("Posizione")} min={0} max={Math.max(1, Math.round(dur))} step={100} value={Math.min(play.t, dur)}
          onChange={(t) => { if (a) a.currentTime = t / 1000; setClock({ t }); }} />
        {(live?.marks ?? []).map((m, i) => <i key={i} className="rp-tick" style={{ left: `calc(11px + ${m.t / Math.max(1, dur)} * (100% - 22px))` }} />)}
      </div>
      {(live?.marks?.length ?? 0) > 0 && (
        <div className="rp-marks">
          {live!.marks!.map((m, i) => (
            <span key={i} className="rp-mark">
              <button className="chip" onClick={() => { if (a) a.currentTime = m.t / 1000; setClock({ t: m.t }); }} title={$t("Vai a questo segnalibro")}><Bookmark size={13} /> {fmtTime(m.t)}{m.label ? ` · ${m.label}` : ''}</button>
              {onUpdate && <button className="icon small" aria-label={$t("Rinomina il segnalibro")} onClick={async () => { const l = await ask($t("Nome del segnalibro"), m.label ?? ''); if (l !== null) onUpdate({ ...live!, marks: live!.marks!.map((x, j) => (j === i ? { ...x, label: l.trim() || undefined } : x)) }); }}><Pencil size={12} /></button>}
            </span>
          ))}
        </div>
      )}
      <div className="rp-row">
        <button className={`chip${play.replay ? ' on' : ''}`} onClick={() => setClock({ replay: !play.replay })} title={$t("La scrittura appare man mano, come quando l’hai scritta")}><PenLine size={15} /> {$t("Ripercorri la scrittura")}</button>
        <button className={`chip${play.follow ? ' on' : ''}`} onClick={() => setClock({ follow: !play.follow })} title={$t("La pagina segue quello che stavi scrivendo")}><Crosshair size={15} /> {$t("Segui")}</button>
        {onUpdate && <button className={`chip${curNow?.useClean ? ' on' : ''}`} disabled={cleaning !== null} aria-pressed={!!curNow?.useClean} onClick={() => void toggleClean()}
          title={$t("Attenua il rumore di fondo e rende la voce più chiara (l’audio originale resta: toccalo di nuovo per tornare com’era)")}>
          <AudioLines size={15} /> {cleaning !== null ? $t("Pulisco… {0}%", [Math.round(cleaning * 100)]) : $t("Voce più chiara")}</button>}
        {recs.length > 1 && (
          <select value={cur.id} onChange={(e) => setCur(recs.find((r) => r.id === e.target.value)!)} aria-label={$t("Registrazione")}>
            {recs.map((r, i) => <option key={r.id} value={r.id}>{r.title || $t("Registrazione {0}", [i + 1])} · {fmtTime(r.dur)}</option>)}
          </select>
        )}
        {onUpdate && <button className="icon" title={$t("Dai un nome alla registrazione")} aria-label={$t("Rinomina la registrazione")} onClick={async () => { const t = await ask($t("Nome della registrazione"), live?.title ?? ''); if (t !== null && live) onUpdate({ ...live, title: t.trim() || undefined }); }}><Pencil size={16} /></button>}
        {onUpdate && live && <button className="icon" title={$t("Aggiungi un segnalibro in questo punto")} aria-label={$t("Aggiungi un segnalibro")} onClick={() => onUpdate({ ...live, marks: [...(live.marks ?? []), { t: Math.round(play.t) }].sort((x, y) => x.t - y.t) })}><BookmarkPlus size={16} /></button>}
        <button className="icon" onClick={async () => { if (await confirmAsk($t("Eliminare questa registrazione? La scrittura resta."))) { onDelete(cur.id); } }} aria-label={$t("Elimina registrazione")}><Trash2 size={16} /></button>
      </div>
      {sttEngine && (
        <div className="rp-row">
          {segs && <button className={`chip${showText ? ' on' : ''}`} onClick={toggleText}><FileText size={15} /> {$t("Testo")}</button>}
          {job && job.phase !== 'done' && job.phase !== 'error' && (
            <>
              <span className="rp-job">{job.phase === 'upload' ? $t("Preparo l’audio…") : job.phase === 'decode' ? $t("Leggo l’audio… {0}%", [Math.round(job.p * 100)]) : $t("Trascrivo… {0}%", [Math.round(job.p * 100)]) + (jobEta(job) ? ' · ' + jobEta(job) : '')}</span>
              <button className="chip" onClick={() => void cancelTranscription(live?.id)}>{$t("Interrompi")}</button>
            </>
          )}
          {job?.phase === 'error' && <span className="rp-job err">{job.error}</span>}
          {!segs && !job && <button className="chip" onClick={() => void startText()}><FileText size={15} /> {$t("Trascrivi")}</button>}
          {segs && !job && (
            <>
              {onUpdate && showText && <button className={`chip${fixing ? ' on' : ''}`} onClick={() => setFixing((v) => !v)} title={$t("Tocca una frase per correggerla; le parole corrette aiutano le prossime trascrizioni")}>{fixing ? <Check size={15} /> : <Pencil size={15} />} {fixing ? $t("Fine") : $t("Correggi")}</button>}
              <button className="icon" title={$t("Copia il testo")} aria-label={$t("Copia il testo")} onClick={() => { void navigator.clipboard?.writeText(segs.map((x) => x.text).join(' ')); }}><Copy size={16} /></button>
              {gemmaOnDevice && !live?.summary && <button className="chip" disabled={!!sum} onClick={() => void makeSummary()}><ScrollText size={15} /> {sum ? $t("Riassumo… {0}%", [Math.round(sum.p * 100)]) : $t("Riassunto")}</button>}
              {live?.summary && <button className={`chip${showSum ? ' on' : ''}`} onClick={() => setShowSum((v) => !v)}><ScrollText size={15} /> {$t("Riassunto")}</button>}
              {showText && <button className="chip" title={$t("La frase che stai ascoltando (o quella toccata) diventa la risposta di una flashcard")} onClick={async () => {
                const i = Math.max(0, curSeg), x = segs[i];
                if (!x) return;
                const { newCardFrom } = await import('./Deck');
                newCardFrom({ kind: 'basic', back: [x.text, segs[i + 1]?.text].filter(Boolean).join(' '), src: { note: noteId, rec: cur.id, t: x.t0, label: `${cur.title || $t("Registrazione")} · ${fmtTime(x.t0)}` } });
              }}><Layers size={15} /> {$t("Flashcard")}</button>}
              <button className="icon" title={$t("Trascrivi di nuovo")} aria-label={$t("Trascrivi di nuovo")} onClick={() => void startText()}><RefreshCw size={16} /></button>
            </>
          )}
        </div>
      )}
      {live?.summary && showSum && (
        <div className="rp-text rp-sum">
          <SummaryText text={live.summary} onTime={seekText} />
          {definitions(live.summary).length > 0 && <button className="chip" onClick={() => void import('./Deck').then((m) => m.addCardsTo(definitions(live.summary!), { note: noteId, rec: live.id, label: noteTitle }, noteTitle))}><Layers size={15} /> {$t("Fai le flashcard dei concetti ({0})", [definitions(live.summary).length])}</button>}
          <button className="chip" onClick={() => dispatchEvent(new CustomEvent('append-text', { detail: { note: noteId, text: aiPlain(live.summary!), html: aiNoteHtml(live.summary!) } }))}><ListPlus size={15} /> {$t("Aggiungi alla nota")}</button>
        </div>
      )}
      {segs && showText && (
        <div className={fixing ? 'rp-text fixing' : 'rp-text'} ref={textBox}>
          {fixing && <p className="rp-fixhint">{$t("Tocca una frase per correggerla.")}</p>}
          {segs.map((x, i) => (
            <span key={i} data-i={i} className={i === curSeg ? 'now' : x.t0 > play.t && play.replay ? 'later' : ''} onClick={() => (fixing ? void fixSeg(i) : seekText(x.t0))}>
              <small>{fmtTime(x.t0)}</small> {x.text}{' '}
            </span>
          ))}
        </div>
      )}
      <p className="rp-hint">{$t("Tocca con il dito quello che hai scritto per sentire quel momento.")}</p>
    </div>
  );
}

/** The lesson summary with its times ("12:05", "1:02:30") as buttons that play the audio from there. */
function SummaryText({ text, onTime }: { text: string; onTime: (ms: number) => void }) {
  const ms = (t: string) => t.split(':').map(Number).reduce((a, v) => a * 60 + v, 0) * 1000;
  // 1.9.05: shown formatted (titles, points, bold) instead of the AI's Markdown with asterisks and hashes.
  const html = aiHtml(text).replace(/(^|[^\d:])(\d{1,2}:\d{2}(?::\d{2})?)(?![\d:])/g, (_, a, t) => `${a}<button class="sum-time" data-t="${t}" title="${$t("Ascolta da qui")}">${t}</button>`);
  return <div className="ai-md" onClick={(e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-t]'); if (b) onTime(ms(b.dataset.t!)); }} dangerouslySetInnerHTML={{ __html: html }} />;
}
/** "**termine**: spiegazione" lines of the "Concetti e definizioni" part, as question and answer. */
function definitions(md: string): { front: string; back: string }[] {
  const sec = md.split(/^## /m).find((x) => /^Concetti/i.test(x));
  if (!sec) return [];
  return sec.split('\n').map((l) => /^\s*[-*]?\s*\*\*(.+?)\*\*\s*[:–—-]\s*(.+)$/.exec(l)).filter((m): m is RegExpExecArray => !!m).map((m) => ({ front: m[1].trim(), back: m[2].trim() }));
}

/**
 * The words a correction added (new or changed spelling), added to the transcription vocabulary: names, technical
 * terms, words the model misheard. Short common words are left out. Returns the words learnt.
 */
export function learnWords(before: string, after: string): string[] {
  const words = (t: string) => t.split(/[^\p{L}\p{N}'’-]+/u).filter(Boolean);
  const had = new Set(words(before).map((w) => w.toLowerCase()));
  const known = new Set(getWords().split(/[,;\n]+/).map((w) => w.trim().toLowerCase()).filter(Boolean));
  // Names (capital letter, not at the start of the sentence), long words and words with digits.
  const fresh = [...new Set(words(after).filter((w, i) => (w.length >= 5 || (i > 0 && /^\p{Lu}/u.test(w)) || /\d/.test(w)) && !had.has(w.toLowerCase()) && !known.has(w.toLowerCase())))];
  if (fresh.length) {
    // The vocabulary is a prompt for the model: kept short (the last ~60 words).
    const all = [...getWords().split(/[,;\n]+/).map((w) => w.trim()).filter(Boolean), ...fresh].slice(-60);
    setWords(all.join(', '));
  }
  return fresh;
}
