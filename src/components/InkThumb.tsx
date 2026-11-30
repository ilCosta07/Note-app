import { useEffect, useRef, useState } from 'react';
import { normInk, type InkBlock, type InkPage, type Note } from '../db';
import { drawAll } from '../ink';
import { autoInk, pageSize, paperStyle, type PaperSpec } from '../paper';

/** Small preview of the first handwritten page of a note, cropped to where there is ink. */
export default function InkThumb({ note }: { note: Note }) {
  const ref = useRef<HTMLCanvasElement>(null);
  let found: { page: InkPage; paper: PaperSpec; w: number } | null = null;
  for (const b of note.blocks) {
    if (b.type !== 'ink') continue;
    const nb = normInk(b as InkBlock);
    const page = nb.pages.find((p) => p.strokes.length);
    if (page) { found = { page, paper: nb.paper, w: pageSize(nb.format, nb.landscape).w }; break; }
  }

  const [scale, setScale] = useState(0);
  // Drawn only once it scrolls near the screen: hundreds of previews do not slow the list down.
  const [near, setNear] = useState(false);
  useEffect(() => {
    const c = ref.current;
    if (!c || near) return;
    if (typeof IntersectionObserver === 'undefined') { setNear(true); return; }
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) { setNear(true); io.disconnect(); } }, { rootMargin: '600px' });
    io.observe(c);
    return () => io.disconnect();
  }, [near, !!found]);
  useEffect(() => {
    const c = ref.current;
    if (!c || !found || !near) return;
    let maxY = 0;
    for (const s of found.page.strokes) for (let i = 1; i < s.pts.length; i += 3) maxY = Math.max(maxY, s.pts[i]);
    const h = Math.min(Math.max(maxY + 20, 100), 900);
    const w = c.clientWidth || 160;
    const dpr = window.devicePixelRatio || 1;
    const scale = w / found.w;
    setScale(scale);
    c.width = w * dpr; c.height = h * scale * dpr;
    c.style.height = `${h * scale}px`;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
    drawAll(ctx, found.page.strokes, autoInk(found.paper));
  }, [found?.page, near]);

  // The preview keeps the sheet's own colour, like the sheet itself.
  return found ? <canvas ref={ref} className="ink-thumb" style={scale ? { ...paperStyle(found.paper, scale), backgroundColor: found.paper.bg } : { background: found.paper.bg }} /> : null;
}
