// Digital planner: a note with a year page, 12 month pages and the week pages, all linked together.
import { newInkBlock, newNote, uid, type InkPage, type Note, type PageItem } from './db';
import { MM_PER_UNIT } from './ink';
import { $t } from './i18n';

export type AgendaTpl = { kind: 'year'; y: number } | { kind: 'month'; y: number; m: number } | { kind: 'week'; start: string };
const MONTHS = [$t("Gennaio"), $t("Febbraio"), $t("Marzo"), $t("Aprile"), $t("Maggio"), $t("Giugno"), $t("Luglio"), $t("Agosto"), $t("Settembre"), $t("Ottobre"), $t("Novembre"), $t("Dicembre")];
const WD = [$t("Lun"), $t("Mar"), $t("Mer"), $t("Gio"), $t("Ven"), $t("Sab"), $t("Dom")];
const DAYS = [$t("Lunedì"), $t("Martedì"), $t("Mercoledì"), $t("Giovedì"), $t("Venerdì"), $t("Sabato"), $t("Domenica")];
const W = 210, H = 297, M = 10;
const u = (mm: number) => mm / MM_PER_UNIT;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parse = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const monday = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));

/** Monday of each week row shown in a month (5 or 6 rows). */
function monthWeeks(y: number, m: number) {
  const first = monday(new Date(y, m, 1)), last = new Date(y, m + 1, 0);
  const out: Date[] = [];
  for (let d = first; d <= last; d = addDays(d, 7)) out.push(d);
  return out;
}
const yearBox = (i: number) => { const bw = (W - 2 * M - 2 * 5) / 3, bh = (H - 36 - M - 3 * 5) / 4; return { x: M + (i % 3) * (bw + 5), y: 30 + Math.floor(i / 3) * (bh + 5), w: bw, h: bh }; };
const monthGrid = (rows: number) => { const left = M + 14, top = 34, cw = (W - left - M) / 7, rh = (H - top - M) / rows; return { left, top, cw, rh }; };

export function agendaSvg(t: AgendaTpl, line: string, strong: string) {
  const L = (x1: number, y1: number, x2: number, y2: number, c = line, sw = 0.3) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="${sw}"/>`;
  const R = (x: number, y: number, w: number, h: number) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="none" stroke="${strong}" stroke-width="0.4"/>`;
  const T = (x: number, y: number, s: string, size = 3.2, a = 'start', c = strong) => `<text x="${x}" y="${y}" font-size="${size}" font-family="sans-serif" fill="${c}" text-anchor="${a}">${s}</text>`;
  let b = '';
  if (t.kind === 'year') {
    b += T(M, 20, `Agenda ${t.y}`, 8);
    MONTHS.forEach((name, i) => {
      const r = yearBox(i);
      b += R(r.x, r.y, r.w, r.h) + T(r.x + 3, r.y + 7, name, 4.2);
      // Small calendar of the month inside the box.
      const first = (new Date(t.y, i, 1).getDay() + 6) % 7, n = new Date(t.y, i + 1, 0).getDate(), cw = (r.w - 6) / 7;
      WD.forEach((w, k) => { b += T(r.x + 3 + k * cw + cw / 2, r.y + 14, w[0], 2.4, 'middle', line); });
      for (let d = 1; d <= n; d++) { const p = first + d - 1; b += T(r.x + 3 + (p % 7) * cw + cw / 2, r.y + 20 + Math.floor(p / 7) * 6, String(d), 2.6, 'middle'); }
    });
  } else if (t.kind === 'month') {
    const weeks = monthWeeks(t.y, t.m), g = monthGrid(weeks.length);
    b += T(M, 20, `${MONTHS[t.m]} ${t.y}`, 8);
    WD.forEach((w, k) => { b += T(g.left + k * g.cw + g.cw / 2, g.top - 3, w, 3.2, 'middle'); });
    for (let r = 0; r <= weeks.length; r++) b += L(g.left, g.top + r * g.rh, W - M, g.top + r * g.rh, r === 0 ? strong : line, r === 0 ? 0.5 : 0.3);
    for (let c = 0; c <= 7; c++) b += L(g.left + c * g.cw, g.top, g.left + c * g.cw, g.top + weeks.length * g.rh);
    weeks.forEach((wk, r) => { for (let c = 0; c < 7; c++) { const d = addDays(wk, c); b += T(g.left + c * g.cw + 2, g.top + r * g.rh + 5, String(d.getDate()), 3.4, 'start', d.getMonth() === t.m ? strong : line); } });
  } else {
    const s = parse(t.start), e = addDays(s, 6);
    b += T(M, 20, $t("Settimana {0} {1} – {2} {3} {4}", [s.getDate(), MONTHS[s.getMonth()].slice(0, 3), e.getDate(), MONTHS[e.getMonth()].slice(0, 3), e.getFullYear()]), 6);
    const top = 30, gap = 4, cw = (W - 2 * M - gap) / 2, rh = (H - top - M - 3 * gap) / 4;
    [...DAYS, $t("Note")].forEach((d, i) => {
      const x = M + (i % 2) * (cw + gap), y = top + Math.floor(i / 2) * (rh + gap);
      b += R(x, y, cw, rh) + T(x + 3, y + 6, i < 7 ? `${d} ${addDays(s, i).getDate()}` : d, 3.6);
    });
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}mm" height="${H}mm">${b}</svg>`;
}

const link = (label: string, page: string, note: string, x: number, y: number, w = 22): PageItem =>
  ({ id: uid(), type: 'link', text: label, target: { note, page }, x: u(x), y: u(y), w: u(w), h: u(7) });

/** Build the whole linked planner for a year. */
export function createAgenda(year: number): Note {
  const note = newNote();
  const block = newInkBlock({ kind: 'blank', spacing: 5, bg: '#ffffff', line: 'auto', margin: false }, 'A4', false);
  const yearPage: InkPage = { id: uid(), strokes: [], tpl: { kind: 'year', y: year } };
  const monthPages: InkPage[] = MONTHS.map((_, m) => ({ id: uid(), strokes: [], tpl: { kind: 'month', y: year, m } }));
  // One page per week, from the week of 1 January to the week of 31 December.
  const weekPages: InkPage[] = [];
  const weekOf = new Map<string, string>();
  for (let d = monday(new Date(year, 0, 1)); d <= new Date(year, 11, 31); d = addDays(d, 7)) {
    const p: InkPage = { id: uid(), strokes: [], tpl: { kind: 'week', start: iso(d) } };
    weekPages.push(p); weekOf.set(iso(d), p.id);
  }
  yearPage.items = MONTHS.map((name, i) => { const r = yearBox(i); return link(name.slice(0, 3) + ' →', monthPages[i].id, note.id, r.x + r.w - 23, r.y + 2); });
  monthPages.forEach((p, m) => {
    const weeks = monthWeeks(year, m), g = monthGrid(weeks.length);
    p.items = [link('‹ Anno', yearPage.id, note.id, W - M - 22, 12),
      ...weeks.map((wk, r) => link('Sett.', weekOf.get(iso(wk)) ?? weekPages[0].id, note.id, M - 2, g.top + r * g.rh + 2, 15))];
  });
  weekPages.forEach((p) => {
    const s = parse((p.tpl as { start: string }).start);
    const m = s.getFullYear() < year ? 0 : s.getMonth();
    p.items = [link('‹ ' + MONTHS[m].slice(0, 3), monthPages[m].id, note.id, W - M - 22, 12)];
  });
  block.pages = [yearPage, ...monthPages, ...weekPages];
  return { ...note, title: $t("Agenda {0}", [year]), tags: ['agenda'], blocks: [block] };
}
