// Questions made by the AI, the way you want them: how many, format, difficulty, focus, example questions (for
// this series only). Then each question can be judged at once (thumb up keeps, thumb down replaces), more can be asked, and the
// series becomes flashcards or a quiz.
import { useGemmaStage } from './useGemmaStage';
import { useEffect, useRef, useState } from 'react';
import { gemmaCancel, warmGemma } from '../gemma';
import { RefreshCw, Sparkles, ThumbsDown, ThumbsUp, Upload, X } from 'lucide-react';
import { DEFAULT_GEN, Series, type GenFormat, type GenItem, type GenLevel, type GenOptions } from '../aigen';
import { NumBox } from './Slider';
import { $t } from '../i18n';
import { TextIn, TextArea } from './TextField';

const FORMATS: { id: GenFormat; label: string }[] = [
  { id: 'mix', label: $t("Misto") }, { id: 'qa', label: $t("Domanda e risposta") }, { id: 'mc', label: $t("Scelta multipla") },
  { id: 'tf', label: $t("Vero o falso") }, { id: 'cloze', label: $t("Completa la frase") },
];
const LEVELS: { id: GenLevel; label: string }[] = [
  { id: 'facile', label: $t("Facile") }, { id: 'media', label: $t("Media") }, { id: 'difficile', label: $t("Difficile") }, { id: 'mista', label: $t("Mista") },
];
// The usual choices are remembered; the example questions never are (they belong to one series).
const loadOpts = (): GenOptions => { try { const o = JSON.parse(localStorage.getItem('genOpts') || '{}'); return { ...DEFAULT_GEN, ...o, examples: '' }; } catch { return { ...DEFAULT_GEN }; } };
const saveOpts = (o: GenOptions) => { try { const { examples: _e, ...rest } = o; localStorage.setItem('genOpts', JSON.stringify(rest)); } catch { /* ignore */ } };

export default function GenPanel({ title, material, purpose, onCards, onQuiz, onClose }: {
  title: string; material: string; purpose: 'cards' | 'quiz';
  onCards?: (cards: GenItem[]) => void; onQuiz?: (items: GenItem[]) => void; onClose: () => void;
}) {
  // The model loads while the options are chosen.
  useEffect(() => warmGemma(), []);
  const [o, setO] = useState<GenOptions>(loadOpts);
  const series = useRef<Series | null>(null);
  const [items, setItems] = useState<GenItem[]>([]);
  const [busy, setBusy] = useState<string>('');
  const stage = useGemmaStage();
  const [replacing, setReplacing] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const set = (p: Partial<GenOptions>) => setO((x) => ({ ...x, ...p }));

  const start = async () => {
    saveOpts(o);
    setErr('');
    // A new series: its own options and examples, nothing carried over from the one before.
    series.current = new Series(material, { ...o });
    setItems([]);
    await more(o.count);
  };
  const more = async (n: number) => {
    const s = series.current;
    if (!s) return;
    setErr('');
    setBusy($t("Preparo le domande… 0/{0}", [n]));
    try {
      await s.more(n, (d, t) => { setBusy($t("Preparo le domande… {0}/{1}", [d, t])); setItems([...s.items]); });
      setItems([...s.items]);
      if (!s.items.length) setErr($t("Non sono riuscito a preparare le domande: riprova o cambia le scelte."));
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(''); }
  };
  const vote = async (it: GenItem, v: 'up' | 'down') => {
    const s = series.current;
    if (!s) return;
    if (v === 'up') { it.vote = it.vote === 'up' ? undefined : 'up'; setItems([...s.items]); return; }
    setReplacing(it.id);
    try { const n = await s.replace(it.id); if (!n) { s.items = s.items.filter((x) => x.id !== it.id); } setItems([...s.items]); }
    catch (e) { setErr(e instanceof Error ? e.message : $t("Non sono riuscito a cambiare la domanda: riprova.")); }
    finally { setReplacing(null); }
  };
  // Closing the panel stops the questions still being prepared, so the AI is free at once for something else.
  useEffect(() => () => { if (series.current && !series.current.stopped) { series.current.stop(); void gemmaCancel(); } }, []);
  const loadExamples = async (f: File) => { const t = await f.text(); set({ examples: (o.examples ? o.examples + '\n' : '') + t.slice(0, 4000) }); };

  return (
    <div className="sheet-backdrop" onPointerDown={(e) => { e.stopPropagation(); if (!busy) onClose(); }}>
      <div className="sheet gen-panel" role="dialog" aria-label={title} onPointerDown={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="panel-head"><b><Sparkles size={17} /> {title}</b><button className="icon small" onClick={onClose} aria-label={$t("Chiudi")}><X size={18} /></button></div>
        {!series.current ? (
          <div className="gen-opts">
            <p className="set-sub">{$t("Quante domande")}</p>
            <div className="ink-row wrap">
              {[5, 10, 20, 30].map((n) => <button key={n} className={o.count === n ? 'chip on' : 'chip'} onClick={() => set({ count: n })}>{n}</button>)}
              <NumBox value={o.count} min={1} max={60} label={$t("Numero di domande")} onChange={(v) => set({ count: Math.round(v) })} />
            </div>
            <p className="set-sub">{$t("Formato")}</p>
            <div className="ink-row wrap">{FORMATS.map((f) => <button key={f.id} className={o.format === f.id ? 'chip on' : 'chip'} onClick={() => set({ format: f.id })}>{f.label}</button>)}</div>
            <p className="set-sub">{$t("Difficoltà")}</p>
            <div className="ink-row wrap">{LEVELS.map((l) => <button key={l.id} className={o.level === l.id ? 'chip on' : 'chip'} onClick={() => set({ level: l.id })}>{l.label}</button>)}</div>
            <p className="set-sub">{$t("Concentrati su (facoltativo)")}</p>
            <TextIn className="gen-input" value={o.focus} onChange={(e) => set({ focus: e.target.value })} placeholder={$t("Per esempio: acidi e basi, pH")} aria-label={$t("Argomenti su cui concentrarsi")} />
            <p className="set-sub">{$t("Domande di esempio (facoltative)")}</p>
            <TextArea className="gen-input" rows={3} value={o.examples} onChange={(e) => set({ examples: e.target.value })} placeholder={$t("Incolla qui domande come quelle del tuo professore: l’IA ne imita lo stile e il livello, non gli argomenti")} aria-label={$t("Domande di esempio")} />
            <div className="ink-row wrap">
              <button className="chip" onClick={() => file.current?.click()}><Upload size={14} /> {$t("Carica da un file di testo")}</button>
              <input ref={file} type="file" accept=".txt,.md,.csv,text/plain" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void loadExamples(f); e.target.value = ''; }} />
            </div>
            <p className="muted small">{$t("Gli esempi valgono solo per questa serie di domande: non vengono salvati e non influenzano le serie successive. Le domande sono distribuite su tutto il materiale, non solo sull’inizio.")}</p>
            <button className="btn primary" onClick={() => void start()}><Sparkles size={16} /> {$t("Prepara le domande")}</button>
          </div>
        ) : (
          <>
            {busy && <p className="muted small"><Sparkles size={14} /> {busy}{stage ? ` · ${stage}` : ''}</p>}
            {err && <p className="err small">{err}</p>}
            <p className="muted small gen-hint"><ThumbsUp size={13} /> {$t("tieni la domanda")} · <ThumbsDown size={13} /> {$t("la sostituisco con un’altra dalla stessa parte degli appunti")}</p>
            <ol className="gen-list">
              {items.map((it) => (
                <li key={it.id} className={it.vote === 'up' ? 'gen-item up' : 'gen-item'}>
                  <div className="gen-q">
                    <b>{it.q}</b>
                    {it.options && it.kind === 'mc' && <ul className="gen-opts-list">{it.options.map((op, i) => <li key={i} className={i === it.correct ? 'right' : ''}>{op}</li>)}</ul>}
                    <details><summary>{$t("Risposta")}</summary><p>{it.a}</p></details>
                  </div>
                  <span className="gen-votes">
                    <button className={it.vote === 'up' ? 'icon small on' : 'icon small'} disabled={!!busy || replacing === it.id} onClick={() => void vote(it, 'up')} aria-label={$t("Domanda buona")} title={$t("Domanda buona")}><ThumbsUp size={15} /></button>
                    <button className="icon small" disabled={!!busy || replacing !== null} onClick={() => void vote(it, 'down')} aria-label={$t("Domanda da cambiare")} title={$t("Domanda da cambiare")}>{replacing === it.id ? <RefreshCw size={15} className="spin" /> : <ThumbsDown size={15} />}</button>
                  </span>
                </li>
              ))}
            </ol>
            {!busy && (
              <div className="ink-row wrap">
                <button className="btn" onClick={() => void more(5)}><RefreshCw size={16} /> {$t("Altre 5 domande")}</button>
                <button className="btn" onClick={() => { series.current = null; setItems([]); set({ examples: '' }); }} title={$t("Ricomincia con nuove scelte; gli esempi di questa serie non vengono riusati")}>{$t("Nuova serie")}</button>
                {items.length > 0 && purpose === 'cards' && <button className="btn primary" onClick={() => onCards?.(items)}>{$t("Tienile come flashcard ({0})", [items.length])}</button>}
                {items.length > 0 && purpose === 'quiz' && <button className="btn primary" onClick={() => onQuiz?.(items)}>{$t("Fai il quiz ({0})", [items.length])}</button>}
              </div>
            )}
          </>
        )}
        <p className="muted small">{$t("Fatto dall’intelligenza artificiale sul dispositivo: può sbagliare, controlla sempre.")}</p>
      </div>
    </div>
  );
}
