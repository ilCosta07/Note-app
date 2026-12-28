// Impostazioni → Funzioni → Studio: the four study helpers of 1.9.03 (each can be turned off).
// Promemoria e avvisi, Leggi ad alta voce, Scansione di fogli, Statistiche di studio.
import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Card, Opt, Seg } from './ui';
import { $t } from '../i18n';
import { askNotifyPermission, exactAlarmsOff, getNotifyPrefs, openExactAlarmSetting, setNotifyPrefs, type NotifyPrefs } from '../notify';
import { getSpeakPrefs, sayNow, setSpeakPrefs, type SpeakPrefs } from '../speak';
import { getScanOn, setScanOn } from '../scan';
import { getStatsOn, setStatsOn } from '../studylog';
import { getKeysOn, getLettersOn, setKeysOn, setLettersOn } from '../shortcuts';

function Switch({ title, hint, on, set }: { title: string; hint?: string; on: boolean; set: (on: boolean) => void }) {
  return (
    <label className="opt">
      <span className="opt-l"><span>{title}</span>{hint && <small>{hint}</small>}</span>
      <input type="checkbox" className="switch" checked={on} onChange={(e) => set(e.target.checked)} />
    </label>
  );
}

export function NotifyCard() {
  const [p, setP] = useState<NotifyPrefs>(getNotifyPrefs);
  const [denied, setDenied] = useState(false);
  const [late, setLate] = useState(false);
  const put = (x: Partial<NotifyPrefs>) => { setNotifyPrefs(x); setP(getNotifyPrefs()); };
  useEffect(() => { if (p.on) void exactAlarmsOff().then(setLate); }, [p.on]);
  const turn = async (on: boolean) => {
    if (on) {
      const ok = await askNotifyPermission();
      setDenied(!ok);
      if (!ok) return;
    }
    put({ on });
  };
  return (
    <Card id="avvisi" title={$t("Promemoria e avvisi")} hint={$t("Notifiche preparate sul dispositivo, anche ad app chiusa. Niente passa da internet.")}>
      <Switch title={$t("Attiva i promemoria")} hint={$t("Un promemoria con ora sui segni delle note, il ripasso del giorno, gli esami e le lezioni")} on={p.on} set={(v) => void turn(v)} />
      {denied && <p className="set-hint">{$t("Le notifiche sono bloccate: consentile nelle impostazioni del sistema per questa app, poi riprova.")}</p>}
      {p.on && <>
        <Switch title={$t("Promemoria sui segni")} hint={$t("Tocca un segno su una pagina (stella, punto di domanda…) e scegli «Quando»")} on={p.marks} set={(marks) => put({ marks })} />
        <Switch title={$t("Carte da ripassare")} hint={$t("Una volta al giorno, se un mazzo ha carte in scadenza")} on={p.review} set={(review) => put({ review })} />
        {p.review && <Opt label={$t("Ora del ripasso")}>
          <select className="select" value={p.reviewHour} onChange={(e) => put({ reviewHour: +e.target.value })}>
            {[7, 8, 9, 12, 14, 16, 17, 18, 19, 20, 21].map((h) => <option key={h} value={h}>{`${h}:00`}</option>)}
          </select>
        </Opt>}
        <Switch title={$t("Esami in arrivo")} hint={$t("Una settimana prima e il giorno prima della data d’esame di un mazzo")} on={p.exam} set={(exam) => put({ exam })} />
        <Switch title={$t("Prima di ogni lezione")} hint={$t("Dall’orario delle lezioni, con l’aula")} on={p.lessons} set={(lessons) => put({ lessons })} />
        {p.lessons && <Opt label={$t("Quanto prima")}>
          <Seg value={p.lessonMin} options={[5, 10, 15, 30].map((m) => ({ id: m, label: `${m} min` }))} onChange={(lessonMin) => put({ lessonMin })} />
        </Opt>}
        {late && <div className="opt">
          <span className="opt-l"><span>{$t("Avvisi puntuali")}</span><small>{$t("Android ha spento le sveglie esatte per l’app: gli avvisi possono arrivare qualche minuto dopo.")}</small></span>
          <button className="btn" onClick={() => void openExactAlarmSetting().then(() => exactAlarmsOff()).then(setLate)}>{$t("Consenti")}</button>
        </div>}
      </>}
    </Card>
  );
}

export function SpeakCard() {
  const [p, setP] = useState<SpeakPrefs>(getSpeakPrefs);
  const put = (x: Partial<SpeakPrefs>) => { setSpeakPrefs(x); setP(getSpeakPrefs()); };
  const engine = Capacitor.getPlatform() === 'android' || typeof speechSynthesis !== 'undefined';
  return (
    <Card id="voce" title={$t("Leggi ad alta voce")} hint={$t("Con la voce del sistema, senza internet: le note (anche il testo scritto a mano), le risposte dell’IA e le flashcard.")}>
      <Switch title={$t("Leggi ad alta voce")} hint={$t("Nel menu della nota in alto a destra e accanto alle risposte. Pausa, frase prima e dopo, velocità.")} on={p.on} set={(on) => put({ on })} />
      {!engine && <p className="set-hint">{$t("Su questo dispositivo non c’è una voce di sistema.")}</p>}
      {p.on && engine && <>
        <Opt label={$t("Velocità")}>
          <Seg value={p.rate} options={[0.75, 1, 1.25, 1.5].map((r) => ({ id: r, label: `${String(r).replace('.', ',')}×` }))} onChange={(rate) => put({ rate })} />
        </Opt>
        <div className="opt"><span className="opt-l"><span>{$t("Prova la voce")}</span></span>
          <button className="btn" onClick={() => void sayNow($t("Questa è la voce che legge le tue note."))}>{$t("Ascolta")}</button>
        </div>
      </>}
    </Card>
  );
}

export function ScanCard() {
  const [on, setOn] = useState(getScanOn);
  return (
    <Card id="scansione" title={$t("Scansione di fogli")} hint={$t("Fotografa un foglio, una fotocopia o la lavagna: l’app lo raddrizza, toglie le ombre e ne fa una nota su cui scrivere.")}>
      <Switch title={$t("Scansiona fogli")} hint={$t("Nel menu + della pagina iniziale")} on={on} set={(v) => { setScanOn(v); setOn(v); }} />
      {on && <div className="opt"><span className="opt-l"><span>{$t("Prova adesso")}</span></span>
        <button className="btn" onClick={() => dispatchEvent(new Event('open-scan'))}>{$t("Scansiona")}</button>
      </div>}
    </Card>
  );
}

export function StatsCard() {
  const [on, setOn] = useState(getStatsOn);
  const [cleared, setCleared] = useState(false);
  return (
    <Card id="statistiche" title={$t("Statistiche di studio")} hint={$t("Solo su questo dispositivo: giorni di fila, carte ripassate, minuti del Timer e materie rimaste indietro.")}>
      <Switch title={$t("Statistiche nella pagina iniziale")} on={on} set={(v) => { setStatsOn(v); setOn(v); }} />
      <div className="opt"><span className="opt-l"><span>{$t("Azzera le statistiche")}</span><small>{cleared ? $t("Fatto: si riparte da oggi.") : $t("Le carte e le note restano come sono")}</small></span>
        <button className="btn" disabled={cleared} onClick={() => { try { localStorage.removeItem('studyLog'); } catch { /* ignore */ } dispatchEvent(new Event('studylog')); setCleared(true); }}>{$t("Azzera")}</button>
      </div>
    </Card>
  );
}

export function KeysCard() {
  const [on, setOn] = useState(getKeysOn);
  const [letters, setLetters] = useState(getLettersOn);
  return (
    <Card id="tasti" title={$t("Scorciatoie da tastiera")} hint={$t("Per chi usa l’app al PC: un tasto per ogni strumento, Canc, Ctrl+N. Annulla, copia, incolla, cerca e zoom funzionano sempre.")}>
      <Switch title={$t("Scorciatoie da tastiera")} hint={$t("Canc elimina ciò che è selezionato, Ctrl+N crea una nota rapida, F1 apre l’elenco")} on={on} set={(v) => { setKeysOn(v); setOn(v); }} />
      {on && <Switch title={$t("Un tasto per strumento")} hint={$t("P penna, E evidenziatore, G gomma, L lazo; mai mentre scrivi in un campo di testo")} on={letters} set={(v) => { setLettersOn(v); setLetters(v); }} />}
      <div className="opt"><span className="opt-l"><span>{$t("Tutte le scorciatoie")}</span></span>
        <button className="btn" onClick={() => dispatchEvent(new Event('open-shortcuts'))}>{$t("Mostra")}</button>
      </div>
    </Card>
  );
}
