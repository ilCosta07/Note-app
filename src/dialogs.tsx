import { useEffect, useRef, useState } from 'react';
import { $t } from './i18n';
import { TextIn } from './components/TextField';

/**
 * In-app dialogs replacing the browser's prompt / confirm / alert:
 * the Windows app does not support prompt(), and these match the app's style everywhere.
 */
interface Req {
  kind: 'ask' | 'confirm' | 'info' | 'choose';
  options?: { label: string; hint?: string }[];
  message: string;
  value?: string;
  ok?: string;
  danger?: boolean;
  secret?: boolean;
  numeric?: boolean;
  resolve: (v: string | boolean | number | null) => void;
}

let push: ((r: Req) => void) | null = null;
const queue: Req[] = [];
const open = (r: Omit<Req, 'resolve'>) => new Promise<string | boolean | number | null>((resolve) => {
  const req = { ...r, resolve };
  if (push) push(req); else queue.push(req);
});

/** Ask for a text; null if cancelled. */
export const ask = (message: string, value = '', opts: { ok?: string; secret?: boolean; numeric?: boolean } = {}) =>
  open({ kind: 'ask', message, value, ...opts }) as Promise<string | null>;
/** Yes / no question. */
export const confirmAsk = (message: string, opts: { ok?: string; danger?: boolean } = {}) =>
  open({ kind: 'confirm', message, ok: opts.ok, danger: opts.danger ?? /^(Elimina|Togli|Svuota|Esci|Ferma)/i.test(message) }) as Promise<boolean>;
/** Pick one of a few big options; the index, or null if dismissed. */
export const choose = (message: string, options: { label: string; hint?: string }[]) =>
  open({ kind: 'choose', message, options }) as Promise<number | null>;
/** A message with an OK button. */
export const notify = (message: string) => open({ kind: 'info', message }) as Promise<boolean>;

// ---- short messages that disappear by themselves ----
type Act = { label: string; run: () => void };
let pushToast: ((m: string, a?: Act) => void) | null = null;
/** A short message at the bottom of the screen, gone after a moment; it can carry one button (e.g. "Torna com’era"). */
export const toast = (message: string, action?: Act) => pushToast?.(message, action);
/** After something the app changed by itself: the message, with a button that puts everything back. */
export const toastUndo = (message: string, undo: () => void) => toast(message, { label: $t("Torna com’era"), run: undo });
export function ToastHost() {
  const [msg, setMsg] = useState<{ m: string; k: number; a?: Act } | null>(null);
  useEffect(() => { pushToast = (m, a) => setMsg({ m, k: Date.now(), a }); return () => { pushToast = null; }; }, []);
  // With a button the message stays longer, so there is time to press it.
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(null), msg.a ? 6000 : 2200); return () => clearTimeout(t); }, [msg]);
  return msg ? (
    <div key={msg.k} className={msg.a ? 'snack act' : 'snack'} role="status">
      <span>{msg.m}</span>
      {msg.a && <button className="snack-btn" onClick={() => { const a = msg.a!; setMsg(null); a.run(); }}>{msg.a.label}</button>}
    </div>
  ) : null;
}

export function DialogHost() {
  const [list, setList] = useState<Req[]>([]);
  useEffect(() => {
    push = (r) => setList((l) => [...l, r]);
    if (queue.length) setList(queue.splice(0));
    return () => { push = null; };
  }, []);
  const cur = list[0];
  if (!cur) return null;
  const done = (v: string | boolean | number | null) => { cur.resolve(v); setList((l) => l.slice(1)); };
  return <Dialog key={list.length + cur.message} req={cur} done={done} />;
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function Dialog({ req, done }: { req: Req; done: (v: string | boolean | number | null) => void }) {
  const [v, setV] = useState(req.value ?? '');
  const input = useRef<HTMLInputElement>(null);
  const okBtn = useRef<HTMLButtonElement>(null);
  const cancel = () => done(req.kind === 'ask' || req.kind === 'choose' ? null : false);
  const ok = () => done(req.kind === 'ask' ? v : true);
  // Debug 1.9.06: focus and select only when the dialog opens. Before, this ran after every letter typed, selected
  // the whole field and the next letter replaced it: a new folder typed as "Storia" was saved as "a".
  useEffect(() => {
    if (req.kind === 'ask') { input.current?.focus(); input.current?.select(); } else if (req.kind !== 'choose') okBtn.current?.focus();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); cancel(); } };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="dlg-backdrop" onPointerDown={(e) => { if (e.target === e.currentTarget) cancel(); }}>
      <div className="dlg" role="dialog" aria-modal="true">
        <p className="dlg-msg">{req.message}</p>
        {req.kind === 'ask' && (
          <TextIn ref={input} className="dlg-input" value={v} onChange={(e) => setV(e.target.value)}
            type={req.secret ? 'password' : 'text'} inputMode={req.numeric ? 'numeric' : undefined}
            onKeyDown={(e) => { if (e.key === 'Enter') ok(); }} />
        )}
        {req.kind === 'choose' && req.options!.length > 8 && (
          // 1.9.07: a long list (e.g. the notes for «Crea da una nota») gets a search field and scrolls inside the window.
          <input className="dlg-input" type="search" value={v} onChange={(e) => setV(e.target.value)} placeholder={$t("Cerca")} aria-label={$t("Cerca")} />
        )}
        {req.kind === 'choose' && (
          <div className="dlg-choices">
            {req.options!.map((o, i) => ({ o, i })).filter(({ o }) => !v.trim() || norm(o.label + ' ' + (o.hint ?? '')).includes(norm(v.trim())))
              .map(({ o, i }) => <button key={i} className="dlg-choice" onClick={() => done(i)}><b>{o.label}</b>{o.hint && <span>{o.hint}</span>}</button>)}
          </div>
        )}
        {req.kind === 'choose' && <div className="dlg-btns"><button className="btn" onClick={cancel}>{$t("Annulla")}</button></div>}
        {req.kind !== 'choose' && <div className="dlg-btns">
          {req.kind !== 'info' && <button className="btn" onClick={cancel}>{$t("Annulla")}</button>}
          <button ref={okBtn} className={req.danger ? 'btn primary danger-fill' : 'btn primary'} onClick={ok}>{req.ok ?? (req.kind === 'info' ? 'OK' : req.danger ? $t("Elimina") : 'OK')}</button>
        </div>}
      </div>
    </div>
  );
}
