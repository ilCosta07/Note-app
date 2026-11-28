import { useEffect, useRef } from 'react';
import type { InkBlock, Note } from '../db';
import { drawAll, PAGE_W } from '../ink';
import { autoInk, toSpec } from '../paper';

/** Small preview of the first handwritten sheet of a note, cropped to where there is ink. */
export default function InkThumb({ note }: { note: Note }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const blk = note.blocks.find((b): b is InkBlock => b.type === 'ink' && b.strokes.length > 0);

  useEffect(() => {
    const c = ref.current;
    if (!c || !blk) return;
    let maxY = 0;
    for (const s of blk.strokes) for (let i = 1; i < s.pts.length; i += 3) maxY = Math.max(maxY, s.pts[i]);
    const h = Math.min(Math.max(maxY + 20, 100), 700);
    const w = c.clientWidth || 160;
    const dpr = window.devicePixelRatio || 1;
    const scale = w / PAGE_W;
    c.width = w * dpr; c.height = h * scale * dpr;
    c.style.height = `${h * scale}px`;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
    drawAll(ctx, blk.strokes, autoInk(toSpec(blk.paper)));
  }, [blk]);

  // The preview keeps the sheet's own colour, like the sheet itself.
  return blk ? <canvas ref={ref} className="ink-thumb" style={{ background: toSpec(blk.paper).bg }} /> : null;
}
