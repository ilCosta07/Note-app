import { useState } from 'react';
import { Pause, Play, Plus, SkipForward, Square, Timer as TimerIcon, Trash2, X } from 'lucide-react';
import { allSteps, getCustomSeqs, left, next, pause, PRESETS, resume, setCustomSeqs, start, stop, useTimer, type Sequence, type Step } from '../timer';
import { confirmAsk } from '../dialogs';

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
          <span className="muted small">{r.seq.name} · passo {r.i + 1} di {steps.length}{nx ? ` · poi: ${nx.label} ${nx.min} min` : ''}</span>
          <div className="row">
            {r.pausedLeft ? <button className="icon small" onClick={resume} aria-label="Riprendi"><Play size={16} /></button> : <button className="icon small" onClick={pause} aria-label="Pausa"><Pause size={16} /></button>}
            <button className="icon small" onClick={next} aria-label="Passo successivo"><SkipForward size={16} /></button>
            <button className="icon small" onClick={async () => (await confirmAsk('Fermare il timer?', { ok: 'Ferma' })) && stop()} aria-label="Ferma"><Square size={16} /></button>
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
      <Sheet title="Timer personalizzato" onClose={onClose}>
        <input className="secret-pw" value={edit.name} onChange={(e) => set({ name: e.target.value })} placeholder="Nome (es. Studio di fisica)" />
        {edit.steps.map((s, i) => (
          <div key={i} className="step-row">
            <input value={s.label} onChange={(e) => setStep(i, { label: e.target.value })} placeholder="Nome del passo" />
            <input className="num" type="number" min={1} max={240} value={s.min} onChange={(e) => setStep(i, { min: Math.max(1, Number(e.target.value)) })} aria-label="Minuti" />
            <span className="muted small">min</span>
            <select className="select" value={s.kind} onChange={(e) => setStep(i, { kind: e.target.value as Step['kind'] })}><option value="study">Studio</option><option value="break">Pausa</option></select>
            <button className="icon small" onClick={() => set({ steps: edit.steps.filter((_, j) => j !== i) })} aria-label="Togli passo"><Trash2 size={15} /></button>
          </div>
        ))}
        <div className="row">
          <button className="btn" onClick={() => set({ steps: [...edit.steps, { label: 'Studio', min: 25, kind: 'study' }] })}><Plus size={14} /> Studio</button>
          <button className="btn" onClick={() => set({ steps: [...edit.steps, { label: 'Pausa', min: 5, kind: 'break' }] })}><Plus size={14} /> Pausa</button>
        </div>
        <label className="gesture-row"><span>Ripeti la sequenza</span><input className="num" type="number" min={1} max={10} value={edit.repeat} onChange={(e) => set({ repeat: Math.max(1, Number(e.target.value)) })} /></label>
        <p className="muted small">Totale: {total(edit)} minuti</p>
        <div className="row">
          <button className="btn primary" disabled={!edit.steps.length} onClick={() => { save([...seqs.filter((x) => x.id !== edit.id), edit]); go(edit); }}>Salva e avvia</button>
          <button className="btn" disabled={!edit.steps.length} onClick={() => { save([...seqs.filter((x) => x.id !== edit.id), edit]); setEdit(null); }}>Salva</button>
          <button className="text-btn" onClick={() => setEdit(null)}>Annulla</button>
        </div>
      </Sheet>
    );
  }
  const card = (s: Sequence) => (
    <div key={s.id} className="seq">
      <button className="seq-main" onClick={() => go(s)}>
        <b>{s.name}</b>
        <span className="muted small">{s.steps.slice(0, 4).map((x) => `${x.min}′ ${x.label}`).join(' · ')}{s.steps.length > 4 ? ' …' : ''}{s.repeat > 1 ? ` · ×${s.repeat}` : ''} · {total(s)} min</span>
      </button>
      {!s.preset && <>
        <button className="text-btn" onClick={() => setEdit(s)}>Modifica</button>
        <button className="icon small" onClick={async () => (await confirmAsk(`Eliminare "${s.name}"?`)) && save(seqs.filter((x) => x.id !== s.id))} aria-label="Elimina"><Trash2 size={15} /></button>
      </>}
    </div>
  );
  return (
    <Sheet title="Timer di studio" onClose={onClose}>
      {PRESETS.map(card)}
      {seqs.length > 0 && <p className="panel-label">I tuoi timer</p>}
      {seqs.map(card)}
      <button className="btn" onClick={() => setEdit({ id: crypto.randomUUID(), name: 'Il mio timer', repeat: 1, steps: [{ label: 'Ripasso', min: 25, kind: 'study' }, { label: 'Pausa', min: 5, kind: 'break' }, { label: 'Esercizi', min: 15, kind: 'study' }] })}><Plus size={14} /> Crea un timer personalizzato</button>
    </Sheet>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="sheet-backdrop" onPointerDown={onClose}>
      <div className="sheet" onPointerDown={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="panel-head"><b>{title}</b><button className="icon small" onClick={onClose} aria-label="Chiudi"><X size={18} /></button></div>
        {children}
      </div>
    </div>
  );
}
