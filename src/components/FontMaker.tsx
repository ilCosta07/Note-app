// "Il mio carattere": write every letter once between the guide lines; the app then rewrites your notes
// neatly with your own letters (lasso → "Riscrivi in bella").
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Eraser, Plus, Undo2 } from 'lucide-react';
import { drawAll, type Stroke } from '../ink';
import { addVariant, FONT_SETS, makeGlyph, setGlyph, useFont, writeText } from '../handfont';
import { $t } from '../i18n';
import { TextIn } from './TextField';
import { useBackClose } from '../backkey';

const SET_NAMES: Record<string, () => string> = { minuscole: () => $t("Minuscole"), maiuscole: () => $t("Maiuscole"), accentate: () => $t("Accentate"), numeri: () => $t("Numeri"), segni: () => $t("Segni") };
// Guide lines of the writing box, as parts of its height.
const ASC = 0.12, XL = 0.42, BASE = 0.68, DESC = 0.9;

export default function FontMaker({ onClose }: { onClose: () => void }) {
  useBackClose(onClose);
  const font = useFont();
  const all = FONT_SETS.flatMap((g) => [...g.chars]);
  const [ch, setCh] = useState(() => all.find((c) => !font[c]) ?? all[0]);
  const cv = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<number[][]>([]);
  const cur = useRef<number[] | null>(null);
  const [n, setN] = useState(0);
  const prev = useRef<HTMLCanvasElement>(null);
  const [sample, setSample] = useState($t("Appunti in bella"));

  const size = () => { const c = cv.current!; const r = c.getBoundingClientRect(); return { w: r.width, h: r.height }; };
  const redraw = () => {
    const c = cv.current; if (!c) return;
    const { w, h } = size(), dpr = window.devicePixelRatio || 1;
    if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    // Guide lines: ascenders, x-height, baseline (strong), descenders.
    for (const [f, strong] of [[ASC, false], [XL, false], [BASE, true], [DESC, false]] as [number, boolean][]) {
      ctx.strokeStyle = strong ? '#7a8599' : '#c9ced8'; ctx.lineWidth = strong ? 1.5 : 1; ctx.setLineDash(strong ? [] : [5, 5]);
      ctx.beginPath(); ctx.moveTo(0, h * f); ctx.lineTo(w, h * f); ctx.stroke();
    }
    ctx.setLineDash([]);
    // The letter to write, faint, as a hint.
    ctx.fillStyle = 'rgba(120,130,150,0.18)'; ctx.font = `${h * (BASE - XL) * 1.9}px serif`; ctx.textBaseline = 'alphabetic';
    if (!strokes.current.length && !cur.current) ctx.fillText(ch, w * 0.38, h * BASE);
    const list: Stroke[] = [...strokes.current, ...(cur.current ? [cur.current] : [])].map((p) => ({ tool: 'pen', color: '#1c1d21', size: Math.max(2, h * 0.018), pressure: false, pts: p.flatMap((v, i) => (i % 2 === 1 ? [v, 0.5] : [v])) }));
    drawAll(ctx, list, '#1c1d21');
  };
  // Show what is saved for this character, so it can be checked or rewritten.
  useEffect(() => {
    const g = font[ch];
    const { w, h } = size();
    const u = h * (BASE - XL);
    strokes.current = g ? g.strokes.map((s) => s.map((v, i) => (i % 2 === 0 ? w * 0.38 + v * u : h * BASE + v * u))) : [];
    setN((x) => x + 1);
    requestAnimationFrame(redraw);
  }, [ch]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { redraw(); });

  // A preview of a sentence written with the font.
  useEffect(() => {
    const c = prev.current; if (!c) return;
    const w = c.clientWidth, h = 70, dpr = window.devicePixelRatio || 1;
    c.width = w * dpr; c.height = h * dpr;
    const ctx = c.getContext('2d')!; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    const text = [...sample].map((c2) => (font[c2] || c2 === ' ' ? c2 : '')).join('');
    const st = writeText(text, 10, 48, 18, { tool: 'pen', color: '#1c1d21', size: 1.6, pressure: false });
    if (st) drawAll(ctx, st, '#1c1d21');
  }, [font, sample]);

  const pt = (e: React.PointerEvent) => { const r = cv.current!.getBoundingClientRect(); return [Math.round((e.clientX - r.left) * 10) / 10, Math.round((e.clientY - r.top) * 10) / 10]; };
  const save = () => {
    const { h } = size();
    const g = makeGlyph(strokes.current, h * BASE, h * XL);
    setGlyph(ch, g);
    // On to the next character still missing.
    const i = all.indexOf(ch);
    const next = [...all.slice(i + 1), ...all.slice(0, i)].find((c) => !getFontNow()[c]);
    if (next) setCh(next);
  };
  const getFontNow = () => JSON.parse(localStorage.getItem('handFont') || '{}') as Record<string, unknown>;
  const done = all.filter((c) => font[c]).length;

  return (
    <div className="screen font-maker">
      <header className="bar">
        <button className="icon" onClick={onClose} aria-label={$t("Indietro")}><ArrowLeft size={22} /></button>
        <b className="title">{$t("Il mio carattere")}</b>
        <span className="muted small">{$t("{0} di {1}", [done, all.length])}</span>
      </header>
      <main className="fm-main">
        <p className="muted small">{$t("Scrivi la lettera indicata appoggiandola sulla riga più scura, come sul quaderno. Poi “Salva” passa alla prossima. Con le lettere scritte, il lazo > “Riscrivi in bella” riscrive i tuoi appunti con la tua grafia, ordinata.")}</p>
        <div className="fm-pad">
          <div className="fm-char">{ch === ' ' ? '␣' : ch}</div>
          <canvas ref={cv} className="fm-cv" style={{ touchAction: 'none' }}
            onPointerDown={(e) => { e.preventDefault(); try { (e.target as HTMLElement).setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } cur.current = pt(e); redraw(); }}
            onPointerMove={(e) => { if (!cur.current) return; cur.current.push(...pt(e)); redraw(); }}
            onPointerUp={() => { if (!cur.current) return; strokes.current.push(cur.current.length > 2 ? cur.current : [...cur.current, cur.current[0] + 0.5, cur.current[1]]); cur.current = null; setN(n + 1); }} />
          <div className="row">
            <button className="btn" onClick={() => { strokes.current.pop(); setN(n + 1); }} disabled={!strokes.current.length}><Undo2 size={16} /> {$t("Annulla tratto")}</button>
            <button className="btn" onClick={() => { strokes.current = []; setN(n + 1); }} disabled={!strokes.current.length}><Eraser size={16} /> {$t("Cancella")}</button>
            {font[ch] && <button className="btn" onClick={() => { setGlyph(ch, null); strokes.current = []; setN(n + 1); }}>{$t("Togli la lettera")}</button>}
            {font[ch] && <button className="btn" disabled={!strokes.current.length} title={$t("La scrivi in un altro modo: l’app userà le versioni a turno")}
              onClick={() => { const { h } = size(); const g = makeGlyph(strokes.current, h * BASE, h * XL); if (g) addVariant(ch, g); strokes.current = []; setN(n + 1); }}>
              <Plus size={16} /> {$t("Altra versione ({0})", [1 + (font[ch].alt?.length ?? 0)])}</button>}
            <button className="btn primary" onClick={save} disabled={!strokes.current.length}><Check size={16} /> {$t("Salva")}</button>
          </div>
        </div>
        {FONT_SETS.map((g) => (
          <div key={g.name}>
            <p className="set-sub">{SET_NAMES[g.name]?.() ?? g.name}</p>
            <div className="fm-grid">
              {[...g.chars].map((c) => <button key={c} className={`fm-key${font[c] ? ' ok' : ''}${c === ch ? ' on' : ''}`} onClick={() => setCh(c)} aria-label={c}>{c}</button>)}
            </div>
          </div>
        ))}
        <p className="set-sub">{$t("Prova")}</p>
        <TextIn className="fm-sample" value={sample} onChange={(e) => setSample(e.target.value)} aria-label={$t("Frase di prova")} />
        <canvas ref={prev} className="fm-prev" />
      </main>
    </div>
  );
}
