import { useEffect, useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { gemmaDownload, gemmaOnDevice, gemmaOnPc, gemmaRemove, gemmaStatus, gemmaUseCpu, type GemmaStatus } from '../gemma';
import { confirmAsk } from '../dialogs';
import { Card } from './ui';
import { getReadyNotice, setReadyNotice } from '../modelwatch';
import { $t, decSep } from '../i18n';

const gb = (b: number) => (b / 1e9).toFixed(1).replace('.', decSep());

/** Gemma on the device: download once (about 2.6 GB), then it works offline. */
export default function AiCard() {
  const [st, setSt] = useState<GemmaStatus | null>(null);
  // 1.9.03: the Wi-Fi choice is remembered.
  const [wifi, setWifiState] = useState(() => { try { return localStorage.getItem('aiWifiOnly') !== '0'; } catch { return true; } });
  const setWifi = (v: boolean) => { setWifiState(v); try { localStorage.setItem('aiWifiOnly', v ? '1' : '0'); } catch { /* ignore */ } };
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState(getReadyNotice);
  // The handwriting reader on the PC (and, by choice, on Android) is Gemma: tell it when Gemma is ready.
  const refresh = () => void gemmaStatus().then((x) => { setSt(x); void import('../textrec').then((m) => m.setGemmaOk(x?.state === 'ready')); });
  useEffect(refresh, []);
  // While it downloads or is being checked, show the progress.
  useEffect(() => {
    if (st?.state !== 'downloading' && st?.state !== 'verifying') return;
    const t = setInterval(refresh, 1000);
    return () => clearInterval(t);
  }, [st?.state]);

  const hint = $t("Legge gli esercizi scritti a mano (tocca Risolvi accanto al calcolo, o selezionalo col lazo), imposta i problemi a parole e spiega i passaggi. I calcoli li fa sempre il motore di calcolo, quindi il risultato è esatto. Funziona sul dispositivo: niente internet, niente costi, nulla viene inviato.");
  if (!gemmaOnDevice) {
    return <Card id="ia" title={$t("Intelligenza artificiale sul dispositivo")} hint={hint}><p className="muted small">{$t("Per ora è disponibile nell’app Android.")}</p></Card>;
  }
  if (!st) return <Card id="ia" title={$t("Intelligenza artificiale sul dispositivo")} hint={hint}><p className="muted small">…</p></Card>;
  const pct = st.total ? Math.min(100, Math.round((st.bytes / st.total) * 100)) : 0;
  return (
    <Card id="ia" title={$t("Intelligenza artificiale sul dispositivo")} hint={hint}>
      {!st.supported ? (
        <p className="muted small">{gemmaOnPc ? $t("Questo computer non ha abbastanza memoria per l’IA (servono almeno 8 GB di RAM). La calcolatrice funziona lo stesso.") : $t("Questo dispositivo non ha abbastanza memoria per l’IA (servono almeno 6 GB di RAM). La calcolatrice funziona lo stesso.")}</p>
      ) : st.state === 'ready' ? (
        <>
          <p className="ai-ok">{$t("Gemma è pronta e funziona senza internet.")}{st.backend && <span className="muted small"> · {st.backend === 'gpu' ? $t("usa la GPU") : $t("usa il processore")}</span>}</p>
          {!gemmaOnPc && (
            // Some tablets' graphics chips never answer: the processor is slower but works everywhere.
            // Chosen by itself when the GPU gets stuck; it can be changed here.
            <label className="opt">
              <span className="opt-l"><span>{$t("Usa solo il processore")}</span><small>{$t("Più lento ma funziona su tutti i dispositivi. Si attiva da solo se la scheda grafica non risponde.")}</small></span>
              <input type="checkbox" className="switch" checked={!!st.cpu} onChange={async (e) => { setErr(''); try { await gemmaUseCpu(e.target.checked); } catch (x) { setErr(x instanceof Error ? x.message : String(x)); } refresh(); }} />
            </label>
          )}
          {st.lastError && <p className="muted small">{$t("Ultimo errore dell’IA: {0}", [st.lastError])}</p>}
          {err && <p className="mp-error small">{err}</p>}
          <button className="btn" onClick={async () => { if (await confirmAsk($t("Eliminare Gemma da questo dispositivo? Potrai scaricarla di nuovo quando vuoi."), { ok: $t("Elimina") })) { await gemmaRemove(); refresh(); } }}>
            <Trash2 size={16} /> {$t("Elimina (libera {0} GB)", [gb(st.total)])}</button>
        </>
      ) : st.state === 'downloading' ? (
        <>
          <div className="ai-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${pct}%` }} /></div>
          <p className="muted small">{gb(st.bytes)} / {gb(st.total)} GB · {pct}%{st.paused ? ' · ' + $t("in attesa della rete (o del Wi-Fi)") : ''}</p>
          <p className="muted small">{gemmaOnPc ? $t("Tieni l’app aperta finché il download non finisce.") : $t("Puoi chiudere l’app: il download continua e lo vedi nelle notifiche.")}</p>
          <button className="btn" onClick={async () => { await gemmaRemove(); refresh(); }}>{$t("Annulla")}</button>
        </>
      ) : st.state === 'verifying' ? (
        <p className="muted small">{$t("Controllo il file scaricato… (un minuto circa)")}</p>
      ) : (
        <>
          {st.state === 'broken' && <p className="mp-error small">{$t("Il download non è riuscito o il file era danneggiato: riprova.")}</p>}
          <label className="opt">
            <span className="opt-l"><span>{$t("Avvisami quando è pronta")}</span><small>{$t("Finito il download e il controllo, un avviso nell’app con un breve tutorial")}</small></span>
            <input type="checkbox" className="switch" checked={notice} onChange={(e) => { setNotice(e.target.checked); setReadyNotice(e.target.checked); }} />
          </label>
          {!gemmaOnPc && <label className="opt">
            <span className="opt-l"><span>{$t("Scarica solo con il Wi-Fi")}</span></span>
            <input type="checkbox" className="switch" checked={wifi} onChange={(e) => setWifi(e.target.checked)} />
          </label>}
          <button className="btn primary" onClick={async () => {
            setErr('');
            // On the PC the call lasts as long as the download: the progress is read meanwhile.
            try { const p = gemmaDownload(wifi, $t("Intelligenza artificiale per le note")); setTimeout(refresh, 600); await p; refresh(); }
            catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
          }}><Download size={16} /> {$t("Scarica Gemma ({0} GB)", [gb(st.total)])}</button>
          <p className="muted small">{$t("Gemma 4 E2B di Google, licenza Apache 2.0, dalla pagina dei modelli di questa app. Si scarica una volta sola; poi funziona senza internet e puoi eliminarla quando vuoi.")}</p>
          {err && <p className="mp-error small">{err}</p>}
        </>
      )}
    </Card>
  );
}
