// Settings → Orario delle lezioni (1.9.03): the week as a calendar, like Google Calendar. Tap an empty hour to add
// a lesson there, tap a lesson to change or remove it, drag it to another hour or day, drag its lower edge to
// make it longer or shorter (steps of 15 minutes). The old list stays below, for reading at a glance.
import { colorName } from './colors';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarPlus, Plus, Trash2, X, CopyPlus } from 'lucide-react';
import { Card } from './ui';
import { DAYS, setLessons, useLessons, type Lesson } from '../timetable';
import { useOrgs } from '../orgs';
import { $t } from '../i18n';
import { useBackClose } from '../backkey';
import { TextIn } from './TextField';
import '../extras.css';
import { textOn } from '../contrast';

const STEP = 15; // minutes
const COLORS = ['#5b8def', '#e0795a', '#3fa780', '#b07ad8', '#d9a23c', '#d0607f', '#4fa9b8', '#8c9a4f'];
const toMin = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const toHHMM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
/** The same subject always gets the same colour (unless one was chosen). */
export const lessonColor = (l: Pick<Lesson, 'subject' | 'color'>) => {
  if (l.color) return l.color;
  let h = 0;
  for (const c of l.subject.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
};
/** One colour per subject: two subjects whose name gives the same colour get different ones, while there are free colours. */
const subjectColors = (lessons: Lesson[]) => {
  const key = (l: Lesson) => l.subject.trim().toLowerCase();
  const out = new Map<string, string>();
  for (const l of lessons) if (l.color && !out.has(key(l))) out.set(key(l), l.color);
  const used = new Set(out.values());
  for (const k of [...new Set(lessons.map(key))].sort()) {
    if (out.has(k)) continue;
    const at = COLORS.indexOf(lessonColor({ subject: k }));
    const c = COLORS.map((_, i) => COLORS[(at + i) % COLORS.length]).find((x) => !used.has(x)) ?? COLORS[at];
    out.set(k, c); used.add(c);
  }
  return (l: Lesson) => l.color || out.get(key(l)) || lessonColor(l);
};
const newId = () => Math.random().toString(36).slice(2, 10);

export default function TimetableSettings() {
  const lessons = useLessons();
  const orgs = useOrgs();
  const [weekend, setWeekend] = useState(() => lessons.some((l) => l.day > 5));
  const days = weekend ? 7 : 5;
  // Hours shown: 8–19 at least, more when a lesson is earlier or later.
  const first = Math.min(8 * 60, ...lessons.map((l) => Math.floor(toMin(l.start) / 60) * 60));
  const last = Math.max(19 * 60, ...lessons.map((l) => Math.ceil(toMin(l.end) / 60) * 60));
  const hours = useMemo(() => Array.from({ length: (last - first) / 60 }, (_, i) => first + i * 60), [first, last]);
  const HOUR = 64; // px per hour (1.9.07: 48 cut the second line of a lesson)
  const [edit, setEdit] = useState<Lesson | null>(null);
  // 1.9.08: the Android back key closes the lesson window (before it left Settings with the window open).
  useBackClose(() => setEdit(null), !!edit);
  const [isNew, setIsNew] = useState(false);
  const grid = useRef<HTMLDivElement>(null);

  const open = (l: Lesson, fresh: boolean) => { setEdit({ ...l }); setIsNew(fresh); };
  const save = async (l: Lesson) => {
    if (!l.subject.trim() || toMin(l.end) <= toMin(l.start)) return;
    // 1.9.07: two lessons at the same time on the same day were accepted without a word.
    const clash = lessons.find((x) => x.id !== l.id && x.day === l.day && toMin(x.start) < toMin(l.end) && toMin(l.start) < toMin(x.end));
    if (clash) {
      const { confirmAsk } = await import('../dialogs');
      if (!(await confirmAsk($t("A quest’ora c’è già «{0}» ({1}–{2}). Salvare lo stesso?", [clash.subject, clash.start, clash.end]), { ok: $t("Salva lo stesso"), danger: false }))) return;
    }
    const clean: Lesson = { ...l, subject: l.subject.trim(), room: l.room?.trim() || undefined, folder: l.folder || undefined };
    setLessons(isNew ? [...lessons, clean] : lessons.map((x) => (x.id === l.id ? clean : x)));
    setEdit(null);
  };
  const remove = (id: string) => { setLessons(lessons.filter((x) => x.id !== id)); setEdit(null); };

  // Dragging a lesson (move) or its lower edge (length). A short tap opens it instead.
  const drag = useRef<{ id: string; mode: 'move' | 'size'; sx: number; sy: number; moved: boolean; l: Lesson } | null>(null);
  const [ghost, setGhost] = useState<Lesson | null>(null);
  const colW = () => { const g = grid.current; return g ? (g.querySelector<HTMLElement>('.ttw-col')?.offsetWidth ?? 80) : 80; };
  const onDown = (e: React.PointerEvent, l: Lesson, mode: 'move' | 'size') => {
    e.stopPropagation();
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* ignore */ }
    drag.current = { id: l.id, mode, sx: e.clientX, sy: e.clientY, moved: false, l };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
    if (!d.moved && Math.hypot(dx, dy) < 6) return;
    d.moved = true;
    const dm = Math.round((dy / HOUR) * 60 / STEP) * STEP;
    const s0 = toMin(d.l.start), e0 = toMin(d.l.end);
    if (d.mode === 'size') { setGhost({ ...d.l, end: toHHMM(Math.min(24 * 60 - STEP, Math.max(s0 + STEP, e0 + dm))) }); return; }
    const len = e0 - s0;
    const ns = Math.min(24 * 60 - len, Math.max(0, s0 + dm));
    const nd = Math.min(days, Math.max(1, d.l.day + Math.round(dx / colW())));
    setGhost({ ...d.l, day: nd, start: toHHMM(ns), end: toHHMM(ns + len) });
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (!d.moved) { open(d.l, false); return; }
    const g = ghost;
    setGhost(null);
    if (g) setLessons(lessons.map((x) => (x.id === g.id ? g : x)));
  };
  const addAt = (day: number, e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const m = first + Math.floor(((e.clientY - r.top) / HOUR) * 60 / 30) * 30;
    open({ id: newId(), day, start: toHHMM(m), end: toHHMM(Math.min(24 * 60 - STEP, m + 60)), subject: '', room: '', folder: '' }, true);
  };
  useEffect(() => { if (!weekend && lessons.some((l) => l.day > 5)) setWeekend(true); }, [lessons, weekend]);

  const colorOf = subjectColors(lessons);
  const shown = lessons.map((l) => (ghost && ghost.id === l.id ? ghost : l));
  const sorted = [...lessons].sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
  const short = (d: string) => d.slice(0, 3);

  return (
    <Card id="orario" title={$t("Orario delle lezioni")} hint={$t("Tocca un’ora libera per aggiungere una lezione, tocca una lezione per cambiarla, trascinala per spostarla e tira il bordo in basso per allungarla. All’ora della lezione la schermata iniziale mostra “Appunti della lezione” e “Registra”.")}>
      <div className="ttw-bar">
        <label className="ttw-we"><input type="checkbox" checked={weekend} onChange={(e) => setWeekend(e.target.checked)} /> {$t("Sabato e domenica")}</label>
        <button className="btn" onClick={() => open({ id: newId(), day: 1, start: '09:00', end: '10:00', subject: '', room: '', folder: '' }, true)}><Plus size={16} /> {$t("Aggiungi la lezione")}</button>
      </div>
      <div className="ttw" ref={grid} style={{ ['--days' as string]: days, ['--hour' as string]: `${HOUR}px` }} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => { drag.current = null; setGhost(null); }}>
        <div className="ttw-head">
          <span />
          {DAYS.slice(0, days).map((d) => <span key={d} title={d}>{short(d)}</span>)}
        </div>
        <div className="ttw-body" style={{ height: hours.length * HOUR }}>
          <div className="ttw-hours">{hours.map((h) => <span key={h} style={{ top: (h - first) / 60 * HOUR }}>{toHHMM(h)}</span>)}</div>
          {Array.from({ length: days }, (_, i) => i + 1).map((day) => (
            <div key={day} className="ttw-col" onClick={(e) => { if (e.target === e.currentTarget) addAt(day, e); }} aria-label={$t("Aggiungi la lezione") + ' · ' + DAYS[day - 1]}>
              {hours.map((h) => <i key={h} className="ttw-line" style={{ top: (h - first) / 60 * HOUR }} />)}
              {shown.filter((l) => l.day === day).map((l) => {
                const top = (toMin(l.start) - first) / 60 * HOUR, h = Math.max(18, (toMin(l.end) - toMin(l.start)) / 60 * HOUR);
                return (
                  <div key={l.id} className={ghost?.id === l.id ? 'ttw-ev dragging' : 'ttw-ev'} style={{ top, height: h, background: colorOf(l), color: textOn(colorOf(l)) }}
                    onPointerDown={(e) => onDown(e, l, 'move')} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') open(l, false); }}
                    aria-label={`${DAYS[l.day - 1]} ${l.start}–${l.end} · ${l.subject}`}>
                    <b>{l.subject}</b>
                    <small>{l.start}<span>–{l.end}</span></small>{l.room && <small>{l.room}</small>}
                    <span className="ttw-size" onPointerDown={(e) => onDown(e, l, 'size')} aria-hidden />
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {sorted.length > 0 && (
        <details className="ttw-list">
          <summary>{$t("Elenco delle lezioni")} ({sorted.length})</summary>
          {sorted.map((l) => (
            <div key={l.id} className="tt-row">
              <span><b>{DAYS[l.day - 1]}</b> {l.start}–{l.end} · {l.subject}{l.room ? ` · ${/^aula\b/i.test(l.room) ? l.room : $t("aula {0}", [l.room])}` : ''}{l.folder ? ` · ${orgs.folders.find((x) => x.id === l.folder)?.name ?? ''}` : ''}</span>
              <button className="icon small" onClick={() => remove(l.id)} aria-label={$t("Togli la lezione")} title={$t("Togli la lezione")}><Trash2 size={15} /></button>
            </div>
          ))}
        </details>
      )}

      {edit && (
        <div className="ttw-sheet-back" onClick={() => setEdit(null)}>
          <div className="ttw-sheet" role="dialog" aria-modal="true" aria-label={isNew ? $t("Nuova lezione") : $t("Modifica la lezione")} onClick={(e) => e.stopPropagation()}>
            <div className="ttw-sheet-head">
              <b>{isNew ? $t("Nuova lezione") : $t("Modifica la lezione")}</b>
              <button className="icon small" onClick={() => setEdit(null)} aria-label={$t("Chiudi")}><X size={16} /></button>
            </div>
            <TextIn className="ttw-subject" autoFocus={isNew} value={edit.subject} onChange={(e) => setEdit({ ...edit, subject: e.target.value })} placeholder={$t("Materia")} aria-label={$t("Materia")}
              onKeyDown={(e) => { if (e.key === 'Enter') void save(edit); }} />
            <div className="ttw-days" role="group" aria-label={$t("Giorno")}>
              {DAYS.slice(0, days).map((d, i) => <button key={d} className={edit.day === i + 1 ? 'on' : ''} onClick={() => setEdit({ ...edit, day: i + 1 })} title={d}>{short(d)}</button>)}
            </div>
            <div className="ttw-time">
              <label>{$t("Inizio")}<input type="time" step={STEP * 60} value={edit.start} onChange={(e) => { const len = toMin(edit.end) - toMin(edit.start); const s = toMin(e.target.value); setEdit({ ...edit, start: e.target.value, end: toHHMM(Math.min(24 * 60 - STEP, s + Math.max(STEP, len))) }); }} /></label>
              <label>{$t("Fine")}<input type="time" step={STEP * 60} value={edit.end} onChange={(e) => setEdit({ ...edit, end: e.target.value })} /></label>
            </div>
            <TextIn value={edit.room ?? ''} onChange={(e) => setEdit({ ...edit, room: e.target.value })} placeholder={$t("Aula (facoltativa)")} aria-label={$t("Aula")} />
            <select value={edit.folder ?? ''} onChange={(e) => setEdit({ ...edit, folder: e.target.value })} aria-label={$t("Cartella degli appunti")}>
              <option value="">{$t("Nessuna cartella")}</option>
              {orgs.folders.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
            <div className="ttw-colors" role="group" aria-label={$t("Colore")}>
              {COLORS.map((c) => <button key={c} className={colorOf(edit) === c ? 'on' : ''} style={{ background: c }} onClick={() => setEdit({ ...edit, color: c })} aria-label={colorName(c)} title={colorName(c)} />)}
            </div>
            {toMin(edit.end) <= toMin(edit.start) && <p className="small" style={{ color: 'var(--danger, #c33)' }}>{$t("La fine deve venire dopo l’inizio.")}</p>}
            <div className="ttw-actions">
              {!isNew && <button className="text-btn danger" onClick={() => remove(edit.id)}><Trash2 size={15} /> {$t("Elimina")}</button>}
              {!isNew && <button className="text-btn" onClick={() => { setIsNew(true); setEdit({ ...edit, id: newId(), day: edit.day < days ? edit.day + 1 : 1 }); }} title={$t("Stessa lezione in un altro giorno")}><CopyPlus size={15} /> {$t("Duplica")}</button>}
              <span className="spacer" />
              <button className="btn primary" disabled={!edit.subject.trim() || toMin(edit.end) <= toMin(edit.start)} onClick={() => void save(edit)}>{$t("Salva")}</button>
            </div>
          </div>
        </div>
      )}
      <ExportCal />
    </Card>
  );
}

/** Lessons (every week) and exam dates of the decks as a .ics file, for Google Calendar, Outlook or the phone calendar. */
function ExportCal() {
  const [lessons, setL] = useState(true);
  const [exams, setE] = useState(true);
  const [alarm, setAlarm] = useState(true);
  const [msg, setMsg] = useState('');
  const go = async () => {
    setMsg('');
    try {
      const { exportCalendar } = await import('../ics');
      const n = await exportCalendar({ lessons, exams, alarmMin: alarm ? 10 : undefined });
      setMsg(n === 1 ? $t("Pronto: un evento. Aprilo con il calendario per aggiungerlo.") : n ? $t("Pronto: {0} {0|evento|eventi}. Aprilo con il calendario per aggiungerli.", [n]) : $t("Non c’è nulla da esportare: aggiungi una lezione o una data d’esame a un mazzo."));
    } catch { setMsg($t("Esportazione non riuscita.")); }
  };
  return (
    <div className="ttw-export">
      <p className="small"><CalendarPlus size={16} aria-hidden /> <b>{$t("Esporta nel calendario")}</b></p>
      <label className="ttw-we"><input type="checkbox" checked={lessons} onChange={(e) => setL(e.target.checked)} /> {$t("Lezioni (ogni settimana)")}</label>
      <label className="ttw-we"><input type="checkbox" checked={exams} onChange={(e) => setE(e.target.checked)} /> {$t("Date degli esami dei mazzi")}</label>
      <label className="ttw-we"><input type="checkbox" checked={alarm} onChange={(e) => setAlarm(e.target.checked)} /> {$t("Avviso 10 minuti prima")}</label>
      <button className="btn" disabled={!lessons && !exams} onClick={() => void go()}>{$t("Esporta nel calendario")}</button>
      {msg && <p className="set-hint">{msg}</p>}
    </div>
  );
}
