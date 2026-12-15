import { useEffect, useState } from 'react';
import { Copy, Volume2, X } from 'lucide-react';
import { canSpeak, speak } from '../speak';
import { $t } from '../i18n';
import { TextArea } from './TextField';

/** Text read from the selection: edit it, copy it, or put it in the note. */
export default function TextResult({ res, onClose, onSticky, onAppend }: { res: { busy: boolean; text: string }; onClose: () => void; onSticky: (t: string) => void; onAppend: (t: string) => void }) {
  const [t, setT] = useState(res.text);
  useEffect(() => setT(res.text), [res.text]);
  return (
    <div className="sheet-backdrop" onPointerDown={(e) => { e.stopPropagation(); onClose(); }}>
      <div className="sheet" onPointerDown={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="panel-head"><b>{$t("Testo riconosciuto")}</b><button className="icon small" onClick={onClose} aria-label={$t("Chiudi")}><X size={18} /></button></div>
        {res.busy ? <p className="muted">{$t("Leggo il testo… (la prima volta scarica i dati della lingua)")}</p> : (
          <>
            <TextArea className="text-result" value={t} onChange={(e) => setT(e.target.value)} rows={8} />
            <div className="row">
              <button className="btn" onClick={() => navigator.clipboard?.writeText(t)}><Copy size={15} /> {$t("Copia")}</button>
              <button className="btn" onClick={() => onSticky(t)}>{$t("Metti in un post-it")}</button>
              <button className="btn" onClick={() => onAppend(t)}>{$t("Aggiungi alla nota come testo")}</button>
              {canSpeak() && <button className="btn" onClick={() => void speak(t, { title: $t("Testo riconosciuto") })}><Volume2 size={15} /> {$t("Leggi ad alta voce")}</button>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
