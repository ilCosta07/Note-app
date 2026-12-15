// "Collaudo": every function of the app (from the guide) with Funziona / Non funziona / Da migliorare and a note.
// Saved on this device; the summary can be copied or shared to send it back.
import { useMemo, useState } from 'react';
import { Check, Copy, Share2, ThumbsDown, TriangleAlert, RotateCcw } from 'lucide-react';
import { GUIDE } from '../guide';
import { $t } from '../i18n';
import { confirmAsk, toast } from '../dialogs';
import { Capacitor } from '@capacitor/core';
import { TextArea } from './TextField';

type State = 'ok' | 'ko' | 'meh';
interface Mark { s?: State; note?: string; at?: number }
const KEY = 'collaudo';
const load = (): Record<string, Mark> => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
const save = (m: Record<string, Mark>) => { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* ignore */ } };
const LABEL: Record<State, () => string> = { ok: () => $t("Funziona"), ko: () => $t("Non funziona"), meh: () => $t("Da migliorare") };

export default function Collaudo() {
  const [marks, setMarks] = useState(load);
  const [filter, setFilter] = useState<'all' | 'todo' | State>('all');
  const [open, setOpen] = useState<string | null>(null);
  const items = useMemo(() => GUIDE.flatMap((sec) => sec.items.map((it) => ({ key: `${sec.title} › ${it.t}`, sec: sec.title, ...it }))), []);
  const set = (k: string, m: Mark) => { const n = { ...marks, [k]: { ...marks[k], ...m, at: Date.now() } }; setMarks(n); save(n); };
  const count = (s: State) => items.filter((i) => marks[i.key]?.s === s).length;
  const done = items.filter((i) => marks[i.key]?.s).length;
  const shown = items.filter((i) => filter === 'all' || (filter === 'todo' ? !marks[i.key]?.s : marks[i.key]?.s === filter));

  const report = () => {
    const dev = Capacitor.getPlatform() === 'android' ? 'Android' : (globalThis as { desktop?: unknown }).desktop ? 'PC' : 'Browser';
    const lines = [`Collaudo Note ${import.meta.env.VITE_APP_VERSION ?? ''} · ${dev} · ${new Date().toLocaleString()}`, `Provate ${done} di ${items.length}: ${count('ok')} funzionano, ${count('ko')} non funzionano, ${count('meh')} da migliorare.`, ''];
    for (const s of ['ko', 'meh', 'ok'] as State[]) {
      const list = items.filter((i) => marks[i.key]?.s === s);
      if (!list.length) continue;
      lines.push(`== ${LABEL[s]().toUpperCase()} ==`);
      for (const i of list) lines.push(`- ${i.key}${marks[i.key]?.note ? `: ${marks[i.key]!.note}` : ''}`);
      lines.push('');
    }
    return lines.join('\n');
  };

  let lastSec = '';
  return (
    <div className="collaudo">
      <div className="cl-top">
        <p className="set-hint">{$t("Prova le funzioni una alla volta e segna com’è andata. Con “Non funziona” o “Da migliorare” scrivi cosa è successo. Poi copia il resoconto e mandamelo.")}</p>
        <div className="cl-bar"><i className="ok" style={{ width: `${(count('ok') / items.length) * 100}%` }} /><i className="meh" style={{ width: `${(count('meh') / items.length) * 100}%` }} /><i className="ko" style={{ width: `${(count('ko') / items.length) * 100}%` }} /></div>
        <p className="muted small">{$t("Provate {0} di {1} · {2} funzionano · {3} non funzionano · {4} da migliorare", [done, items.length, count('ok'), count('ko'), count('meh')])}</p>
        <div className="cl-filters">
          {([['all', $t("Tutte")], ['todo', $t("Da provare")], ['ko', $t("Non funziona")], ['meh', $t("Da migliorare")], ['ok', $t("Funziona")]] as const).map(([id, l]) => (
            <button key={id} className={filter === id ? 'chip on' : 'chip'} onClick={() => setFilter(id)}>{l}</button>
          ))}
        </div>
        <div className="row">
          <button className="btn primary" disabled={!done} onClick={async () => { try { await navigator.clipboard.writeText(report()); toast($t("Resoconto copiato")); } catch { toast($t("Non riesco a copiare: usa Condividi")); } }}><Copy size={16} /> {$t("Copia il resoconto")}</button>
          <button className="btn" disabled={!done} onClick={async () => { const { shareFile } = await import('../exporter'); await shareFile(new Blob([report()], { type: 'text/plain' }), $t("Collaudo"), 'txt'); }}><Share2 size={16} /> {$t("Condividi")}</button>
          <button className="btn" disabled={!done} onClick={async () => { if (await confirmAsk($t("Cancellare tutti i segni del collaudo?"), { danger: true, ok: $t("Cancella") })) { setMarks({}); save({}); } }}><RotateCcw size={16} /> {$t("Ricomincia")}</button>
        </div>
      </div>
      <ul className="cl-list">
        {shown.map((i) => {
          const m = marks[i.key] ?? {};
          const head = i.sec !== lastSec ? (lastSec = i.sec) : null;
          return (
            <li key={i.key}>
              {head && <p className="set-sub cl-sec">{head}</p>}
              <div className={`cl-item ${m.s ?? ''}`}>
                <button className="cl-name" onClick={() => setOpen(open === i.key ? null : i.key)} aria-expanded={open === i.key}><b>{i.t}</b>{m.note && <span className="muted small"> · {m.note}</span>}</button>
                <div className="cl-btns" role="group" aria-label={i.t}>
                  <button className={m.s === 'ok' ? 'on ok' : ''} onClick={() => set(i.key, { s: m.s === 'ok' ? undefined : 'ok' })} title={LABEL.ok()} aria-label={LABEL.ok()}><Check size={17} /></button>
                  <button className={m.s === 'meh' ? 'on meh' : ''} onClick={() => { set(i.key, { s: m.s === 'meh' ? undefined : 'meh' }); setOpen(i.key); }} title={LABEL.meh()} aria-label={LABEL.meh()}><TriangleAlert size={17} /></button>
                  <button className={m.s === 'ko' ? 'on ko' : ''} onClick={() => { set(i.key, { s: m.s === 'ko' ? undefined : 'ko' }); setOpen(i.key); }} title={LABEL.ko()} aria-label={LABEL.ko()}><ThumbsDown size={17} /></button>
                </div>
                {open === i.key && <div className="cl-more">
                  <p className="muted small">{i.d}</p>
                  <TextArea rows={2} value={m.note ?? ''} onChange={(e) => set(i.key, { note: e.target.value })} placeholder={$t("Cosa è successo? Cosa miglioreresti?")} aria-label={$t("Nota")} />
                </div>}
              </div>
            </li>
          );
        })}
        {!shown.length && <li className="muted small">{$t("Nessuna funzione in questo elenco.")}</li>}
      </ul>
    </div>
  );
}
