import { useEffect, useState } from 'react';
import { BarChart3, X } from 'lucide-react';
import { scanNotes } from '../db';
import { getOrgs } from '../orgs';
import { setStatsOn, summary, useStudyLog } from '../studylog';
import { $t } from '../i18n';
import { toast } from '../dialogs';
import '../extras.css';

interface Behind { folder: string; name: string; due: number; done: number; deck: string }

/** Home page box (Statistiche di studio): days in a row, this week, the last 7 days and the subjects left behind. */
export default function StatsBox() {
  const { on, log } = useStudyLog();
  const [behind, setBehind] = useState<Behind[]>([]);
  const s = summary(log);
  useEffect(() => {
    if (!on) return;
    let live = true;
    void (async () => {
      const { deckOf, dueList } = await import('../study');
      const byFolder = new Map<string, { due: number; deck: string; most: number }>();
      await scanNotes((n) => {
        if (n.deletedAt || n.purged || n.secure) return null;
        const d = deckOf(n);
        if (!d) return null;
        const k = n.folder || '-', due = dueList(d).length, cur = byFolder.get(k);
        if (!cur) byFolder.set(k, { due, deck: n.id, most: due });
        else { cur.due += due; if (due > cur.most) { cur.most = due; cur.deck = n.id; } }
        return null;
      });
      const names = new Map(getOrgs().folders.map((f) => [f.id, f.name]));
      // Behind: many cards waiting and few reviewed in the last two weeks.
      const list = [...byFolder.entries()].filter(([, v]) => v.due >= 10).map(([k, v]) => ({ folder: k, name: k === '-' ? $t("Senza cartella") : names.get(k) ?? $t("Cartella"), due: v.due, done: s.folders[k] ?? 0, deck: v.deck }))
        .filter((b) => b.done < b.due).sort((a, b) => b.due - b.done - (a.due - a.done)).slice(0, 2);
      if (live) setBehind(list);
    })();
    return () => { live = false; };
  }, [on, log]); // eslint-disable-line react-hooks/exhaustive-deps
  const empty = !s.week.cards && !s.week.min && !s.streak;
  // Nothing studied yet and nothing behind: no box (it appears after the first review or Timer session).
  if (!on || (empty && !behind.length)) return null;
  const top = Math.max(1, ...s.days.map((d) => d.cards + d.min));
  const pct = s.week.cards ? Math.round((s.week.right / s.week.cards) * 100) : 0;
  return (
    <section className="stats-box" aria-label={$t("Statistiche di studio")}>
      <BarChart3 size={20} aria-hidden />
      {empty ? <span className="sb-behind">{$t("Qui vedrai i giorni di studio di fila, le carte ripassate e i minuti del Timer.")}</span> : <>
        <div className="sb-num"><b>{s.streak}</b><span>{$t("{0|giorno|giorni} di fila", [s.streak])}</span></div>
        <div className="sb-num"><b>{s.week.cards}</b><span>{$t("{0|carta|carte} in 7 giorni", [s.week.cards])}{s.week.cards ? ` · ${pct}% ${$t("giuste")}` : ''}</span></div>
        <div className="sb-num"><b>{s.week.min}</b><span>{$t("{0|minuto|minuti} di studio", [s.week.min])}</span></div>
        <div className="sb-bars" aria-hidden>{s.days.map((d) => <i key={d.key} className={d.cards + d.min ? '' : 'zero'} style={{ height: `${Math.max(6, ((d.cards + d.min) / top) * 100)}%` }} title={d.key} />)}</div>
      </>}
      {!!behind.length && <span className="sb-behind">{$t("Restano indietro:")} {behind.map((b, i) => (
        <button key={b.folder} onClick={() => dispatchEvent(new CustomEvent('open-link', { detail: { note: b.deck } }))}>{$t("{0} ({1} {1|carta|carte})", [b.name, b.due])}{i < behind.length - 1 ? ',' : ''}</button>
      ))}</span>}
      <button className="icon sb-close" onClick={() => { setStatsOn(false); toast($t("Statistiche nascoste. Si riaccendono in Impostazioni › Funzioni."), { label: $t("Annulla"), run: () => setStatsOn(true) }); }} aria-label={$t("Nascondi le statistiche")}><X size={16} /></button>
    </section>
  );
}
