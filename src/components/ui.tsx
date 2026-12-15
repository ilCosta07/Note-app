import { useState } from 'react';
import { ChevronDown, Eye, EyeOff } from 'lucide-react';
import { $t } from '../i18n';
import { TextIn } from './TextField';

// ---- building blocks: every setting looks the same ----

/** A group of related settings, with a title and (optionally) one short line of explanation. */
export function Card({ id, title, hint, children }: { id: string; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="set-card" id={`set-${id}`}>
      <h2>{title}</h2>
      {hint && <p className="set-hint">{hint}</p>}
      {children}
    </section>
  );
}
/** One option: name (and a few words) on the left, the control on the right. */
export function Opt({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="opt">
      <span className="opt-l"><span>{label}</span>{hint && <small>{hint}</small>}</span>
      <span className="opt-c">{children}</span>
    </div>
  );
}
/** Choice among a few options, as one row of buttons. */
export function Seg<T extends string | number>({ value, options, onChange, full }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; full?: boolean }) {
  return (
    <div className={full ? 'seg full' : 'seg'}>
      {options.map((o) => <button key={String(o.id)} className={o.id === value ? 'on' : ''} onClick={() => onChange(o.id)}>{o.label}</button>)}
    </div>
  );
}
/** Less used options, closed until needed. */
export function More({ label = $t("Altre opzioni"), children }: { label?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={open ? 'set-more open' : 'set-more'}>
      <button className="set-more-head" onClick={() => setOpen(!open)} aria-expanded={open}>{label}<ChevronDown size={16} /></button>
      {open && <div className="set-more-body">{children}</div>}
    </div>
  );
}


/** A password box with the eye button to show or hide what was typed. */
export function PasswordField({ className, wrapClass, ...rest }: React.InputHTMLAttributes<HTMLInputElement> & { wrapClass?: string }) {
  const [show, setShow] = useState(false);
  return (
    <span className={'pw-field' + (wrapClass ? ' ' + wrapClass : '')}>
      <TextIn {...rest} className={className} type={show ? 'text' : 'password'} />
      <button type="button" className="pw-eye" onClick={() => setShow(!show)} aria-pressed={show}
        aria-label={show ? $t("Nascondi password") : $t("Mostra password")} title={show ? $t("Nascondi password") : $t("Mostra password")}>
        {show ? <EyeOff size={20} /> : <Eye size={20} />}
      </button>
    </span>
  );
}
