import { useEffect, useRef, useState } from 'react';
import { Pause, Play, SkipBack, SkipForward, X } from 'lucide-react';
import { getSpeakPrefs, onSpeak, pauseSpeak, resumeSpeak, setSpeakPrefs, skipSpeak, speakState, stopSpeak } from '../speak';
import { $t } from '../i18n';
import { useAboveCase } from '../abovecase';
import '../extras.css';

const RATES = [0.75, 1, 1.25, 1.5, 1.75];

/** The small bar of reading aloud: the sentence being read, back, pause / play, forward, speed, close. */
export default function SpeakBar() {
  const [, force] = useState(0);
  useEffect(() => onSpeak(() => force((x) => x + 1)), []);
  const s = speakState();
  const bar = useRef<HTMLDivElement>(null);
  const bottom = useAboveCase(bar, !!s.pieces.length);
  if (!s.pieces.length) return null;
  const rate = getSpeakPrefs().rate;
  return (
    <div ref={bar} className="speak-bar" style={{ bottom }} role="region" aria-label={$t("Lettura ad alta voce")}>
      <button className="icon" onClick={() => skipSpeak(-1)} aria-label={$t("Frase prima")}><SkipBack size={18} /></button>
      {s.playing
        ? <button className="icon" onClick={pauseSpeak} aria-label={$t("Pausa")}><Pause size={20} /></button>
        : <button className="icon" onClick={resumeSpeak} aria-label={$t("Continua")}><Play size={20} /></button>}
      <button className="icon" onClick={() => skipSpeak(1)} aria-label={$t("Frase dopo")}><SkipForward size={18} /></button>
      <span className="sp-text" title={s.pieces[s.i]}>
        {s.error === 'no-voice' ? $t("Manca la voce per questa lingua: si scarica nelle impostazioni di sintesi vocale del telefono.")
          : s.error ? $t("La lettura si è fermata: riprova.")
          : `${s.title ? s.title + ' · ' : ''}${s.i + 1}/${s.pieces.length} · ${s.pieces[s.i]}`}
      </span>
      <select value={rate} aria-label={$t("Velocità")} onChange={(e) => { setSpeakPrefs({ rate: +e.target.value }); if (s.playing) resumeSpeak(); }}>
        {RATES.map((r) => <option key={r} value={r}>{String(r).replace('.', ',')}×</option>)}
      </select>
      <button className="icon" onClick={stopSpeak} aria-label={$t("Chiudi")}><X size={18} /></button>
    </div>
  );
}
