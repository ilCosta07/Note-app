import { X } from 'lucide-react';
import { $t } from '../i18n';
import { getKeysOn, getLettersOn, SHORTCUTS } from '../shortcuts';
import '../extras.css';

/** The list of the keyboard shortcuts (F1, the guide, Impostazioni → Funzioni). The ones turned off are not shown. */
export default function ShortcutsSheet({ onClose }: { onClose: () => void }) {
  const all = getKeysOn(), letters = all && getLettersOn();
  const groups = SHORTCUTS.map((g) => ({ ...g, rows: g.rows.filter((r) => !r.opt || (r.opt === 'all' ? all : letters)) })).filter((g) => g.rows.length);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet keys-sheet" role="dialog" aria-label={$t("Scorciatoie da tastiera")} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head"><b>{$t("Scorciatoie da tastiera")}</b><button className="icon" onClick={onClose} aria-label={$t("Chiudi")}><X size={20} /></button></div>
        {groups.map((g) => (
          <section key={g.title}>
            <h3>{g.title}</h3>
            <dl>{g.rows.map((r) => <div key={r.text}><dt>{r.text}</dt><dd>{r.keys.map((k) => <kbd key={k}>{k}</kbd>)}</dd></div>)}</dl>
          </section>
        ))}
      </div>
    </div>
  );
}
