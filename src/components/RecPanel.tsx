// The recorder bar (while recording) and the player of the note's recordings.
// Recording: "● 03:12", pause/resume, stop. The audio is attached to the note; what was written meanwhile
// remembers when (tap it to hear that moment). Player: play/pause, jump ±10 s, speed, and
// "Ripercorri la scrittura": the writing appears moment by moment, what was not written yet stays faded.
import { useEffect, useRef, useState } from 'react';
import { Mic, Pause, Play, Square, X, RotateCcw, RotateCw, PenLine, Crosshair, Trash2, FileText, Copy, RefreshCw, Sparkles, ListPlus, GraduationCap } from 'lucide-react';
import { gemmaOnDevice, gemmaReady } from '../gemma';
import { cancelTranscription, engine as sttEngine, modelReady, segAt, transcribeLater, useTranscribeJob } from '../transcribe';
import { fmtTime, onClock, pauseRecording, play, rec, recElapsed, resumeRecording, setClock, startRecording, stopAndSave, useRecorder, type Recording } from '../recorder';
import { getFile } from '../files';
import { notify, confirmAsk } from '../dialogs';
import { $t } from '../i18n';

export function RecBar() {
  const r = useRecorder();
  const [, tick] = useState(0);
  useEffect(() => {
    if (r.state === 'idle') return;
    const t = window.setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [r.state]);
  if (r.state === 'idle') return null;
  return (
    <div className="rec-bar" role="status">
      <span className={`rec-dot${r.state === 'paused' ? ' paused' : ''}`} />
      <span className="rec-time">{fmtTime(recElapsed())}</span>
      {r.state === 'recording'
        ? <button className="icon" onClick={pauseRecording} aria-label={$t("Pausa")} title={$t("Pausa")}><Pause size={18} /></button>
        : <button className="icon" onClick={resumeRecording} aria-label={$t("Riprendi")} title={$t("Riprendi")}><Mic size={18} /></button>}
      <button className="icon" onClick={() => void stopAndSave()} aria-label={$t("Ferma e salva")} title={$t("Ferma e salva")}><Square size={16} /></button>
    </div>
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

export function Player({ recs, noteId, noteTitle, onDelete, onSummary, onClose }: { recs: Recording[]; noteId: string; noteTitle: string; onDelete: (id: string) => void; onSummary: (id: string, text: string) => void; onClose: () => void }) {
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
    getFile(cur.file).then((b) => {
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
  }, [cur?.id]);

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
    if (!(await modelReady())) { notify($t("Per trascrivere serve il modello sul dispositivo: scaricalo in Impostazioni → Trascrizione (una volta sola, poi funziona senza internet).")); return; }
    const b = await getFile(live.file);
    if (b) transcribeLater({ recId: live.id, noteId, blob: b, prompt: noteTitle });
  };
  const makeSummary = async () => {
    if (!live || !segs) return;
    if (!(await gemmaReady())) { notify($t("Il riassunto usa l’intelligenza artificiale sul dispositivo: scaricala in Impostazioni → Intelligenza artificiale.")); return; }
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
  const seekText = (t: number) => { const el = audio.current; if (!el) return; el.currentTime = t / 1000; setClock({ t }); void el.play().catch(() => {}); };
  if (!cur) return null;
  const a = audio.current;
  const dur = a && isFinite(a.duration) && a.duration > 0 ? a.duration * 1000 : cur.dur;
  const jump = (ms: number) => { if (a) a.currentTime = Math.max(0, Math.min(dur / 1000, a.currentTime + ms / 1000)); };
  return (
    <div className="rec-player">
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
      <input className="rp-seek" type="range" min={0} max={Math.max(1, Math.round(dur))} value={Math.min(play.t, dur)} aria-label={$t("Posizione")}
        onChange={(e) => { const t = Number(e.target.value); if (a) a.currentTime = t / 1000; setClock({ t }); }} />
      <div className="rp-row">
        <button className={`chip${play.replay ? ' on' : ''}`} onClick={() => setClock({ replay: !play.replay })} title={$t("La scrittura appare man mano, come quando l’hai scritta")}><PenLine size={15} /> {$t("Ripercorri la scrittura")}</button>
        <button className={`chip${play.follow ? ' on' : ''}`} onClick={() => setClock({ follow: !play.follow })} title={$t("La pagina segue quello che stavi scrivendo")}><Crosshair size={15} /> {$t("Segui")}</button>
        {recs.length > 1 && (
          <select value={cur.id} onChange={(e) => setCur(recs.find((r) => r.id === e.target.value)!)} aria-label={$t("Registrazione")}>
            {recs.map((r, i) => <option key={r.id} value={r.id}>{r.title || $t("Registrazione {0}", [i + 1])} · {fmtTime(r.dur)}</option>)}
          </select>
        )}
        <button className="icon" onClick={async () => { if (await confirmAsk($t("Eliminare questa registrazione? La scrittura resta."))) { onDelete(cur.id); } }} aria-label={$t("Elimina registrazione")}><Trash2 size={16} /></button>
      </div>
      {sttEngine && (
        <div className="rp-row">
          {segs && <button className={`chip${showText ? ' on' : ''}`} onClick={toggleText}><FileText size={15} /> {$t("Testo")}</button>}
          {job && job.phase !== 'done' && job.phase !== 'error' && (
            <>
              <span className="rp-job">{job.phase === 'upload' ? $t("Preparo l’audio…") : job.phase === 'decode' ? $t("Leggo l’audio… {0}%", [Math.round(job.p * 100)]) : $t("Trascrivo… {0}%", [Math.round(job.p * 100)])}</span>
              <button className="chip" onClick={() => void cancelTranscription(live?.id)}>{$t("Interrompi")}</button>
            </>
          )}
          {job?.phase === 'error' && <span className="rp-job err">{job.error}</span>}
          {!segs && !job && <button className="chip" onClick={() => void startText()}><FileText size={15} /> {$t("Trascrivi")}</button>}
          {segs && !job && (
            <>
              <button className="icon" title={$t("Copia il testo")} aria-label={$t("Copia il testo")} onClick={() => { void navigator.clipboard?.writeText(segs.map((x) => x.text).join(' ')); }}><Copy size={16} /></button>
              {gemmaOnDevice && !live?.summary && <button className="chip" disabled={!!sum} onClick={() => void makeSummary()}><Sparkles size={15} /> {sum ? $t("Riassumo… {0}%", [Math.round(sum.p * 100)]) : $t("Riassunto")}</button>}
              {live?.summary && <button className={`chip${showSum ? ' on' : ''}`} onClick={() => setShowSum((v) => !v)}><Sparkles size={15} /> {$t("Riassunto")}</button>}
              {showText && <button className="chip" title={$t("La frase che stai ascoltando (o quella toccata) diventa la risposta di una flashcard")} onClick={async () => {
                const i = Math.max(0, curSeg), x = segs[i];
                if (!x) return;
                const { newCardFrom } = await import('./Deck');
                newCardFrom({ kind: 'basic', back: [x.text, segs[i + 1]?.text].filter(Boolean).join(' '), src: { note: noteId, rec: cur.id, t: x.t0, label: `${cur.title || $t("Registrazione")} · ${fmtTime(x.t0)}` } });
              }}><GraduationCap size={15} /> {$t("Flashcard")}</button>}
              <button className="icon" title={$t("Trascrivi di nuovo")} aria-label={$t("Trascrivi di nuovo")} onClick={() => void startText()}><RefreshCw size={16} /></button>
            </>
          )}
        </div>
      )}
      {live?.summary && showSum && (
        <div className="rp-text rp-sum">
          <pre>{live.summary}</pre>
          <button className="chip" onClick={() => dispatchEvent(new CustomEvent('append-text', { detail: { note: noteId, text: live.summary } }))}><ListPlus size={15} /> {$t("Aggiungi alla nota")}</button>
        </div>
      )}
      {segs && showText && (
        <div className="rp-text" ref={textBox}>
          {segs.map((x, i) => (
            <span key={i} data-i={i} className={i === curSeg ? 'now' : x.t0 > play.t && play.replay ? 'later' : ''} onClick={() => seekText(x.t0)}>
              <small>{fmtTime(x.t0)}</small> {x.text}{' '}
            </span>
          ))}
        </div>
      )}
      <p className="rp-hint">{$t("Tocca con il dito quello che hai scritto per sentire quel momento.")}</p>
    </div>
  );
}
