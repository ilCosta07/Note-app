// 1.9.07 (giro grafico): text that stays readable on a coloured background (lessons, chips on the accent).
const lum = (hex: string) => {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const h6 = m[1].length === 3 ? [...m[1]].map((x) => x + x).join('') : m[1];
  const ch = [0, 2, 4].map((i) => parseInt(h6.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
};
export const contrastRatio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
/** White or near-black, whichever reads better on `bg` (a hex colour). */
export function textOn(bg: string, dark = '#1b1f1d'): string {
  const L = lum(bg);
  if (L == null) return '#fff';
  return contrastRatio(L, 1) >= contrastRatio(L, lum(dark)!) ? '#fff' : dark;
}
