// Where a search finds a note: which page (handwriting or PDF), which recording and minute, the text, the title.
// Shown under each result on the home page; tapping one opens the note right there.
import type { InkBlock, Note } from './db';
import { $t } from './i18n';
import { fmtTime } from './recorder';

export interface Hit { label: string; page?: string; rec?: { id: string; t: number } }
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function whereIn(n: Note, q: string, max = 3): Hit[] {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const has = (t: string | undefined) => !!t && words.some((w) => fold(t).includes(w));
  const out: Hit[] = [];
  let typed = false;
  for (const b of n.blocks) {
    if (b.type === 'ink') {
      const ink = b as InkBlock;
      (ink.pages ?? []).forEach((p, i) => {
        if (out.length >= max) return;
        if (has(p.title) || has(p.hw)) out.push({ label: $t("pag. {0} · scrittura", [i + 1]), page: p.id });
        else if (has(p.text)) out.push({ label: $t("pag. {0} · PDF", [i + 1]), page: p.id });
      });
      for (const r of ink.audio ?? []) {
        const s = (r.transcript ?? []).find((x) => has(x.text));
        if (s && out.length < max) out.push({ label: $t("{0} · {1}", [r.title || $t("registrazione"), fmtTime(s.t0)]), rec: { id: r.id, t: s.t0 } });
      }
    } else if (!typed && JSON.stringify(b).length && has(JSON.stringify(b))) typed = true;
  }
  if (typed && out.length < max) out.push({ label: $t("nel testo") });
  return out;
}
