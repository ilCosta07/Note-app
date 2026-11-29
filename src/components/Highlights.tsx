import { useEffect, useMemo, useRef, useState } from 'react';
import type { InkBlock, InkPage } from '../db';
import { drawAll, type Stroke } from '../ink';
import { renderPdfRegion } from '../files';
import { goToPage } from './PageNav';
import { $t } from '../i18n';

/** A highlighted passage: highlighter strokes of one colour, close together on one page. */
interface Mark { page: number; color: string; box: { x0: number; y0: number; x1: number; y1: number }; strokes: Stroke[] }

function boxOfStroke(s: Stroke) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < s.pts.length; i += 3) { x0 = Math.min(x0, s.pts[i]); x1 = Math.max(x1, s.pts[i]); y0 = Math.min(y0, s.pts[i + 1]); y1 = Math.max(y1, s.pts[i + 1]); }
  const m = s.size / 2;
  return { x0: x0 - m, y0: y0 - m, x1: x1 + m, y1: y1 + m };
}
/** Group the highlighter strokes of every page into passages (touching lines of the same colour). */
export function findMarks(block: InkBlock): Mark[] {
  const out: Mark[] = [];
  block.pages.forEach((p, pi) => {
    const hs = p.strokes.filter((s) => s.tool === 'highlighter').map((s) => ({ s, b: boxOfStroke(s) })).sort((a, b) => a.b.y0 - b.b.y0);
    const marks: Mark[] = [];
    for (const { s, b } of hs) {
      const m = marks.find((k) => k.color === s.color && b.y0 <= k.box.y1 + 14 && b.x0 <= k.box.x1 + 40 && b.x1 >= k.box.x0 - 40);
      if (m) { m.box = { x0: Math.min(m.box.x0, b.x0), y0: Math.min(m.box.y0, b.y0), x1: Math.max(m.box.x1, b.x1), y1: Math.max(m.box.y1, b.y1) }; m.strokes.push(s); }
      else marks.push({ page: pi, color: s.color, box: b, strokes: [s] });
    }
    out.push(...marks);
  });
  return out;
}

/** Every highlighted passage of the note, by colour: tap one to go to its page. On PDFs the highlighted text is shown too. */
export default function Highlights({ block, onDone }: { block: InkBlock; onDone: () => void }) {
  const marks = useMemo(() => findMarks(block), [block]);
  const colors = [...new Set(marks.map((m) => m.color))];
  const [color, setColor] = useState<string | null>(null);
  const shown = marks.filter((m) => !color || m.color === color);
  if (!marks.length) return <p className="set-hint">{$t("Ancora nessuna evidenziatura. Usa l’evidenziatore sulle pagine: qui ritrovi tutti i passaggi evidenziati, divisi per colore.")}</p>;
  return (
    <div className="opts">
      <div className="sw-row">
        <button className={!color ? 'chip on' : 'chip'} onClick={() => setColor(null)}>{$t("Tutti ({0})", [marks.length])}</button>
        {colors.map((c) => <button key={c} className={color === c ? 'chip on' : 'chip'} onClick={() => setColor(color === c ? null : c)}><i className="hl-dot" style={{ background: c }} /> {marks.filter((m) => m.color === c).length}</button>)}
      </div>
      <div className="hl-list">
        {shown.map((m, i) => <MarkRow key={i} m={m} page={block.pages[m.page]} block={block} onGo={() => { onDone(); setTimeout(() => goToPage(block.id, m.page), 60); }} />)}
      </div>
    </div>
  );
}

function MarkRow({ m, page, block, onGo }: { m: Mark; page: InkPage; block: InkBlock; onGo: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [text, setText] = useState('');
  useEffect(() => {
    const c = cv.current!;
    const pad = 8, bw = m.box.x1 - m.box.x0 + pad * 2, bh = m.box.y1 - m.box.y0 + pad * 2;
    const k = Math.min(2, 520 / bw, 160 / bh);
    c.width = Math.round(bw * k); c.height = Math.round(bh * k);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    const draw = () => { ctx.setTransform(k, 0, 0, k, -(m.box.x0 - pad) * k, -(m.box.y0 - pad) * k); drawAll(ctx, page.strokes, '#1c1d21', block.layers, { x0: m.box.x0 - pad, y0: m.box.y0 - pad, x1: m.box.x1 + pad, y1: m.box.y1 + pad }); };
    let cancel: (() => void) | undefined;
    if (page.bg) {
      // The PDF under the highlight first, then the ink over it.
      const pdf = document.createElement('canvas'); pdf.width = c.width; pdf.height = c.height;
      const w = page.w ?? 800;
      cancel = renderPdfRegion(page.bg.file, page.bg.page, pdf, w * k, (m.box.x0 - pad) * k, (m.box.y0 - pad) * k, 1);
      setTimeout(() => { ctx.drawImage(pdf, 0, 0); draw(); }, 700);
      import('../textrec').then(({ pdfText }) => pdfText(page.bg!.file, page.bg!.page, w, m.box)).then((t) => setText(t.replace(/\s+/g, ' ').trim())).catch(() => {});
    }
    draw();
    return () => cancel?.();
  }, [m, page]);
  return (
    <button className="hl-row" onClick={onGo}>
      <span className="hl-head"><i className="hl-dot" style={{ background: m.color }} /> {$t("Pagina")} {m.page + 1}</span>
      {text && <span className="hl-text">“{text}”</span>}
      <canvas ref={cv} className="hl-img" />
    </button>
  );
}
