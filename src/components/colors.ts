import type { NoteColor } from '../db';
import { $t } from '../i18n';
export const COLORS: { id: NoteColor; label: string }[] = [
  { id: 'none', label: $t("Nessuno") },
  { id: 'red', label: $t("Rosso") },
  { id: 'orange', label: $t("Arancione") },
  { id: 'yellow', label: $t("Giallo") },
  { id: 'green', label: $t("Verde") },
  { id: 'teal', label: $t("Turchese") },
  { id: 'blue', label: $t("Blu") },
  { id: 'purple', label: $t("Viola") },
  { id: 'pink', label: $t("Rosa") },
];

/** 1.9.07: a colour's name in words, for buttons read aloud and tooltips (they said «#e53935» or «ink»). */
export function colorName(c: string | undefined | null): string {
  if (!c || c === 'ink') return $t("Automatico (nero o bianco)");
  if (c === 'transparent' || c === 'none') return $t("Nessuno");
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return c;
  const h6 = m[1].length === 3 ? [...m[1]].map((x) => x + x).join('') : m[1];
  const r = parseInt(h6.slice(0, 2), 16) / 255, g = parseInt(h6.slice(2, 4), 16) / 255, b = parseInt(h6.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (s < 0.15 || d < 0.08) return l < 0.15 ? $t("Nero") : l > 0.9 ? $t("Bianco") : l < 0.45 ? $t("Grigio scuro") : $t("Grigio");
  let hue = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  hue = (hue * 60 + 360) % 360;
  const base = hue < 12 || hue >= 340 ? (l > 0.75 ? $t("Rosa") : $t("Rosso")) : hue < 40 ? (l < 0.35 ? $t("Marrone") : $t("Arancione")) : hue < 65 ? $t("Giallo")
    : hue < 160 ? $t("Verde") : hue < 195 ? $t("Turchese") : hue < 250 ? $t("Blu") : hue < 290 ? $t("Viola") : $t("Rosa");
  return l > 0.78 && base !== $t("Rosa") ? $t("{0} chiaro", [base]) : l < 0.3 && base !== $t("Marrone") ? $t("{0} scuro", [base]) : base;
}
