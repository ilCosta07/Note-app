import { $t } from './i18n';
// Page templates drawn as SVG over the whole page (sizes in mm).
export type TemplateKind = 'cornell' | 'todo' | 'habit' | 'timetable' | 'daily' | 'weekly' | 'football' | 'mckinsey' | 'todai';
export const TEMPLATE_KINDS: TemplateKind[] = ['cornell', 'todo', 'habit', 'timetable', 'daily', 'weekly', 'football', 'mckinsey', 'todai'];

const DAYS = [$t("Lunedì"), $t("Martedì"), $t("Mercoledì"), $t("Giovedì"), $t("Venerdì"), $t("Sabato"), $t("Domenica")];

export function templateSvg(kind: TemplateKind, w: number, h: number, line: string, strong: string) {
  const L = (x1: number, y1: number, x2: number, y2: number, c = line, sw = 0.3) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="${sw}"/>`;
  const R = (x: number, y: number, rw: number, rh: number, c = strong, sw = 0.4, r = 0) => `<rect x="${x}" y="${y}" width="${rw}" height="${rh}" rx="${r}" fill="none" stroke="${c}" stroke-width="${sw}"/>`;
  const T = (x: number, y: number, t: string, size = 3.2, anchor = 'start') => `<text x="${x}" y="${y}" font-size="${size}" font-family="sans-serif" fill="${strong}" text-anchor="${anchor}">${t}</text>`;
  const m = 10;
  let b = '';
  switch (kind) {
    case 'cornell': {
      const top = 28, cue = Math.min(65, w * 0.3), sum = h - Math.min(55, h * 0.2);
      b += L(m, top, w - m, top, strong, 0.5) + L(cue, top, cue, sum, strong, 0.5) + L(m, sum, w - m, sum, strong, 0.5);
      for (let y = top + 8; y < sum; y += 8) b += L(cue + 2, y, w - m, y);
      b += T(m, top - 4, $t("Argomento")) + T(m, top + 6, $t("Parole chiave")) + T(m, sum + 6, $t("Riassunto"));
      break;
    }
    case 'todo': {
      b += T(m, 18, $t("Cose da fare"), 6) + L(m, 24, w - m, 24, strong, 0.5);
      for (let y = 34; y < h - m; y += 11) { b += R(m + 2, y - 5, 5, 5, strong, 0.4, 1) + L(m + 11, y, w - m, y); }
      break;
    }
    case 'habit': {
      const top = 34, nameW = 46, cols = 31, cw = (w - 2 * m - nameW) / cols, rows = 14, rh = Math.min(12, (h - top - m) / rows);
      b += T(m, 18, $t("Tracker delle abitudini"), 6) + T(m, 26, 'Mese: ____________', 3.4);
      for (let c = 0; c < cols; c++) b += T(m + nameW + c * cw + cw / 2, top - 2, String(c + 1), 2.2, 'middle');
      for (let r = 0; r <= rows; r++) b += L(m, top + r * rh, w - m, top + r * rh, r === 0 ? strong : line, r === 0 ? 0.5 : 0.3);
      for (let c = 0; c <= cols; c++) b += L(m + nameW + c * cw, top, m + nameW + c * cw, top + rows * rh);
      b += L(m, top, m, top + rows * rh, strong, 0.5) + L(m + nameW, top, m + nameW, top + rows * rh, strong, 0.5);
      break;
    }
    case 'timetable': {
      const top = 30, tw = 22, days = 6, dw = (w - 2 * m - tw) / days, rows = 10, rh = (h - top - m) / rows;
      b += T(m, 18, $t("Orario"), 6);
      for (let d = 0; d < days; d++) b += T(m + tw + d * dw + dw / 2, top - 3, DAYS[d], 3.2, 'middle');
      for (let r = 0; r <= rows; r++) b += L(m, top + r * rh, w - m, top + r * rh, r === 0 ? strong : line, r === 0 ? 0.5 : 0.3);
      for (let r = 0; r < rows; r++) b += T(m + 2, top + r * rh + 6, `${8 + r}:00`, 3);
      for (let d = 0; d <= days; d++) b += L(m + tw + d * dw, top, m + tw + d * dw, h - m, d === 0 ? strong : line, d === 0 ? 0.5 : 0.3);
      break;
    }
    case 'daily': {
      const top = 30, split = w * 0.62;
      b += T(m, 18, $t("Giorno: ________________"), 5) + L(m, 24, w - m, 24, strong, 0.5);
      const hours = 16, rh = (h - top - m) / hours;
      for (let i = 0; i <= hours; i++) { b += L(m, top + i * rh, split - 4, top + i * rh); if (i < hours) b += T(m, top + i * rh + 5, `${6 + i}:00`, 3); }
      b += R(split, top, w - m - split, (h - top - m) * 0.4, strong, 0.4, 2) + T(split + 3, top + 6, $t("Priorità"));
      b += R(split, top + (h - top - m) * 0.45, w - m - split, (h - top - m) * 0.55, strong, 0.4, 2) + T(split + 3, top + (h - top - m) * 0.45 + 6, $t("Note"));
      break;
    }
    case 'weekly': {
      const top = 26, gap = 4, cw = (w - 2 * m - gap) / 2, rows = 4, rh = (h - top - m - gap * (rows - 1)) / rows;
      b += T(m, 18, $t("Settimana dal ______ al ______"), 5);
      const labels = [...DAYS, $t("Note")];
      labels.forEach((d, i) => { const c = i % 2, r = Math.floor(i / 2); const x = m + c * (cw + gap), y = top + r * (rh + gap); b += R(x, y, cw, rh, strong, 0.4, 2) + T(x + 3, y + 6, d); });
      break;
    }
    case 'mckinsey': {
      // McKinsey method: the question at the top, then facts → what they mean → what to do, and the conclusion.
      const top = 16, q = 34, bottom = h - Math.min(42, h * 0.16), sp = 8;
      const c1 = m + (w - 2 * m) * 0.5, c2 = m + (w - 2 * m) * 0.75;
      b += T(m, top - 4, $t("Argomento"), 3.4) + T(w - m - 48, top - 4, $t("Data"), 3.4) + L(m, top, w - m, top, strong, 0.5);
      b += R(m, top + 3, w - 2 * m, q - top - 3, strong, 0.4, 2) + T(m + 3, top + 9, $t("Domanda chiave / problema da risolvere"), 3.2);
      const head = q + 9;
      b += T(m + 1, head - 2, $t("Fatti (cosa ho sentito / letto)"), 3.2) + T(c1 + 3, head - 2, $t("Interpretazione"), 3.2) + T(c2 + 3, head - 2, $t("Azioni"), 3.2);
      b += L(m, head + 1, w - m, head + 1, strong, 0.5) + L(c1, q + 2, c1, bottom, strong, 0.5) + L(c2, q + 2, c2, bottom, strong, 0.5);
      for (let y = head + 1 + sp; y < bottom - 2; y += sp) b += L(m, y, w - m, y);
      b += R(m, bottom + 3, w - 2 * m, h - m - bottom - 3, strong, 0.5, 2) + T(m + 3, bottom + 9, $t("Conclusione (in una frase)"), 3.2);
      break;
    }
    case 'todai': {
      // University of Tokyo style: ruled lines with dots at equal steps (to keep letters, columns and drawings
      // aligned); left half for what is on the board, right half for your own explanations.
      const top = 22, sp = 7, mid = w / 2;
      b += T(m, 9, $t("Data ____ / ____"), 3.2) + T(m + 50, 9, $t("Argomento"), 3.2) + L(m, 12, w - m, 12, strong, 0.4);
      b += T(m + 1, top - 3, $t("Lavagna / lezione"), 2.8) + T(mid + 3, top - 3, $t("Le mie spiegazioni"), 2.8);
      b += L(mid, top - 7, mid, h - m, strong, 0.35);
      for (let y = top; y < h - m; y += sp) {
        b += L(m, y, w - m, y, line, 0.25);
        for (let x = m; x <= w - m + 0.01; x += sp) b += `<circle cx="${x}" cy="${y}" r="0.42" fill="${strong}"/>`;
      }
      break;
    }
    case 'football': {
      const pm = 12, pw = w - 2 * pm, ph = h - 2 * pm, cx = w / 2, cy = h / 2;
      const land = pw > ph;
      b += R(pm, pm, pw, ph, strong, 0.6);
      if (land) {
        b += L(cx, pm, cx, h - pm, strong, 0.5) + `<circle cx="${cx}" cy="${cy}" r="${ph * 0.13}" fill="none" stroke="${strong}" stroke-width="0.5"/>`;
        for (const side of [0, 1]) { const x = side ? w - pm : pm, d = side ? -1 : 1; b += R(Math.min(x, x + d * pw * 0.16), cy - ph * 0.3, pw * 0.16, ph * 0.6, strong, 0.5) + R(Math.min(x, x + d * pw * 0.06), cy - ph * 0.13, pw * 0.06, ph * 0.26, strong, 0.5); }
      } else {
        b += L(pm, cy, w - pm, cy, strong, 0.5) + `<circle cx="${cx}" cy="${cy}" r="${pw * 0.13}" fill="none" stroke="${strong}" stroke-width="0.5"/>`;
        for (const side of [0, 1]) { const y = side ? h - pm : pm, d = side ? -1 : 1; b += R(cx - pw * 0.3, Math.min(y, y + d * ph * 0.16), pw * 0.6, ph * 0.16, strong, 0.5) + R(cx - pw * 0.13, Math.min(y, y + d * ph * 0.06), pw * 0.26, ph * 0.06, strong, 0.5); }
      }
      b += `<circle cx="${cx}" cy="${cy}" r="0.8" fill="${strong}"/>`;
      break;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}mm" height="${h}mm">${b}</svg>`;
}
export const svgUrl = (svg: string) => `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
