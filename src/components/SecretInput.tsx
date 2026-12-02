import { useRef, useState } from 'react';
import { Delete } from 'lucide-react';
import type { SecretKind } from '../secure';
import { $t } from '../i18n';
import { PasswordField } from './ui';

/** Enter a PIN (keypad), a password, or a pattern (3×3 dots). Calls onDone with the secret. */
export default function SecretInput({ kind, onDone, error, busy }: { kind: SecretKind; onDone: (s: string) => void; error?: string; busy?: boolean }) {
  if (kind === 'pattern') return <Pattern onDone={onDone} error={error} />;
  if (kind === 'password') return <Password onDone={onDone} error={error} busy={busy} />;
  return <Pin onDone={onDone} error={error} busy={busy} />;
}

function Pin({ onDone, error, busy }: { onDone: (s: string) => void; error?: string; busy?: boolean }) {
  const [pin, setPin] = useState('');
  return (
    <div className="secret">
      <div className="pin-dots">{Array.from({ length: Math.max(4, pin.length) }, (_, i) => <span key={i} className={i < pin.length ? 'on' : ''} />)}</div>
      {error && <p className="secret-error">{error}</p>}
      <div className="keypad">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'ok', '0', 'del'].map((k) =>
          k === 'ok' ? <button key={k} className="kp-ok" disabled={pin.length < 4 || busy} onClick={() => { onDone(pin); setPin(''); }}>{$t("OK")}</button>
          : k === 'del' ? <button key={k} onClick={() => setPin(pin.slice(0, -1))} aria-label={$t("Cancella")}><Delete size={22} /></button>
          : <button key={k} onClick={() => setPin((pin + k).slice(0, 12))}>{k}</button>,
        )}
      </div>
    </div>
  );
}

function Password({ onDone, error, busy }: { onDone: (s: string) => void; error?: string; busy?: boolean }) {
  const [pw, setPw] = useState('');
  return (
    <form className="secret" onSubmit={(e) => { e.preventDefault(); if (pw.length >= 4) { onDone(pw); setPw(''); } }}>
      <PasswordField wrapClass="secret-pw-wrap" className="secret-pw" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} placeholder={$t("Password")} autoComplete="off" />
      {error && <p className="secret-error">{error}</p>}
      <button className="btn primary" disabled={pw.length < 4 || busy}>{$t("OK")}</button>
    </form>
  );
}

const DOT = 64; // spacing of the 3×3 grid, px
function Pattern({ onDone, error }: { onDone: (s: string) => void; error?: string }) {
  const [seq, setSeq] = useState<number[]>([]);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const at = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const hit = (p: { x: number; y: number }) => {
    for (let i = 0; i < 9; i++) {
      const cx = (i % 3) * DOT + DOT / 2, cy = Math.floor(i / 3) * DOT + DOT / 2;
      if (Math.hypot(p.x - cx, p.y - cy) < 22) return i;
    }
    return -1;
  };
  const add = (p: { x: number; y: number }) => { const i = hit(p); if (i >= 0) setSeq((s) => (s.includes(i) ? s : [...s, i])); };
  const center = (i: number) => [(i % 3) * DOT + DOT / 2, Math.floor(i / 3) * DOT + DOT / 2];
  return (
    <div className="secret">
      <div ref={box} className="pattern" style={{ width: DOT * 3, height: DOT * 3 }}
        onPointerDown={(e) => { try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } setSeq([]); const p = at(e); setPos(p); add(p); }}
        onPointerMove={(e) => { if (!pos) return; const p = at(e); setPos(p); add(p); }}
        onPointerUp={() => { setPos(null); if (seq.length >= 4) onDone(seq.join('-')); setTimeout(() => setSeq([]), 300); }}>
        <svg width={DOT * 3} height={DOT * 3}>
          <polyline fill="none" stroke="var(--accent)" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round"
            points={[...seq.map(center), ...(pos && seq.length ? [[pos.x, pos.y]] : [])].map((p) => p.join(',')).join(' ')} />
          {Array.from({ length: 9 }, (_, i) => { const [x, y] = center(i); return <circle key={i} cx={x} cy={y} r={seq.includes(i) ? 11 : 7} fill={seq.includes(i) ? 'var(--accent)' : 'var(--muted)'} />; })}
        </svg>
      </div>
      {error ? <p className="secret-error">{error}</p> : <p className="muted small">{$t("Collega almeno 4 punti")}</p>}
    </div>
  );
}
