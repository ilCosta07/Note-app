import { useState } from 'react';
import { Pause, Play, Plus, SkipForward, Square, Timer as TimerIcon, Trash2, X } from 'lucide-react';
import { allSteps, getCustomSeqs, left, next, pause, PRESETS, resume, setCustomSeqs, start, stop, useTimer, type Sequence, type Step } from '../timer';
import { confirmAsk } from '../dialogs';
import { $t } from '../i18n';
import { TextIn } from './TextField';

const fmt = (ms: number) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const total = (s: Sequence) => allSteps(s).reduce((a, b) => a + b.min, 0);

/** Small floating timer, visible on every screen while it runs. */
export function TimerWidget() {
  const r = useTimer();
  const [open, setOpen] = useState(false);
  if (!r) return null;
  const steps = allSteps(r.seq), st = steps[r.i], nx = steps[r.i + 1];
  return (
    <div className={`timer-widget ${st.kind}`} onClick={() => setOpen(!open)}>
      <TimerIcon size={15} /><b>{fmt(left(r))}</b><span className="tw-label">{st.label}</span>
      {open && (
        <div className="tw-more" onClick={(e) => e.stopPropagation()}>
          <span className="muted small">{r.seq.name} {$t("· passo {0} di {1}", [r.i + 1, steps.length])}{nx ? $t(" · poi: {0} {1} min", [nx.label, nx.min]) : ''}</span>
          <div className="row">
            {r.pausedLeft ? <button className="icon small" onClick={resume} aria-label={$t("Riprendi")}><Play size={16} /></button> : <button className="icon small" onClick={pause} aria-label={$t("Metti in pausa")}><Pause size={16} /></button>}
            <button className="icon small" onClick={next} aria-label={$t("Passo successivo")}><SkipForward size={16} /></button>
            <button className="icon small" onClick={async () => (await confirmAsk($t("Fermare il timer?"), { ok: $t("Ferma") })) && stop()} aria-label={$t("Ferma")}><Square size={16} /></button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Choose or build a study sequence and start it. */
export function TimerSheet({ onClose }: { onClose: () => void }) {
  const [seqs, setSeqs] = useState(getCustomSeqs());
  const [edit, setEdit] = useState<Sequence | null>(null);
  const save = (list: Sequence[]) => { setSeqs(list); setCustomSeqs(list); };
  const go = (s: Sequence) => { start(s); onClose(); };
  if (edit) {
    const set = (p: Partial<Sequence>) => setEdit({ ...edit, ...p });
    const setStep = (i: number, p: Partial<Step>) => set({ steps: edit.steps.map((s, j) => (j === i ? { ...s, ...p } : s)) });
    return (
      <Sheet title={$t("Timer personalizzato")} onClose={onClose}>
        <TextIn className="secret-pw" value={edit.name} onChange={(e) => set({ name: e.target.value })} placeholder={$t("Nome (es. Studio di fisica)")} />
        {edit.steps.map((s, i) => (
          <div key={i} className="step-row">
            <TextIn value={s.label} onChange={(e) => setStep(i, { label: e.target.value })} placeholder={$t("Nome del passo")} />
            <input className="num" type="number" min={1} max={240} value={s.min} onChange={(e) => setStep(i, { min: Math.max(1, Number(e.target.value)) })} aria-label={$t("Minuti")} />
            <span className="muted small">{$t("min")}</span>
            <select className="select" value={s.kind} onChange={(e) => setStep(i, { kind: e.target.value as Step['kind'] })}><option value="study">{$t("Studio")}</option><option value="break">{$t("Pausa")}</option></select>
            <button className="icon small" onClick={() => set({ steps: edit.steps.filter((_, j) => j !== i) })} aria-label={$t("Togli passo")}><Trash2 size={15} /></button>
          </div>
        ))}
        <div className="row">
          <button className="btn" onClick={() => set({ steps: [...edit.steps, { label: $t("Studio"), min: 25, kind: 'study' }] })}><Plus size={14} /> {$t("Studio")}</button>
          <button className="btn" onClick={() => set({ steps: [...edit.steps, { label: $t("Pausa"), min: 5, kind: 'break' }] })}><Plus size={14} /> {$t("Pausa")}</button>
        </div>
        <label className="gesture-row"><span>{$t("Ripeti la sequenza")}</span><input className="num" type="number" min={1} max={10} value={edit.repeat} onChange={(e) => set({ repeat: Math.max(1, Number(e.target.value)) })} /></label>
        <p className="muted small">{$t("Totale: {0} {0|minuto|minuti}", [total(edit)])}</p>
        <div className="row">
          <button className="btn primary" disabled={!edit.steps.length} onClick={() => { save([...seqs.filter((x) => x.id !== edit.id), edit]); go(edit); }}>{$t("Salva e avvia")}</button>
          <button className="btn" disabled={!edit.steps.length} onClick={() => { save([...seqs.filter((x) => x.id !== edit.id), edit]); setEdit(null); }}>{$t("Salva")}</button>
          <button className="text-btn" onClick={() => setEdit(null)}>{$t("Annulla")}</button>
        </div>
      </Sheet>
    );
  }
  const card = (s: Sequence) => (
    <div key={s.id} className="seq">
      <button className="seq-main" onClick={() => go(s)}>
        <b>{s.name}</b>
        <span className="muted small">{s.steps.slice(0, 4).map((x) => `${x.label} ${x.min} ${$t("min")}`).join(' · ')}{s.steps.length > 4 ? ' …' : ''}{s.repeat > 1 ? ` · ${$t("{0} {0|ciclo|cicli}", [String(s.repeat)])}` : ''} · {total(s)} {$t("min")}</span>
      </button>
      {!s.preset && <>
        <button className="text-btn" onClick={() => setEdit(s)}>{$t("Modifica")}</button>
        <button className="icon small" onClick={async () => (await confirmAsk($t("Eliminare \"{0}\"?", [s.name]))) && save(seqs.filter((x) => x.id !== s.id))} aria-label={$t("Elimina")}><Trash2 size={15} /></button>
      </>}
    </div>
  );
  return (
    <Sheet title={$t("Timer di studio")} onClose={onClose}>
      {PRESETS.map(card)}
      {seqs.length > 0 && <p className="panel-label">{$t("I tuoi timer")}</p>}
      {seqs.map(card)}
      <button className="btn" onClick={() => setEdit({ id: crypto.randomUUID(), name: $t("Il mio timer"), repeat: 1, steps: [{ label: $t("Ripasso"), min: 25, kind: 'study' }, { label: $t("Pausa"), min: 5, kind: 'break' }, { label: $t("Esercizi"), min: 15, kind: 'study' }] })}><Plus size={14} /> {$t("Crea un timer personalizzato")}</button>
    </Sheet>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="sheet-backdrop" onPointerDown={onClose}>
      <div className="sheet" onPointerDown={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="panel-head"><b>{title}</b><button className="icon small" onClick={onClose} aria-label={$t("Chiudi")}><X size={18} /></button></div>
        {children}
      </div>
    </div>
  );
}
