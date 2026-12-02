// Settings → Orario delle lezioni: the week's lessons (day, time, subject, room, folder for the notes).
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Card } from './ui';
import { DAYS, setLessons, useLessons, type Lesson } from '../timetable';
import { useOrgs } from '../orgs';
import { $t } from '../i18n';

export default function TimetableSettings() {
  const lessons = useLessons();
  const orgs = useOrgs();
  const [f, setF] = useState<Omit<Lesson, 'id'>>({ day: 1, start: '09:00', end: '11:00', subject: '', room: '', folder: '' });
  const sorted = [...lessons].sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
  const add = () => {
    if (!f.subject.trim() || f.end <= f.start) return;
    setLessons([...lessons, { ...f, id: Math.random().toString(36).slice(2, 10), subject: f.subject.trim(), room: f.room?.trim() || undefined, folder: f.folder || undefined }]);
    setF({ ...f, subject: '', room: '' });
  };
  return (
    <Card id="orario" title={$t("Orario delle lezioni")} hint={$t("All’ora di una lezione la schermata iniziale mostra “Appunti della lezione” (apre o crea la nota di oggi nella cartella della materia) e “Registra”.")}>
      {sorted.length === 0 && <p className="muted small">{$t("Nessuna lezione: aggiungi la prima qui sotto.")}</p>}
      {sorted.map((l) => (
        <div key={l.id} className="tt-row">
          <span><b>{DAYS[l.day - 1]}</b> {l.start}–{l.end} · {l.subject}{l.room ? ` · ${$t("aula {0}", [l.room])}` : ''}{l.folder ? ` · ${orgs.folders.find((x) => x.id === l.folder)?.name ?? ''}` : ''}</span>
          <button className="icon small" onClick={() => setLessons(lessons.filter((x) => x.id !== l.id))} aria-label={$t("Togli la lezione")} title={$t("Togli la lezione")}><Trash2 size={15} /></button>
        </div>
      ))}
      <div className="tt-form">
        <select value={f.day} onChange={(e) => setF({ ...f, day: +e.target.value })} aria-label={$t("Giorno")}>{DAYS.map((d, i) => <option key={d} value={i + 1}>{d}</option>)}</select>
        <input type="time" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} aria-label={$t("Inizio")} />
        <input type="time" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} aria-label={$t("Fine")} />
        <input value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} placeholder={$t("Materia")} aria-label={$t("Materia")} />
        <input value={f.room} onChange={(e) => setF({ ...f, room: e.target.value })} placeholder={$t("Aula (facoltativa)")} aria-label={$t("Aula")} />
        <select value={f.folder} onChange={(e) => setF({ ...f, folder: e.target.value })} aria-label={$t("Cartella degli appunti")}>
          <option value="">{$t("Nessuna cartella")}</option>
          {orgs.folders.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      </div>
      <button className="btn primary" disabled={!f.subject.trim() || f.end <= f.start} onClick={add} style={{ marginTop: 8 }}><Plus size={16} /> {$t("Aggiungi la lezione")}</button>
    </Card>
  );
}
