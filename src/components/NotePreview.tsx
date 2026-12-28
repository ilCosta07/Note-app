// Preview of a note for the home page: the first page as it looks (handwriting on its sheet, the PDF or
// slide underneath, the page items), or a small page of text for typed notes. Drawn once when the card
// comes near the screen and kept as a picture, so scrolling through hundreds of notes stays light.
import { drawTextBox, isTextBox } from '../textbox';
import { useEffect, useRef, useState } from 'react';
import { db, normInk, noteText, type InkBlock, type Note } from '../db';
import { drawAll, strokeBox } from '../ink';
import { autoInk, pageSize } from '../paper';
import { layersFor } from '../ink';
import { $t } from '../i18n';

const cache = new Map<string, string>(); // note id + version → picture
const W = 280; // drawn width (css px); the card shows it at its own width
const H = 280; // drawn height of the preview area (square, like the card's preview box)

async function drawInk(note: Note, b: InkBlock): Promise<string | null> {
  const nb = normInk(b);
  const page = nb.pages[0];
  if (!page) return null;
  const { w: bw, h: ph } = pageSize(nb.format, nb.landscape, nb.custom);
  const pw = page.w ?? bw;
  const infinite = nb.format === 'infinite';
  // Infinite canvas: what is written; a normal page: its top, as on the sheet.
  let x0 = 0, y0 = 0, vw = pw;
  if (infinite && page.strokes.length) {
    const bs = page.strokes.map(strokeBox);
    x0 = Math.min(...bs.map((q) => q[0])) - 20; y0 = Math.min(...bs.map((q) => q[1])) - 20;
    vw = Math.max(200, Math.max(...bs.map((q) => q[2])) + 20 - x0);
  }
  const k = W / vw;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const c = document.createElement('canvas');
  c.width = W * dpr; c.height = H * dpr;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = nb.paper.bg || '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  if (page.bg) {
    // The PDF page (or slide) underneath.
    const { renderPdfRegion } = await import('../files');
    const bgc = document.createElement('canvas');
    bgc.width = W * dpr; bgc.height = Math.max(H, (ph * W) / pw) * dpr;
    await new Promise<void>((res) => { renderPdfRegion(page.bg!.file, page.bg!.page, bgc, W, 0, 0, dpr, res); setTimeout(res, 8000); });
    ctx.drawImage(bgc, 0, 0);
  }
  ctx.setTransform(dpr * k, 0, 0, dpr * k, -x0 * k * dpr, -y0 * k * dpr);
  const ls = layersFor(nb.layers ?? [], page.id);
  drawAll(ctx, page.strokes, autoInk(nb.paper), ls.length ? ls : undefined);
  // Pictures placed on the page.
  for (const it of page.items ?? []) {
    if (isTextBox(it)) {
      ctx.save(); ctx.translate(it.x + it.w / 2, it.y + it.h / 2); ctx.rotate(((it.rot ?? 0) * Math.PI) / 180); ctx.translate(-it.w / 2, -it.h / 2);
      await drawTextBox(ctx, it, autoInk(nb.paper));
      ctx.restore();
      continue;
    }
    if (it.type !== 'image' || !it.file) continue;
    try {
      const { getFile } = await import('../files');
      const blob = await getFile(it.file);
      if (!blob) continue;
      const bmp = await createImageBitmap(blob);
      ctx.drawImage(bmp, it.x, it.y, it.w, it.h);
      bmp.close();
    } catch { /* skip */ }
  }
  void note;
  return c.toDataURL('image/webp', 0.8);
}

export default function NotePreview({ note }: { note: Note }) {
  const key = `${note.id}:${note.updatedAt}`;
  const [src, setSrc] = useState<string | null>(() => cache.get(key) ?? null);
  const [near, setNear] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const ink = note.blocks.find((b) => b.type === 'ink') as InkBlock | undefined;
  useEffect(() => {
    const el = ref.current;
    if (!el || near || !ink) return;
    if (typeof IntersectionObserver === 'undefined') { setNear(true); return; }
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) { setNear(true); io.disconnect(); } }, { rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, [near, !!ink]);
  useEffect(() => {
    if (!near || !ink || cache.has(key)) { if (cache.has(key)) setSrc(cache.get(key)!); return; }
    let alive = true;
    // The list keeps notes without their strokes (memory): the full note is read only for the cards on screen.
    void (note.slim ? db.notes.get(note.id).then((f) => { const b = f?.blocks.find((x) => x.type === 'ink') as InkBlock | undefined; return f && b ? drawInk(f, b) : null; }) : drawInk(note, ink)).then((u) => { if (u) { cache.set(key, u); if (alive) setSrc(u); } }).catch(() => {});
    return () => { alive = false; };
  }, [near, key]);

  // A flashcard deck: how many cards and how many to review today.
  const deck = note.blocks.find((b) => b.type === 'cards');
  if (deck && deck.type === 'cards') {
    const now = Date.now();
    const due = deck.cards.filter((c) => !c.off && c.sched && c.sched.state !== 0 && c.sched.due <= now).length;
    const fresh = deck.cards.filter((c) => !c.off && (!c.sched || c.sched.state === 0)).length;
    const first = deck.cards[0];
    return (
      <div ref={ref} className="np np-deck">
        <div className="npd-card"><span>{first ? first.front.replace(/\{\{c\d+::([\s\S]*?)(?:::[\s\S]*?)?\}\}/g, '[…]') || $t("scritta a mano") : ''}</span></div>
        <div className="npd-info"><b>{deck.cards.length}</b> {$t("carte")}{due + fresh > 0 && <em>{$t("{0} da studiare", [due + Math.min(fresh, deck.newPerDay ?? 20)])}</em>}</div>
      </div>
    );
  }
  if (ink) return <div ref={ref} className="np">{src && <img src={src} alt="" draggable={false} />}</div>;
  // Typed notes: a little page with the beginning of the text.
  // Only what fits on the card: a long text in one paragraph was put on the card whole (megabytes in the page).
  const text = noteText(note).slice(0, 4000).split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 12).join('\n').slice(0, 700);
  return <div ref={ref} className="np np-text"><span>{text}</span></div>;
}
