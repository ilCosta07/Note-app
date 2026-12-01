// Settings → Trascrizione: the speech-to-text model on this device, language, words, automatic text.
import { useEffect, useState } from 'react';
import { Card, Seg } from './ui';
import { confirmAsk } from '../dialogs';
import { getLive, setLive } from '../livestt';
import { getVoiceFilter, setVoiceFilter } from '../voicefilter';
import { downloadModel, engine, getAuto, getLang, getModel, getWords, listModels, modelText, removeModel, setAuto, setLang, setModel, setWords, type ModelInfo } from '../transcribe';
import { $t } from '../i18n';

const mb = (b: number) => `${Math.round(b / 1e6)} MB`;

export default function TranscribeSettings() {
  const [vf, setVf] = useState(getVoiceFilter);
  const [models, setModels] = useState<ModelInfo[] | null>(null);
  const [avail, setAvail] = useState(true);
  const [sel, setSel] = useState(getModel);
  const [lang, setL] = useState(getLang);
  const [auto, setA] = useState(getAuto);
  const [live, setLv] = useState(getLive);
  const [words, setW] = useState(getWords);
  const refresh = async () => { const r = await listModels(); setModels(r?.models ?? []); setAvail(!!r?.available); };
  useEffect(() => {
    void refresh();
    const t = window.setInterval(() => void refresh(), 1500);
    return () => clearInterval(t);
  }, []);
  if (!engine) return null;
  return (
    <>
      <Card id="trascrizione" title={$t("Trascrizione delle registrazioni")} hint={$t("Trasforma in testo quello che si dice nelle registrazioni e negli audio o video importati. Funziona sul dispositivo, senza internet: l’audio non esce mai. Basato su Registratore Lezioni.")}>
        {!avail && <p className="muted small">{$t("Su questo PC la trascrizione non è disponibile in questa versione dell’app.")}</p>}
        {models?.map((m) => {
          const t = modelText(m.id);
          return (
            <div key={m.id} className={`stt-model${sel === m.id ? ' on' : ''}`}>
              <label className="stt-pick">
                <input type="radio" name="stt-model" checked={sel === m.id} onChange={() => { setSel(m.id); setModel(m.id); }} />
                <span><b>{t.name}</b> · {mb(m.size)}<small>{t.desc}</small></span>
              </label>
              {m.state === 'ready' && <button className="btn small" onClick={async () => { if (await confirmAsk($t("Eliminare il modello {0} dal dispositivo?", [t.name]))) { await removeModel(m.id); void refresh(); } }}>{$t("Elimina")}</button>}
              {m.state === 'downloading' && <span className="muted small">{$t("Scarico… {0}%", [Math.round((m.bytes / m.size) * 100)])}</span>}
              {(m.state === 'none' || m.state === 'broken') && <button className="btn small primary" onClick={async () => { await downloadModel(m.id); setSel(m.id); setModel(m.id); void refresh(); }}>{$t("Scarica")}</button>}
            </div>
          );
        })}
      </Card>
      <Card id="trascrizione-opzioni" title={$t("Come trascrivere")}>
        <label className="opt">
          <span className="opt-l"><span>{$t("Trascrivi da sola le registrazioni")}</span><small>{$t("Quando fermi una registrazione o importi un audio, il testo viene preparato subito (se il modello è sul dispositivo)")}</small></span>
          <input type="checkbox" className="switch" checked={auto} onChange={(e) => { setA(e.target.checked); setAuto(e.target.checked); }} />
        </label>
        <label className="opt">
          <span className="opt-l"><span>{$t("Trascrizione dal vivo mentre registri")}</span><small>{$t("Sotto la barra di registrazione compare subito il testo, fatto con il modello più veloce che hai (Base, se c’è); alla fine viene sostituito da quello preciso")}</small></span>
          <input type="checkbox" className="switch" checked={live} onChange={(e) => { setLv(e.target.checked); setLive(e.target.checked); }} />
        </label>
        <label className="opt">
          <span className="opt-l"><span>{$t("Voce più chiara mentre registri")}</span><small>{$t("Taglia i rumori bassi (banchi, aria condizionata) e il fruscio, e avvicina la voce lontana del professore. Per le registrazioni già fatte c’è “Voce più chiara” nel lettore")}</small></span>
          <input type="checkbox" className="switch" checked={vf} onChange={(e) => { setVf(e.target.checked); setVoiceFilter(e.target.checked); }} />
        </label>
        <p className="small">{$t("Lingua parlata")}</p>
        <Seg full value={lang} options={[{ id: 'it', label: $t("Italiano") }, { id: 'en', label: $t("Inglese") }, { id: 'auto', label: $t("Riconosci da sola") }]} onChange={(v) => { setL(v); setLang(v); }} />
        <p className="small">{$t("Parole che si sentono spesso")}</p>
        <textarea className="stt-words" rows={2} value={words} placeholder={$t("Nomi, termini tecnici, sigle… separati da virgole")} onChange={(e) => { setW(e.target.value); setWords(e.target.value); }} />
        <p className="muted small">{$t("Aiutano a scriverle giuste. Anche il titolo della nota viene usato come suggerimento.")}</p>
      </Card>
    </>
  );
}
