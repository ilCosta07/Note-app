// Settings → Registrazioni e trascrizione: the microphone (far voice, voice filter), then the speech-to-text model
// on this device, words, automatic text. The microphone part is there also without any model.
import { useEffect, useState } from 'react';
import { Card, Seg } from './ui';
import { confirmAsk } from '../dialogs';
import { getLive, setLive } from '../livestt';
import { getMicMode, getVoiceFilter, setMicMode, setVoiceFilter, type MicMode } from '../voicefilter';
import { downloadModel, engine, getAuto, getLiveMode, getModel, getWords, listModels, modelText, removeModel, setAuto, setLiveMode, setModel, setWords, type LiveMode, type ModelInfo } from '../transcribe';
import { $t } from '../i18n';

const mb = (b: number) => `${Math.round(b / 1e6)} MB`;

export default function TranscribeSettings() {
  const [vf, setVf] = useState(getVoiceFilter);
  const [mic, setMic] = useState<MicMode>(getMicMode);
  const [models, setModels] = useState<ModelInfo[] | null>(null);
  const [avail, setAvail] = useState(true);
  const [sel, setSel] = useState(getModel);
  const [auto, setA] = useState(getAuto);
  const [live, setLv] = useState(getLive);
  const [lmode, setLm] = useState<LiveMode>(getLiveMode);
  const [words, setW] = useState(getWords);
  const refresh = async () => { const r = await listModels(); setModels(r?.models ?? []); setAvail(!!r?.available); };
  useEffect(() => {
    void refresh();
    const t = window.setInterval(() => void refresh(), 1500);
    return () => clearInterval(t);
  }, []);
  const micCard = (
    <Card id="microfono" title={$t("Microfono")} hint={$t("Registrare funziona sempre, anche senza scaricare l’IA: il modello serve solo per avere il testo.")}>
      <p className="small">{$t("Sensibilità")}</p>
      <Seg full value={mic} options={[{ id: 'normal', label: $t("Normale") }, { id: 'room', label: $t("Aula") }, { id: 'far', label: $t("Aula grande") }]} onChange={(v) => { setMic(v); setMicMode(v); }} />
      <p className="muted small">{mic === 'normal' ? $t("Il microfono come lo regola il dispositivo: adatto a chi parla vicino al tablet o al telefono.") : mic === 'room' ? $t("Alza la voce di chi parla lontano (il professore alla cattedra, anche senza microfono) fino a un volume normale; nelle pause non alza il rumore.") : $t("Come Aula, ma alza ancora di più: per aule grandi o quando sei in fondo. Il rumore di fondo si sente un po’ di più.")}</p>
      <p className="muted small">{$t("Mentre registri, le barrette accanto al tempo mostrano quanto sente il microfono: con la voce del professore se ne accendono almeno due.")}</p>
      <label className="opt">
        <span className="opt-l"><span>{$t("Voce più chiara mentre registri")}</span><small>{$t("Abbassa il rumore di fondo (banchi, aria condizionata, fruscio) e rende le consonanti più nette: con la voce alzata il rumore non sale insieme a lei. Per le registrazioni già fatte c’è “Voce più chiara” nel lettore")}</small></span>
        <input type="checkbox" className="switch" checked={vf} onChange={(e) => { setVf(e.target.checked); setVoiceFilter(e.target.checked); }} />
      </label>
    </Card>
  );
  if (!engine) return micCard;
  return (
    <>
      {micCard}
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
          <span className="opt-l"><span>{$t("Trascrizione dal vivo mentre registri")}</span><small>{$t("Sotto la barra di registrazione compare subito il testo, parola per parola; alla fine viene sostituito da quello preciso")}</small></span>
          <input type="checkbox" className="switch" checked={live} onChange={(e) => { setLv(e.target.checked); setLive(e.target.checked); }} />
        </label>
        {live && <>
          <p className="small">{$t("Testo dal vivo")}</p>
          <Seg full value={lmode} options={[{ id: 'auto', label: $t("Automatico") }, { id: 'fast', label: $t("Più veloce") }, { id: 'precise', label: $t("Più preciso") }]} onChange={(v) => { setLm(v); setLiveMode(v); }} />
          <p className="muted small">{lmode === 'auto' ? $t("Sceglie da solo in base alla velocità del dispositivo: Small se riesce a stare al passo, altrimenti Base.") : lmode === 'fast' ? $t("Base: le parole arrivano quasi subito; ogni frase viene riletta e corretta con Small nelle pause.") : $t("Small: circa la metà delle parole sbagliate, ma il testo arriva due o tre secondi dopo (di più sui tablet lenti).")}</p>
          <p className="muted small">{$t("Servono i modelli Base e Small scaricati qui sopra.")}</p>
        </>}
        <p className="small">{$t("Parole che si sentono spesso")}</p>
        <textarea className="stt-words" rows={2} value={words} placeholder={$t("Nomi, termini tecnici, sigle… separati da virgole")} onChange={(e) => { setW(e.target.value); setWords(e.target.value); }} />
        <p className="muted small">{$t("Aiutano a scriverle giuste. Anche il titolo della nota viene usato come suggerimento.")}</p>
      </Card>
    </>
  );
}
