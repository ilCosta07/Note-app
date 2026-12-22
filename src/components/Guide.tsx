import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { GUIDE } from '../guide';
import { $t } from '../i18n';
import { TextIn } from './TextField';

/** Every function of the app explained briefly, with a search. */
export default function Guide() {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const t = q.trim().toLowerCase();
  const sections = GUIDE.map((s) => ({ ...s, items: s.items.filter((i) => !t || (i.t + ' ' + i.d).toLowerCase().includes(t)) })).filter((s) => s.items.length);
  return (
    <section>
      <h2>{$t("Guida alle funzioni")}</h2>
      <TextIn className="search guide-search" type="search" placeholder={$t("Cerca una funzione")} value={q} onChange={(e) => setQ(e.target.value)} />
      {sections.map((s) => {
        const isOpen = !!t || open === s.title;
        return (
          <div key={s.title} className={isOpen ? 'guide-sec open' : 'guide-sec'}>
            <button className="guide-head" onClick={() => setOpen(open === s.title ? null : s.title)} aria-expanded={isOpen}>
              <b>{s.title}</b><ChevronDown size={18} />
            </button>
            {isOpen && (
              <dl className="guide-list">
                {s.items.map((i) => <div key={i.t}><dt>{i.t}</dt><dd>{i.d}{i.open && <><br /><button className="text-btn" onClick={() => dispatchEvent(new Event(i.open!.event))}>{i.open.label}</button></>}</dd></div>)}
              </dl>
            )}
          </div>
        );
      })}
      {!sections.length && <p className="muted small">{$t("Nessuna funzione trovata.")}</p>}
    </section>
  );
}
