import { floatFile, floatUrl } from '../floatwin';
import { autoInk } from '../paper';
import { setTextSel, useTextSel } from '../textsel';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Triangle, Hand, PenLine as PenLineIcon, ZoomIn, Timer as TimerIcon, LayoutGrid, ArrowDown, ArrowUp, BookOpen, ClipboardPaste, ImagePlus, Maximize2, Ruler, Image as ImageIcon, MoreHorizontal, SlidersHorizontal, ChevronDown, ChevronUp, Copy, Eye, EyeOff, GripVertical, Grid3x3, Layers, Lock, Minimize2, Minus, PanelLeft, Plus, Redo2, RotateCw, Trash2, Undo2, X } from 'lucide-react';
import { uid } from '../db';
import { useCurrentPage } from './PageNav';
import type { InkBlock, PageItem } from '../db';
import { getZoomPrefs, setZoomPrefs, useZoomPrefs } from '../zoom';
import {
  addTool, drawStroke, getSPenMode, getTools, setSPenMode, toolUnits, type DrawKind, PRESSURE_KINDS, currentCase, currentTool, fmtMm, fmtPx, fmtSize, KINDS, onSPen, PALETTE, rememberColor, removeTool, selectTool,
  setTools, SPEN_ACTIONS, updateCase, updateTool, useTools, type Kind, type PenCase, type PenTool,
} from '../ink';
import { paperLabel, type PageFormat, type PaperSpec } from '../paper';
import { KindIcon, PenArt, SizeDot } from './icons';
import { More, Opt, Seg } from './ui';
import { toggleMeasure, useRuler } from '../ruler';
import { TOOL_GROUPS, toolInfo, useBar } from '../toolbar';
import { maybeTour } from './Tutorial';
import { ProtractorIcon, TOOL_ICONS } from './ToolbarSettings';
import { getMag, setMag, useMag } from '../magnifier';
import { newPlane, niceStep, planeDataUrl } from '../plane';
import { getSignature, useSignature } from '../signature';
import { SignaturePad, SignaturePreview } from './SignaturePad';
import { STICKERS } from '../stickers';
import { STICKY_COLORS } from './Items';
import { clipboard } from './Selection';
import { getLinkOpen, isVideo, linkClipboard, normalizeUrl, setLinkClipboard, setLinkOpen } from '../links';
import Highlights from './Highlights';
import { ChartSpline, Check, Highlighter, Globe, Link2, Search, Signature, TextSelect, PictureInPicture2, Film } from 'lucide-react';
/** The note a handwriting block belongs to (read from the editor on screen). */
const noteIdOf = (blockId: string) => document.querySelector(`.ink-pages[data-block="${blockId}"]`)?.closest('[data-note]')?.getAttribute('data-note') ?? '';
import ColorWheel from './ColorWheel';
import { tiltSupported } from '../ink';
import { SheetEditor } from './PaperEditor';
import { ask, choose, confirmAsk, notify, toast } from '../dialogs';

interface Props {
  sheet: InkBlock | null;
  onSheet: (paper: PaperSpec, format: PageFormat, landscape: boolean, custom?: { w: number; h: number }) => void;
  onBlock: (b: InkBlock) => void;
  sidebar: boolean;
  onSidebar: () => void;
  zoom: number;
  onZoom: (z: number) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  /** More tools added by the editor (timer, page grid, …), shown in the bar or in "Altro". */
  extraItems?: BarItem[];
}


type Sheet = 'none' | 'tool' | 'case' | 'paper' | 'zoom' | 'layers' | 'more' | 'customize' | 'extend' | 'insert' | 'search' | 'link' | 'plane' | 'signature' | 'planeData' | 'highlights' | 'float';

// Position of the floating pen case: remembered on this device.
interface Float { x: number; y: number; vertical: boolean; collapsed: boolean }
const loadFloat = (): Float => {
  try { const f = JSON.parse(localStorage.getItem('penCaseFloat') || 'null'); if (f && typeof f.x === 'number') return f; } catch { /* ignore */ }
  return { x: -1, y: -1, vertical: false, collapsed: false };
};
const saveFloat = (f: Float) => { try { localStorage.setItem('penCaseFloat', JSON.stringify(f)); } catch { /* ignore */ } };
const loadBar = () => { try { return localStorage.getItem('toolbarHidden') === '1'; } catch { return false; } };

/**
 * Handwriting controls: a fixed tool bar under the note header (undo, zoom, layers, pages, sheet),
 * a floating pen case with the pens, and option panels that open as a sheet from the bottom.
 */
export default function InkToolbar({ sheet, onSheet, onBlock, sidebar, onSidebar, zoom, onZoom, canUndo, canRedo, onUndo, onRedo, extraItems = [] }: Props) {
  const st = useTools();
  const pc = currentCase(st);
  const tool = currentTool(st);
  // First handwritten note on this device: ask how the user writes (can be changed any time from the pen case).
  useEffect(() => {
    // The note tour (first time) asks it itself.
    if (maybeTour('tourNote')) return;
    let asked = false;
    try { asked = !!localStorage.getItem('fingerChosen'); } catch { /* ignore */ }
    if (asked) return;
    const t = setTimeout(async () => {
      const i = await choose('Come scrivi su questo dispositivo?', [
        { label: 'Con la penna', hint: 'Il dito scorre e ingrandisce la pagina, il palmo non lascia segni' },
        { label: 'Con il dito', hint: 'Il dito scrive; per scorrere usa due dita' },
      ]);
      if (i === null) return;
      setTools({ fingerDraws: i === 1 });
      try { localStorage.setItem('fingerChosen', '1'); } catch { /* ignore */ }
      void notify('Puoi cambiarlo quando vuoi dal primo pulsante della barra strumenti (penna o mano).');
    }, 600);
    return () => clearTimeout(t);
  }, []);
  const [open, setOpen] = useState<Sheet>('none');
  const toggle = (p: Sheet) => setOpen(open === p ? 'none' : p);
  const [hidden, setHidden] = useState(loadBar);
  // "Dati" on a cartesian plane opens its table here.
  const [planeId, setPlaneId] = useState<string | null>(null);
  useEffect(() => { const f = (e: Event) => { setPlaneId((e as CustomEvent).detail); setOpen('planeData'); }; addEventListener('plane-edit', f); return () => removeEventListener('plane-edit', f); }, []);
  const { items: bar, pos } = useBar();
  const ruler = useRuler();
  const rulerOn = ruler.on && ruler.kind === 'ruler';
  const squareOn = ruler.on && ruler.kind.startsWith('square');
  const protOn = ruler.on && ruler.kind === 'protractor';
  const magOn = useMag().on;
  const textSel = useTextSel();
  // Leaving the note, or picking a pen, goes back to writing.
  useEffect(() => () => setTextSel(false), []);
  useEffect(() => { if (textSel) setTextSel(false); }, [st.toolId]);
  // Gestures and other screens can show / hide the bar.
  useEffect(() => {
    const t = () => setHidden((h) => { const n = !h; try { localStorage.setItem('toolbarHidden', n ? '1' : '0'); } catch { /* ignore */ } return n; });
    addEventListener('toolbar-toggle', t);
    return () => removeEventListener('toolbar-toggle', t);
  }, []);
  // Everything the bar can show. What is not on the bar is in "Altro" (more).
  const fingerToggle = () => {
    const on = !getTools().fingerDraws;
    setTools({ fingerDraws: on });
    try { localStorage.setItem('fingerChosen', '1'); } catch { /* ignore */ }
    toast(on ? 'Ora scrivi anche col dito' : 'Ora il dito scorre la pagina: scrivi con la penna');
  };
  const items: BarItem[] = [
    { id: 'finger', label: st.fingerDraws ? 'Il dito scrive (tocca per scorrere col dito)' : 'Il dito scorre (tocca per scrivere col dito)', icon: st.fingerDraws ? <Hand size={19} /> : <PenLineIcon size={19} />, run: fingerToggle, on: st.fingerDraws, show: true },
    { id: 'search', label: 'Cerca uno strumento', icon: <Search size={19} />, run: () => toggle('search'), on: open === 'search', show: true },
    { id: 'link', label: 'Link', icon: <Link2 size={19} />, run: () => toggle('link'), on: open === 'link', show: !!sheet },
    { id: 'plane', label: 'Piano cartesiano', icon: <ChartSpline size={19} />, run: () => toggle('plane'), on: open === 'plane', show: !!sheet },
    { id: 'float', label: 'Finestra mobile (video e siti)', icon: <PictureInPicture2 size={19} />, run: () => toggle('float'), on: open === 'float', show: true },
    { id: 'textsel', label: textSel ? 'Seleziona testo del PDF: attivo (tocca per tornare a scrivere)' : 'Seleziona testo del PDF', icon: <TextSelect size={19} />, run: () => { const n = !textSel; setTextSel(n); if (n) toast('Trascina sul testo del PDF per evidenziarlo, sottolinearlo o copiarlo'); }, on: textSel, show: !!sheet && sheet.pages.some((p) => !!p.bg) },
    { id: 'highlights', label: 'Evidenziature', icon: <Highlighter size={19} />, run: () => toggle('highlights'), on: open === 'highlights', show: !!sheet },
    { id: 'signature', label: 'Firma', icon: <Signature size={19} />, run: () => toggle('signature'), on: open === 'signature', show: !!sheet },
    { id: 'undo', label: 'Annulla', icon: <Undo2 size={19} />, run: onUndo, disabled: !canUndo, show: true },
    { id: 'redo', label: 'Ripeti', icon: <Redo2 size={19} />, run: onRedo, disabled: !canRedo, show: true },
    { id: 'zoom', label: 'Zoom', icon: <>{getZoomPrefs().locked && <Lock size={11} />}{Math.round(zoom * 100)}%</>, run: () => toggle('zoom'), on: open === 'zoom', show: true },
    { id: 'layers', label: 'Livelli', icon: <Layers size={19} />, run: () => toggle('layers'), on: open === 'layers', show: !!sheet },
    { id: 'pages', label: 'Pagine (barra laterale)', icon: <PanelLeft size={19} />, run: onSidebar, on: sidebar, show: !!sheet && sheet.format !== 'infinite' },
    { id: 'grid', label: 'Tutte le pagine (griglia)', icon: <LayoutGrid size={19} />, run: () => dispatchEvent(new Event('page-grid')), show: !!sheet && sheet.format !== 'infinite' },
    { id: 'paper', label: 'Pagina e foglio', icon: <Grid3x3 size={19} />, run: () => toggle('paper'), on: open === 'paper', show: !!sheet },
    { id: 'insert', label: 'Inserisci', icon: <ImagePlus size={19} />, run: () => toggle('insert'), on: open === 'insert', show: !!sheet },
    { id: 'ruler', label: 'Righello', icon: <Ruler size={19} />, run: () => toggleMeasure('ruler'), on: rulerOn, show: !!sheet },
    { id: 'square', label: 'Squadra', icon: <Triangle size={19} />, run: () => toggleMeasure('square45'), on: squareOn, show: !!sheet },
    { id: 'protractor', label: 'Goniometro', icon: <ProtractorIcon />, run: () => toggleMeasure('protractor'), on: protOn, show: !!sheet },
    { id: 'extend', label: 'Allarga la pagina', icon: <Maximize2 size={19} />, run: () => toggle('extend'), on: open === 'extend', show: !!sheet && sheet.format !== 'infinite' },
    { id: 'magnifier', label: 'Lente per scrivere', icon: <ZoomIn size={19} />, on: magOn, show: !!sheet, run: () => {
      if (getMag().on) { setMag({ on: false }); return; }
      const els = Array.from(document.querySelectorAll<HTMLElement>(`.ink-pages[data-block="${sheet!.id}"] .page-wrap`));
      const mid = innerHeight / 2;
      const el = els.find((x) => { const r = x.getBoundingClientRect(); return r.top <= mid && r.bottom >= mid; }) ?? els[0];
      setMag({ on: true, pageId: el?.dataset.pageId ?? sheet!.pages[0].id, x: 60, y: 120 });
    } },
    { id: 'timer', label: 'Timer di studio', icon: <TimerIcon size={19} />, run: () => dispatchEvent(new Event('open-timer')), show: true },
    { id: 'reading', label: 'Modalità lettura', icon: <BookOpen size={19} />, run: () => document.documentElement.classList.add('reading'), show: true },
    ...extraItems.map((x) => ({ ...x, show: x.show ?? true })),
  ];
  const hide = (h: boolean) => { setHidden(h); try { localStorage.setItem('toolbarHidden', h ? '1' : '0'); } catch { /* ignore */ } };
  // Leave room for the fixed bar at the top of the note.
  useEffect(() => {
    const el = document.documentElement;
    el.classList.remove('bar-top', 'bar-bottom', 'bar-left', 'bar-right');
    el.classList.toggle('topbar-on', !hidden);
    if (!hidden) el.classList.add(`bar-${pos}`);
    return () => el.classList.remove('topbar-on', 'reading', 'bar-top', 'bar-bottom', 'bar-left', 'bar-right');
  }, [hidden, pos]);

  return (
    <>
      {hidden ? (
        <button className={`bar-show at-${pos}`} onClick={() => hide(false)} aria-label="Mostra barra strumenti" title="Mostra barra strumenti"><ChevronDown size={18} /></button>
      ) : (
        <div className={`ink-topbar at-${pos}`} onPointerDown={(e) => e.stopPropagation()}>
          {items.filter((it) => it.show && bar.includes(it.id)).sort((x, y) => bar.indexOf(x.id) - bar.indexOf(y.id)).map((it) => (
            <button key={it.id} className={`tb${it.on ? ' on' : ''}${it.id === 'zoom' ? ' zoom' : ''}`} disabled={it.disabled} onClick={it.run} title={it.label} aria-label={it.label}>{it.icon}</button>
          ))}
          <span className="spacer" />
          <button className={open === 'more' ? 'tb on' : 'tb'} onClick={() => toggle('more')} title="Altro" aria-label="Altro"><MoreHorizontal size={19} /></button>
          <button className="tb" onClick={() => hide(true)} title="Nascondi barra" aria-label="Nascondi barra"><ChevronUp size={19} /></button>
        </div>
      )}

      <button className="reading-exit" onClick={() => document.documentElement.classList.remove('reading')} aria-label="Esci dalla modalità lettura" title="Esci dalla modalità lettura"><X size={18} /></button>
      <PenCaseFloat pc={pc} tool={tool} ink={sheet ? autoInk(sheet.paper) : undefined} openTool={() => toggle('tool')} openCase={() => toggle('case')} />

      {open !== 'none' && (
        <div className="sheet-backdrop" onPointerDown={() => setOpen('none')}>
          <div className="sheet" onPointerDown={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="panel-head">
              <b>{open === 'float' ? 'Finestra mobile' : open === 'highlights' ? 'Evidenziature' : open === 'planeData' ? 'Dati del grafico' : open === 'search' ? 'Cerca uno strumento' : open === 'link' ? 'Link' : open === 'plane' ? 'Piano cartesiano' : open === 'signature' ? 'Firma' : open === 'insert' ? 'Inserisci' : open === 'extend' ? 'Allarga la pagina' : open === 'tool' ? kindLabel(tool.kind) : open === 'case' ? 'Portapenne' : open === 'zoom' ? 'Zoom' : open === 'layers' ? 'Livelli' : open === 'more' ? 'Altri strumenti' : 'Pagina e foglio'}</b>
              <button className="icon small" onClick={() => setOpen('none')} aria-label="Chiudi"><X size={18} /></button>
            </div>
            {open === 'tool' && <ToolEditor key={tool.id} tool={tool} canDelete={pc.tools.length > 1} />}
            {open === 'case' && <CaseEditor pc={pc} />}
            {open === 'paper' && sheet && <SheetEditor paper={sheet.paper} format={sheet.format} landscape={!!sheet.landscape} custom={sheet.custom} onChange={onSheet} />}
            {open === 'layers' && sheet && <LayersPanel block={sheet} onChange={onBlock} />}
            {open === 'zoom' && <ZoomPanel zoom={zoom} onZoom={onZoom} />}
            {open === 'extend' && sheet && <ExtendPanel block={sheet} onChange={onBlock} />}
            {open === 'insert' && sheet && <InsertPanel block={sheet} onDone={() => setOpen('none')} />}
            {open === 'search' && <ToolSearch items={items} onRun={(run) => { setOpen('none'); run(); }} onKind={(k) => { setOpen('none'); const c = currentCase(); const t = c.tools.find((x) => x.kind === k); if (t) selectTool(t.id); else addTool(k); }} />}
            {open === 'float' && <FloatPanel onDone={() => setOpen('none')} />}
            {open === 'link' && sheet && <LinkPanel block={sheet} onDone={() => setOpen('none')} />}
            {open === 'plane' && sheet && <PlanePanel block={sheet} onDone={() => setOpen('none')} />}
            {open === 'highlights' && sheet && <Highlights block={sheet} onDone={() => setOpen('none')} />}
            {open === 'signature' && sheet && <SignaturePanel block={sheet} onDone={() => setOpen('none')} />}
            {open === 'planeData' && sheet && planeId && <PlaneData block={sheet} id={planeId} onChange={onBlock} />}
            {open === 'more' && (
              <div className="tool-grid">
                {TOOL_GROUPS.map((g) => {
                  const its = g.tools.map((t) => items.find((it) => it.id === t.id && it.show && !bar.includes(it.id))).filter(Boolean) as BarItem[];
                  return its.length ? (
                    <div key={g.name} className="tool-group">
                      <p className="panel-label">{g.name}</p>
                      <div className="tiles">
                        {its.map((it) => (
                          <button key={it.id} className={it.on ? 'tile on' : 'tile'} disabled={it.disabled} onClick={() => { setOpen('none'); it.run(); }} aria-label={it.label} title={it.label}>
                            {TOOL_ICONS[it.id] ?? it.icon}<span>{toolInfo(it.id)?.short ?? it.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null;
                })}
                <button className="text-btn tile-cust" onClick={() => { setOpen('none'); dispatchEvent(new CustomEvent('open-settings', { detail: 'toolbar' })); }}><SlidersHorizontal size={16} /> Scegli cosa mettere nella barra</button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

const kindLabel = (k: Kind) => KINDS.find((x) => x.id === k)!.label;

export interface BarItem { id: string; label: string; icon: React.ReactNode; run: () => void; on?: boolean; disabled?: boolean; show?: boolean }

/** The floating pen case: drag it by its handle, turn it vertical, or shrink it to one round button. */
function PenCaseFloat({ pc, tool, ink, openTool, openCase }: { pc: PenCase; tool: PenTool; ink?: string; openTool: () => void; openCase: () => void }) {
  const [fl, setFl] = useState<Float>(loadFloat);
  const box = useRef<HTMLDivElement>(null);
  const flRef = useRef(fl);
  flRef.current = fl;

  // Keep it fully on screen (also after expanding, rotating or turning the tablet).
  const clamp = (f: Float): Float => {
    const el = box.current;
    const w = el?.offsetWidth ?? 60, h = el?.offsetHeight ?? 60;
    const x = f.x < 0 ? Math.max(4, (innerWidth - w) / 2) : Math.min(Math.max(4, f.x), Math.max(4, innerWidth - w - 4));
    const y = f.y < 0 ? Math.max(4, innerHeight - h - 16) : Math.min(Math.max(4, f.y), Math.max(4, innerHeight - h - 4));
    return x === f.x && y === f.y ? f : { ...f, x, y };
  };
  useLayoutEffect(() => { const c = clamp(fl); if (c !== fl) setFl(c); });
  useEffect(() => {
    const onResize = () => setFl((f) => clamp(f));
    addEventListener('resize', onResize);
    return () => removeEventListener('resize', onResize);
  }, []);
  const save = (f: Float) => { setFl(f); saveFloat(f); };
  useEffect(() => {
    const rot = () => save({ ...flRef.current, vertical: !flRef.current.vertical });
    addEventListener('pencase-rotate', rot);
    return () => removeEventListener('pencase-rotate', rot);
  }, []);

  // Dragging: by the handle, or by the round button when shrunk (a short tap opens it instead).
  const drag = useRef<{ dx: number; dy: number; sx: number; sy: number; moved: boolean } | null>(null);
  const down = (e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { dx: e.clientX - flRef.current.x, dy: e.clientY - flRef.current.y, sx: e.clientX, sy: e.clientY, moved: false };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 6) d.moved = true;
    if (d.moved) setFl((f) => clamp({ ...f, x: e.clientX - d.dx, y: e.clientY - d.dy }));
  };
  const up = (tapOpens: boolean) => () => {
    const d = drag.current;
    drag.current = null;
    if (d && !d.moved && tapOpens) save({ ...flRef.current, collapsed: false });
    else saveFloat(flRef.current);
  };

  const tap = (t: PenTool) => (t.id === tool.id ? openTool() : selectTool(t.id));

  if (fl.collapsed) {
    return (
      <div ref={box} className="pencase mini" style={{ left: fl.x, top: fl.y }} onPointerDown={down} onPointerMove={move} onPointerUp={up(true)} onPointerCancel={up(false)}
        title="Portapenne: tocca per aprire, trascina per spostare">
        <KindIcon kind={tool.kind} size={22} />
        {!['eraser', 'lasso', 'laser'].includes(tool.kind) && <span className="dot-color" style={{ background: tool.color === 'ink' ? ink ?? 'var(--text)' : tool.color }} />}
      </div>
    );
  }
  return (
    <div ref={box} className={fl.vertical ? 'pencase vertical' : 'pencase'} style={{ left: fl.x, top: fl.y }} onPointerDown={(e) => e.stopPropagation()}>
      <span className="grip" onPointerDown={down} onPointerMove={move} onPointerUp={up(false)} onPointerCancel={up(false)} title="Trascina"><GripVertical size={16} /></span>
      <button className="pc-name" onClick={openCase} title="Portapenne">{pc.name.slice(0, 1).toUpperCase()}</button>
      {pc.tools.map((t) => <ToolButton key={t.id} t={t} on={t.id === tool.id} ink={ink} left={!!fl.vertical} onClick={() => tap(t)} />)}
      <button className="pen-btn add" onClick={() => { addTool(); openTool(); }} title="Aggiungi" aria-label="Aggiungi strumento"><Plus size={18} /></button>
      <button className="pen-btn small" onClick={() => save({ ...fl, collapsed: true })} title="Riduci" aria-label="Riduci portapenne"><Minimize2 size={15} /></button>
    </div>
  );
}

function ToolButton({ t, on, onClick, ink, left }: { t: PenTool; on: boolean; onClick: () => void; ink?: string; left?: boolean }) {
  const color = t.color === 'ink' ? ink ?? 'var(--text)' : t.color;
  return (
    <button className={on ? 'pen-btn art on' : 'pen-btn art'} onClick={onClick} title={`${kindLabel(t.kind)} ${fmtSize(t)}${on ? ' — tocca di nuovo per le opzioni' : ''}`} aria-label={kindLabel(t.kind)} style={{ '--ink': color } as React.CSSProperties}>
      <PenArt kind={t.kind} color={t.color} ink={ink} left={left} />
      {t.kind !== 'lasso' && t.kind !== 'laser' && <SizeDot mm={t.sizeMode === 'screen' ? (t.px ?? 3) / 3.8 : t.mm} color={t.color} ink={ink} eraser={t.kind === 'eraser'} />}
    </button>
  );
}

function ZoomPanel({ zoom, onZoom }: { zoom: number; onZoom: (z: number) => void }) {
  const zp = useZoomPrefs();
  const [editing, setEditing] = useState(false);
  const [fav, setFav] = useState('');
  const pct = Math.round(zoom * 100);
  const favNum = parseInt(fav, 10);
  const favOk = favNum >= MIN_PCT && favNum <= MAX_PCT;
  return (
    <>
      <div className="ink-row">
        <button className="tool" disabled={zp.locked} onClick={() => onZoom(zoom / 1.25)} aria-label="Riduci zoom"><Minus size={18} /></button>
        <input className="num" type="number" min={MIN_PCT} max={MAX_PCT} value={pct} disabled={zp.locked} aria-label="Zoom in percentuale"
          onChange={(e) => { const v = parseInt(e.target.value, 10); if (v >= MIN_PCT && v <= MAX_PCT) onZoom(v / 100); }} />
        <span>%</span>
        <button className="tool" disabled={zp.locked} onClick={() => onZoom(zoom * 1.25)} aria-label="Aumenta zoom"><Plus size={18} /></button>
        <button className="chip" disabled={zp.locked} onClick={() => onZoom(1)}>Adatta alla larghezza</button>
      </div>
      <p className="panel-label">Preferiti</p>
      <div className="ink-row wrap">
        {zp.presets.map((p) => (
          <button key={p} className={pct === p ? 'chip on' : 'chip'} disabled={zp.locked && !editing}
            onClick={() => (editing ? setZoomPrefs({ presets: zp.presets.filter((x) => x !== p) }) : onZoom(p / 100))}>
            {p}%{editing && <X size={12} />}
          </button>
        ))}
        <button className="text-btn" onClick={() => setEditing(!editing)}>{editing ? 'Fatto' : 'Modifica'}</button>
      </div>
      <div className="ink-row">
        <input className="num" type="number" min={MIN_PCT} max={MAX_PCT} placeholder={String(pct)} value={fav} aria-label="Nuovo preferito in percentuale"
          onChange={(e) => setFav(e.target.value)} />
        <span>%</span>
        <button className="chip" disabled={!favOk && fav !== ''} onClick={() => { setZoomPrefs({ presets: [...zp.presets, favOk ? favNum : pct] }); setFav(''); }}>
          <Plus size={12} /> Aggiungi ai preferiti
        </button>
      </div>
      <label className="check-opt">
        <input type="checkbox" checked={zp.locked} onChange={(e) => setZoomPrefs({ locked: e.target.checked })} />
        Blocca lo zoom (con due dita la pagina scorre invece di zoomare)
      </label>
      <p className="muted small">Zoom da {MIN_PCT}% a {MAX_PCT}%. Con due dita sul foglio lo zoom parte dal punto tra le dita.</p>
    </>
  );
}

function LayersPanel({ block, onChange }: { block: InkBlock; onChange: (b: InkBlock) => void }) {
  const layers = block.layers!;
  const { page: curIdx } = useCurrentPage(block.id);
  const curPage = block.pages[Math.min(curIdx, block.pages.length - 1)];
  const pageNo = (id?: string) => block.pages.findIndex((p) => p.id === id) + 1;
  const set = (ls: typeof layers, active = block.activeLayer) => onChange({ ...block, layers: ls, activeLayer: active });
  const upd = (id: string, p: Partial<(typeof layers)[0]>) => set(layers.map((l) => (l.id === id ? { ...l, ...p } : l)));
  const counts = new Map<string, number>();
  for (const pg of block.pages) for (const s of pg.strokes) counts.set(s.layer ?? 'base', (counts.get(s.layer ?? 'base') ?? 0) + 1);
  const move = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= layers.length) return; const ls = [...layers]; [ls[i], ls[j]] = [ls[j], ls[i]]; set(ls); };
  const remove = async (id: string) => {
    if (layers.length === 1) return;
    const n = counts.get(id) ?? 0;
    if (n && !(await confirmAsk(`Eliminare il livello e i suoi ${n} tratti?`))) return;
    const left = layers.filter((l) => l.id !== id);
    onChange({ ...block, layers: left, activeLayer: block.activeLayer === id ? left[left.length - 1].id : block.activeLayer,
      pages: block.pages.map((p) => ({ ...p, strokes: p.strokes.filter((s) => (s.layer ?? 'base') !== id) })) });
  };
  return (
    <>
      {(() => { const a = layers.find((l) => l.id === block.activeLayer); return a?.pageId && a.pageId !== curPage?.id
        ? <p className="small warn">Il livello selezionato esiste solo a pagina {pageNo(a.pageId)}: sulle altre pagine scrivi sul Livello 1.</p> : null; })()}
      <p className="muted small">Scrivi sul livello selezionato. Gli altri restano sotto o sopra: puoi nasconderli o renderli trasparenti. La gomma cancella solo sul livello selezionato.</p>
      <div className="layers">
        {[...layers].map((l, i) => ({ l, i })).reverse().map(({ l, i }) => (
          <div key={l.id} className={block.activeLayer === l.id ? 'layer on' : 'layer'}>
            <button className="icon small" onClick={() => upd(l.id, { visible: !l.visible })} aria-label={l.visible ? 'Nascondi' : 'Mostra'} title={l.visible ? 'Nascondi' : 'Mostra'}>
              {l.visible ? <Eye size={17} /> : <EyeOff size={17} />}
            </button>
            <button className="layer-name" onClick={() => set(layers, l.id)} onDoubleClick={async () => { const n = await ask('Nome del livello', l.name); if (n) upd(l.id, { name: n }); }}>
              {l.name} <small className="muted">{l.pageId ? `solo pagina ${pageNo(l.pageId)}` : 'tutta la nota'} · {(counts.get(l.id) ?? 0) === 1 ? '1 tratto' : `${counts.get(l.id) ?? 0} tratti`}</small>
            </button>
            <input className="layer-opacity" type="range" min={0} max={100} value={Math.round(l.opacity * 100)} aria-label="Trasparenza"
              onChange={(e) => upd(l.id, { opacity: +e.target.value / 100 })} title={`Opacità ${Math.round(l.opacity * 100)}%`} />
            <button className="icon small" onClick={() => move(i, 1)} disabled={i === layers.length - 1} aria-label="Sposta sopra" title="Sposta sopra"><ArrowUp size={15} /></button>
            <button className="icon small" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Sposta sotto" title="Sposta sotto"><ArrowDown size={15} /></button>
            {layers.length > 1 && <button className="icon small" onClick={() => remove(l.id)} aria-label="Elimina livello" title="Elimina livello"><Trash2 size={15} /></button>}
          </div>
        ))}
      </div>
      <div className="row">
        <button className="btn" onClick={() => { const id = uid(); set([...layers, { id, name: `Livello ${layers.length + 1}`, visible: true, opacity: 1 }], id); }}><Plus size={14} /> Livello su tutta la nota</button>
        {block.format !== 'infinite' && block.pages.length > 1 && curPage && (
          <button className="btn" onClick={() => { const id = uid(); set([...layers, { id, name: `Livello ${layers.length + 1}`, visible: true, opacity: 1, pageId: curPage.id }], id); }}><Plus size={14} /> Solo su questa pagina ({curIdx + 1})</button>
        )}
        <button className="btn" onClick={async () => { const l = layers.find((x) => x.id === block.activeLayer); const n = l && await ask('Nome del livello', l.name); if (l && n) upd(l.id, { name: n }); }}>Rinomina</button>
      </div>
    </>
  );
}

const MIN_PCT = 10, MAX_PCT = 1600;


// Slider positions map to sizes on a log scale (fine steps for thin pens).
const MIN_MM = 0.1;
const toSlider = (mm: number, max: number) => Math.round((Math.log(mm / MIN_MM) / Math.log(max / MIN_MM)) * 1000);
const fromSlider = (v: number, max: number) => { const mm = MIN_MM * Math.pow(max / MIN_MM, v / 1000); return mm < 1 ? Math.round(mm * 100) / 100 : Math.round(mm * 10) / 10; };
const pxRange = (eraser: boolean) => (eraser ? [2, 300] : [0.3, 60]);
const pxToSlider = (px: number, eraser: boolean) => { const [a, b] = pxRange(eraser); return Math.round((Math.log(px / a) / Math.log(b / a)) * 1000); };
const pxFromSlider = (v: number, eraser: boolean) => { const [a, b] = pxRange(eraser); const px = a * Math.pow(b / a, v / 1000); return px < 10 ? Math.round(px * 10) / 10 : Math.round(px); };
const QUICK = ['ink', '#e53935', '#1e88e5', '#43a047', '#fb8c00', '#8e24aa', '#ffeb3b', '#9e9e9e'];

const KIND_GROUPS: { name: string; kinds: Kind[] }[] = [
  { name: 'Per scrivere', kinds: ['pen', 'fountain', 'pencil', 'marker', 'calligraphy', 'brush'] },
  { name: 'Per evidenziare', kinds: ['highlighter', 'tape'] },
  { name: 'Altro', kinds: ['eraser', 'lasso', 'laser'] },
];
const SHORT: Record<Kind, string> = { pen: 'Sfera', fountain: 'Stilografica', calligraphy: 'Calligrafica', brush: 'Pennello', marker: 'Pennarello', pencil: 'Matita', highlighter: 'Evidenziatore', tape: 'Nastro', laser: 'Laser', lasso: 'Lazo', eraser: 'Gomma' };
const QUICK_MM = [0.25, 0.4, 0.7, 1.2, 2];
const QUICK_MM_WIDE = [3, 5, 8, 12, 20];

/** What a line drawn with this tool looks like (colour, thickness, pressure). */
function StrokePreview({ tool }: { tool: PenTool }) {
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = cv.current!;
    const r = c.getBoundingClientRect();
    const dpr = Math.min(2, devicePixelRatio || 1);
    c.width = Math.max(1, Math.round(r.width * dpr)); c.height = Math.max(1, Math.round(r.height * dpr));
    const ctx = c.getContext('2d')!;
    const k = 1.35; // screen px per page unit, about 100% zoom on a tablet
    ctx.setTransform(k * dpr, 0, 0, k * dpr, 0, 0);
    const W = r.width / k, H = r.height / k;
    if (tool.kind === 'eraser' || tool.kind === 'lasso' || tool.kind === 'laser') return;
    const pts: number[] = [];
    for (let i = 0; i <= 60; i++) { const t = i / 60; pts.push(12 + t * (W - 24), H / 2 + Math.sin(t * Math.PI * 2) * H * 0.22, 0.25 + 0.75 * Math.sin(t * Math.PI)); }
    drawStroke(ctx, { tool: tool.kind as DrawKind, color: tool.color, size: toolUnits(tool, k), pressure: tool.pressure, opacity: tool.opacity, pts }, getComputedStyle(document.body).color);
  });
  return <canvas ref={cv} className="stroke-preview" aria-hidden />;
}

/** Options for one tool: kind, colour, thickness. Pressure, tilt and units under "Altre opzioni". */
function ToolEditor({ tool, canDelete }: { tool: PenTool; canDelete: boolean }) {
  const st = useTools();
  const [more, setMore] = useState(false);
  const [hex, setHex] = useState(tool.color === 'ink' ? '' : tool.color);
  const set = (p: Partial<PenTool>) => updateTool({ ...tool, ...p });
  const pickColor = (c: string) => { set({ color: c }); if (c !== 'ink') { rememberColor(c); setHex(c); } };
  const isEraser = tool.kind === 'eraser';
  const noInk = isEraser || tool.kind === 'lasso' || tool.kind === 'laser';
  const hasPressure = PRESSURE_KINDS.has(tool.kind);
  const screen = tool.sizeMode === 'screen';
  const wide = isEraser || tool.kind === 'highlighter' || tool.kind === 'tape';
  const max = isEraser ? 50 : 20;
  const swatch = (c: string) => (
    <button key={c} className={tool.color === c ? 'sw on' : 'sw'} style={{ background: c === 'ink' ? 'var(--text)' : c }} aria-label={c === 'ink' ? 'Automatico' : c} title={c === 'ink' ? 'Automatico (nero / bianco)' : c} onClick={() => pickColor(c)} />
  );
  return (
    <div className="opts">
      {!noInk && <StrokePreview tool={tool} />}
      {KIND_GROUPS.map((g) => (
        <div key={g.name}>
          <p className="set-sub">{g.name}</p>
          <div className="kind-row">
            {g.kinds.map((k) => (
              <button key={k} className={tool.kind === k ? 'kind on' : 'kind'} title={kindLabel(k)} aria-label={kindLabel(k)}
                onClick={() => set({ kind: k, pressure: PRESSURE_KINDS.has(k) ? (tool.pressure || k === 'brush' || k === 'calligraphy') : false, eraseMode: tool.eraseMode ?? 'area' })}>
                <KindIcon kind={k} size={19} /><small>{SHORT[k]}</small>
              </button>
            ))}
          </div>
        </div>
      ))}

      {isEraser && (
        <div>
          <p className="set-sub">Cosa cancella</p>
          <div className="seg full">
            <button className={(tool.eraseMode ?? 'area') === 'area' ? 'on' : ''} onClick={() => set({ eraseMode: 'area' })}>Solo dove passo</button>
            <button className={tool.eraseMode === 'stroke' ? 'on' : ''} onClick={() => set({ eraseMode: 'stroke' })}>Il tratto intero</button>
          </div>
        </div>
      )}
      {!noInk && (
        <div>
          <p className="set-sub">Colore</p>
          <div className="sw-row">
            {QUICK.map(swatch)}
            <button className={more ? 'sw more on' : 'sw more'} onClick={() => setMore(!more)} aria-label="Altri colori" title="Altri colori"><Plus size={14} /></button>
          </div>
          {more && (
            <div className="more-colors">
              <ColorWheel value={/^#[0-9a-f]{6}$/i.test(hex) ? hex : '#1e88e5'} onChange={(c) => { set({ color: c }); setHex(c); }} />
              <div className="palette">{PALETTE.flat().map(swatch)}</div>
              {st.recentColors.length > 0 && <><p className="set-sub">Usati di recente</p><div className="sw-row">{st.recentColors.map(swatch)}</div></>}
              <input className="hex" value={hex} placeholder="#RRGGBB" maxLength={7} aria-label="Codice esadecimale del colore"
                onChange={(e) => { const v = e.target.value.startsWith('#') ? e.target.value : '#' + e.target.value; setHex(v); if (/^#[0-9a-f]{6}$/i.test(v)) set({ color: v.toLowerCase() }); }}
                onBlur={() => /^#[0-9a-f]{6}$/i.test(hex) && rememberColor(hex.toLowerCase())} />
            </div>
          )}
        </div>
      )}

      {tool.kind !== 'lasso' && tool.kind !== 'laser' && (
        <div>
          <p className="set-sub">Spessore: <b>{screen ? fmtPx(tool.px ?? 3) : fmtMm(tool.mm)}</b></p>
          {!screen && (
            <div className="size-quick">
              {(wide ? QUICK_MM_WIDE : QUICK_MM).map((mm, qi) => (
                <button key={mm} className={Math.abs(tool.mm - mm) < 0.01 ? 'on' : ''} onClick={() => set({ mm })} aria-label={fmtMm(mm)} title={fmtMm(mm)}>
                  <SizeDot mm={mm} color={tool.color} eraser={isEraser} px={[4, 7, 11, 15, 20][qi]} />
                </button>
              ))}
            </div>
          )}
          <input className="slider" type="range" min={0} max={1000}
            value={screen ? pxToSlider(tool.px ?? 3, isEraser) : toSlider(tool.mm, max)}
            onChange={(e) => (screen ? set({ px: pxFromSlider(+e.target.value, isEraser) }) : set({ mm: fromSlider(+e.target.value, max) }))} aria-label="Spessore" />
        </div>
      )}

      {tool.kind !== 'lasso' && tool.kind !== 'laser' && (
        <More>
          {!isEraser && tool.kind !== 'tape' && (
            <div>
              <p className="set-sub">Opacità: <b>{Math.round((tool.opacity ?? 1) * 100)}%</b></p>
              <input className="slider" type="range" min={10} max={100} step={5} value={Math.round((tool.opacity ?? 1) * 100)} onChange={(e) => set({ opacity: +e.target.value / 100 })} aria-label="Opacità" />
            </div>
          )}
          <label className="opt">
            <span className="opt-l"><span>Spessore uguale a ogni zoom</span><small>{screen ? 'In pixel sullo schermo' : 'In mm sul foglio: cresce con lo zoom'}</small></span>
            <input type="checkbox" className="switch" checked={screen} onChange={(e) => set(e.target.checked ? { sizeMode: 'screen', px: tool.px ?? (isEraser ? 30 : 3) } : { sizeMode: 'paper' })} />
          </label>
          {hasPressure && (
            <label className="opt">
              <span className="opt-l"><span>Pressione della penna</span><small>Premendo di più la linea si allarga</small></span>
              <input type="checkbox" className="switch" checked={tool.pressure} onChange={(e) => set({ pressure: e.target.checked })} />
            </label>
          )}
          {hasPressure && (
            <label className="opt">
              <span className="opt-l"><span>Inclinazione della penna</span><small>{tiltSupported() ? 'Penna inclinata = tratto più largo' : 'Non ancora rilevata su questo dispositivo'}</small></span>
              <input type="checkbox" className="switch" checked={!!tool.tilt} onChange={(e) => set({ tilt: e.target.checked })} />
            </label>
          )}
        </More>
      )}

      <div className="opts-foot">
        <button className="text-btn" onClick={() => { const c = currentCase(); const copy = { ...tool, id: Math.random().toString(36).slice(2, 10) }; updateCase({ ...c, tools: [...c.tools, copy] }); selectTool(copy.id); }}><Copy size={15} /> Duplica</button>
        {canDelete && <button className="text-btn danger" onClick={() => removeTool(tool.id)}><Trash2 size={15} /> Togli dal portapenne</button>}
      </div>
    </div>
  );
}

const STAB = [{ id: 0, label: 'Spenta' }, { id: 3, label: 'Leggera' }, { id: 6, label: 'Media' }, { id: 9, label: 'Forte' }];

/** The pen cases: pick one, make a new one; options of the current one, grouped. */
function CaseEditor({ pc }: { pc: PenCase }) {
  const st = useTools();
  const choose = (c: PenCase) => setTools({ caseId: c.id, toolId: c.tools[0].id, prevToolId: null });
  const create = async () => {
    const name = await ask('Nome del nuovo portapenne', 'Nuovo portapenne');
    if (!name) return;
    const c: PenCase = { id: Math.random().toString(36).slice(2, 10), name, spen: 'eraser', tools: currentCase().tools.map((t) => ({ ...t, id: Math.random().toString(36).slice(2, 10) })) };
    setTools({ cases: [...st.cases, c] });
    choose(c);
  };
  const rename = async () => { const name = await ask('Nuovo nome del portapenne', pc.name); if (name) updateCase({ ...pc, name }); };
  const remove = async () => {
    if (st.cases.length <= 1 || !(await confirmAsk(`Eliminare il portapenne "${pc.name}"?`))) return;
    const left = st.cases.filter((c) => c.id !== pc.id);
    setTools({ cases: left, caseId: left[0].id, toolId: left[0].tools[0].id, prevToolId: null });
  };
  const stab = st.stabilize ?? 0;
  const vertical = (() => { try { return JSON.parse(localStorage.getItem('penCaseFloat') || '{}').vertical; } catch { return false; } })();
  return (
    <div className="opts">
      <div>
        <p className="set-sub">I tuoi portapenne</p>
        <div className="case-list">
          {st.cases.map((c) => (
            <button key={c.id} className={c.id === pc.id ? 'case-row on' : 'case-row'} onClick={() => choose(c)} aria-pressed={c.id === pc.id}>
              <b>{c.name}</b>
              <span className="case-dots">{c.tools.filter((t) => !['eraser', 'lasso', 'laser'].includes(t.kind)).slice(0, 8).map((t) => <i key={t.id} style={{ background: t.color === 'ink' ? 'var(--text)' : t.color }} />)}</span>
              {c.id === pc.id && <Check size={17} />}
            </button>
          ))}
          <button className="case-row add" onClick={create}><Plus size={16} /> Nuovo portapenne</button>
        </div>
        <div className="row case-actions">
          <button className="text-btn" onClick={rename}>Rinomina “{pc.name}”</button>
          {st.cases.length > 1 && <button className="text-btn danger" onClick={remove}>Elimina</button>}
        </div>
      </div>
      <Opt label="Tasto della S Pen" hint={`In “${pc.name}”`}>
        <select className="select" value={pc.spen} onChange={(e) => updateCase({ ...pc, spen: e.target.value as PenCase['spen'] })}>
          {SPEN_ACTIONS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
        </select>
      </Opt>
      {pc.spen !== 'undo' && pc.spen !== 'previous' && pc.spen !== 'none' && <SPenModeSeg />}
      <div>
        <p className="set-sub">Tratto più morbido (stabilizzazione)</p>
        <Seg full value={STAB.reduce((b, x) => (Math.abs(x.id - stab) < Math.abs(b.id - stab) ? x : b)).id} options={STAB} onChange={(v) => setTools({ stabilize: v })} />
      </div>
      <Opt label="Disposizione">
        <Seg value={vertical ? 'v' : 'h'} options={[{ id: 'h', label: 'Orizzontale' }, { id: 'v', label: 'Verticale' }]} onChange={(v) => { if ((v === 'v') !== !!vertical) dispatchEvent(new Event('pencase-rotate')); }} />
      </Opt>
    </div>
  );
}

/** How the S Pen button switches tool: while held, or one press on / one press off (per device). */
export function SPenModeSeg() {
  const [m, setM] = useState(getSPenMode());
  return (
    <div className="seg full">
      <button className={m === 'hold' ? 'on' : ''} onClick={() => { setSPenMode('hold'); setM('hold'); }}>Finché lo tieni premuto</button>
      <button className={m === 'toggle' ? 'on' : ''} onClick={() => { setSPenMode('toggle'); setM('toggle'); }}>Premi una volta / di nuovo</button>
    </div>
  );
}

/** Extra writing space to the right / below the current page (like wider margins). */
function ExtendPanel({ block, onChange }: { block: InkBlock; onChange: (b: InkBlock) => void }) {
  const { page: i } = useCurrentPage(block.id);
  const idx = Math.min(i, block.pages.length - 1);
  const pg = block.pages[idx];
  const STEP = 50 / (210 / 800); // 5 cm in page units
  const set = (ext: { r?: number; b?: number } | undefined) => onChange({ ...block, pages: block.pages.map((p, j) => (j === idx ? { ...p, ext } : p)) });
  const r = pg.ext?.r ?? 0, b = pg.ext?.b ?? 0;
  const cm = (u: number) => Math.round((u * 210) / 800 / 10);
  return (
    <>
      <p className="muted small">Pagina {idx + 1}: aggiungi spazio per scrivere oltre il bordo del foglio. Nel PDF esportato la pagina diventa più grande.</p>
      <div className="row">
        <button className="btn" onClick={() => set({ r: r + STEP, b })}>+ 5 cm a destra</button>
        <button className="btn" onClick={() => set({ r, b: b + STEP })}>+ 5 cm sotto</button>
      </div>
      {(r > 0 || b > 0) && (
        <div className="row">
          <span className="muted small">Spazio extra: {cm(r)} cm a destra, {cm(b)} cm sotto</span>
          <button className="text-btn" onClick={() => set(undefined)}>Togli lo spazio extra</button>
        </div>
      )}
      {block.pages.length > 1 && (
        <button className="btn" onClick={() => onChange({ ...block, pages: block.pages.map((p) => ({ ...p, ext: r || b ? { r, b } : undefined })) })}>
          Applica a tutte le {block.pages.length} pagine
        </button>
      )}
    </>
  );
}

/** Insert on the current page: sticky note, sticker, own image; paste what was copied. */
function InsertPanel({ block, onDone }: { block: InkBlock; onDone: () => void }) {
  const { page: i } = useCurrentPage(block.id);
  const pageId = block.pages[Math.min(i, block.pages.length - 1)].id;
  const file = useRef<HTMLInputElement>(null);
  const send = (detail: object) => { dispatchEvent(new CustomEvent('ink-insert', { detail: { pageId, ...detail } })); onDone(); };
  const id = () => Math.random().toString(36).slice(2, 10);
  const addImage = async (f: File) => {
    const { addFile } = await import('../files');
    const hash = await addFile(f, f.type || 'image/png');
    const img = new Image();
    img.src = URL.createObjectURL(f);
    await img.decode().catch(() => {});
    const w = 300, h = img.naturalWidth ? (300 * img.naturalHeight) / img.naturalWidth : 200;
    send({ item: { id: id(), type: 'image', file: hash, x: 0, y: 0, w, h } });
  };
  return (
    <>
      <p className="panel-label">Post-it</p>
      <div className="sw-row">
        {STICKY_COLORS.map((c) => <button key={c} className="sw" style={{ background: c, width: 38, height: 38, borderRadius: 6 }} aria-label="Post-it"
          onClick={async () => { const t = await ask('Testo del post-it', ''); send({ item: { id: id(), type: 'sticky', color: c, text: t ?? '', x: 0, y: 0, w: 180, h: 140 } }); }} />)}
      </div>
      <p className="panel-label">Adesivi</p>
      <div className="stickers">
        {STICKERS.map((st) => <button key={st.id} className="sticker" title={st.label} aria-label={st.label} onClick={() => send({ item: { id: id(), type: 'sticker', sticker: st.id, x: 0, y: 0, w: 90, h: 90 } })}><img src={st.src} alt="" /></button>)}
      </div>
      <p className="panel-label">Collegamenti</p>
      <div className="row">
        <button className="btn" onClick={async () => { const u = await ask('Indirizzo del sito o del video'); if (!u) return; const url = normalizeUrl(u); const label = (await ask('Testo del collegamento', isVideo(url) ? 'Guarda il video' : url.replace(/^https?:\/\//, ''))) || url; send({ item: { id: id(), type: 'link', url, text: label, x: 0, y: 0, w: 220, h: 44 } }); }}><Globe size={16} /> Link a sito o video</button>
        <button className="btn" onClick={() => { const pi = Math.min(i, block.pages.length - 1); setLinkClipboard({ target: { note: noteIdOf(block.id), page: pageId }, label: `${document.querySelector<HTMLInputElement>('.title')?.value || 'Nota'} · p. ${pi + 1}` }); void notify('Collegamento a questa pagina copiato: incollalo in un\'altra nota da Inserisci.'); onDone(); }}><Link2 size={16} /> Copia link a questa pagina</button>
        {linkClipboard && <button className="btn" onClick={() => send({ link: true })}><Link2 size={16} /> Incolla collegamento</button>}
        {linkClipboard && clipboard.strokes.length > 0 && <button className="btn" onClick={() => send({ link: true, excerpt: true })}><Link2 size={16} /> Incolla estratto con collegamento</button>}
      </div>
      <div className="row">
        <button className="btn" onClick={() => file.current?.click()}><ImageIcon size={16} /> Immagine o adesivo tuo</button>
        <button className="btn" disabled={!clipboard.strokes.length && !clipboard.items.length} onClick={() => send({ paste: true })}><ClipboardPaste size={16} /> Incolla</button>
      </div>
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) addImage(f); }} />
      <p className="muted small">Per spostare, ridimensionare, ruotare o eliminare un oggetto, selezionalo con il lazo.</p>
    </>
  );
}


// ---- 1.2 tools ----

/** Words people may type for each tool, besides its name. */
const TOOL_WORDS: Record<string, string> = {
  finger: 'dito penna palmo scrivere', float: 'finestra video youtube sito pagina web picture in picture film vlc', textsel: 'testo pdf seleziona sottolinea sottolineatura barra evidenzia copia', search: 'cerca trova', undo: 'indietro annulla', redo: 'avanti ripeti', zoom: 'ingrandisci rimpicciolisci percentuale',
  pages: 'miniature pagine barra laterale', grid: 'griglia riordina pagine', paper: 'foglio carta righe quadretti formato a4 colore', layers: 'livelli strati',
  extend: 'allarga margine spazio', insert: 'post-it adesivi immagine foto incolla', link: 'link collegamento sito video wikipedia pulsante',
  highlights: 'evidenziature evidenziato indice sottolineato riassunto estratti', plane: 'grafico assi cartesiano funzione dati tabella', signature: 'firma firmare', ruler: 'righello linea dritta misura', square: 'squadra angolo 45 30 60',
  protractor: 'goniometro angoli gradi arco', magnifier: 'lente scrivere piccolo', reading: 'lettura leggere presentazione', timer: 'timer pomodoro studio tempo',
};

/** Type the name of what you need: tools of the bar, pens and actions. */
function ToolSearch({ items, onRun, onKind }: { items: BarItem[]; onRun: (run: () => void) => void; onKind: (k: Kind) => void }) {
  const [q, setQ] = useState('');
  const t = q.trim().toLowerCase();
  const norm = (x: string) => x.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const match = (text: string) => !t || norm(text).includes(norm(t));
  const tools = items.filter((it) => it.show && it.id !== 'search' && match(`${it.label} ${toolInfo(it.id)?.short ?? ''} ${TOOL_WORDS[it.id] ?? ''}`));
  const kinds = KINDS.filter((k) => match(`${k.label} ${SHORT[k.id]} penna strumento`));
  return (
    <div className="opts">
      <input className="search" autoFocus placeholder="Es. gomma, righello, grafico…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Nome dello strumento" />
      <div className="search-res">
        {tools.map((it) => (
          <button key={it.id} className="res-row" disabled={it.disabled} onClick={() => onRun(it.run)}>
            <span className="more-ic">{TOOL_ICONS[it.id] ?? it.icon}</span><span>{toolInfo(it.id)?.label ?? it.label}</span><small>{toolInfo(it.id)?.group}</small>
          </button>
        ))}
        {kinds.map((k) => (
          <button key={k.id} className="res-row" onClick={() => onKind(k.id)}>
            <span className="more-ic"><KindIcon kind={k.id} size={19} /></span><span>{k.label}</span><small>Portapenne</small>
          </button>
        ))}
        {!tools.length && !kinds.length && <p className="set-hint">Nessuno strumento con questo nome.</p>}
      </div>
    </div>
  );
}

function useCurrentPageId(block: InkBlock) {
  const { page: i } = useCurrentPage(block.id);
  return block.pages[Math.min(i, block.pages.length - 1)].id;
}
const nid = () => Math.random().toString(36).slice(2, 10);

const LINK_STYLES: { id: NonNullable<PageItem['linkStyle']>; label: string; hint: string }[] = [
  { id: 'card', label: 'Anteprima', hint: 'Titolo, riassunto e immagine (come Wikipedia)' },
  { id: 'button', label: 'Pulsante', hint: 'Un pulsante con il tuo testo' },
  { id: 'short', label: 'Link breve', hint: 'Solo il testo, sottolineato' },
  { id: 'full', label: 'Link esteso', hint: 'L’indirizzo completo' },
];

/** A link on the page: to a site, a video or another note, in one of four looks. */
/** Open a video, a web page or a video file of the device in the floating window. */
function FloatPanel({ onDone }: { onDone: () => void }) {
  const [url, setUrl] = useState('');
  const [mode, setMode] = useState(getLinkOpen());
  const file = useRef<HTMLInputElement>(null);
  const go = () => { const u = url.trim(); if (!u) return; floatUrl(normalizeUrl(u)); onDone(); };
  return (
    <div className="opts">
      <p className="set-hint">Un video o un sito restano in una finestrella sopra la nota mentre scrivi: la sposti dalla barra, la ingrandisci dall’angolo e la riduci a una striscia. Niente viene scaricato.</p>
      <input className="search" autoFocus inputMode="url" placeholder="Indirizzo di un video (YouTube, Vimeo…) o di un sito" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} aria-label="Indirizzo da aprire" />
      <button className="btn primary" disabled={!url.trim()} onClick={go}>Apri nella finestra</button>
      <button className="btn" onClick={() => file.current?.click()}><Film size={16} /> Video o audio dal dispositivo</button>
      <input ref={file} type="file" accept="video/*,audio/*,.mkv,.avi,.mov,.m4v" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { floatFile(f); onDone(); } }} />
      <p className="panel-label">I link nelle note si aprono</p>
      <Seg full value={mode} options={[{ id: 'float', label: 'Nella finestra mobile' }, { id: 'browser', label: 'Nel browser' }]} onChange={(v) => { setLinkOpen(v); setMode(v); }} />
    </div>
  );
}

function LinkPanel({ block, onDone }: { block: InkBlock; onDone: () => void }) {
  const pageId = useCurrentPageId(block);
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [style, setStyle] = useState<NonNullable<PageItem['linkStyle']>>('button');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const toNote = !url && !!linkClipboard;
  const insert = async () => {
    setErr('');
    const u = url.trim() ? normalizeUrl(url.trim()) : '';
    if (!u && !linkClipboard) { setErr('Scrivi un indirizzo, oppure copia prima il collegamento a una nota.'); return; }
    let label = text.trim() || (u ? (isVideo(u) ? 'Guarda il video' : u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')) : linkClipboard!.label);
    let desc: string | undefined, thumb: string | undefined;
    if (style === 'card' && u) {
      setBusy(true);
      try {
        const { linkPreview } = await import('./WebSnapshot');
        const pv = await linkPreview(u);
        if (!text.trim()) label = pv.title; desc = pv.desc; thumb = pv.thumb;
      } catch { /* no preview: the card shows just the title */ }
      setBusy(false);
    }
    const w = style === 'card' ? 320 : style === 'full' ? 300 : 200;
    const item: PageItem = { id: nid(), type: 'link', ...(u ? { url: u } : { target: linkClipboard!.target }), text: label, linkStyle: style, desc, thumb, x: 0, y: 0, w, h: style === 'card' ? 110 : 44 };
    dispatchEvent(new CustomEvent('ink-insert', { detail: { pageId, item } }));
    onDone();
  };
  return (
    <div className="opts">
      <input className="search" autoFocus inputMode="url" placeholder={linkClipboard ? `Indirizzo, oppure lascia vuoto per “${linkClipboard.label}”` : 'Indirizzo del sito o del video'} value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Indirizzo" />
      <input className="search" placeholder={style === 'card' ? 'Titolo (facoltativo: lo prendo dalla pagina)' : 'Testo da mostrare (facoltativo)'} value={text} onChange={(e) => setText(e.target.value)} aria-label="Testo del link" />
      <div className="link-styles">
        {LINK_STYLES.map((s) => (
          <button key={s.id} className={style === s.id ? 'link-style on' : 'link-style'} onClick={() => setStyle(s.id)} aria-pressed={style === s.id}>
            <span className={`ls-demo ls-${s.id}`}>{s.id === 'card' ? <><i /><span><b>Titolo</b><small>Riassunto…</small></span></> : s.id === 'button' ? 'Apri' : s.id === 'short' ? 'link' : 'sito.it/pagina'}</span>
            <b>{s.label}</b><small>{s.hint}</small>
          </button>
        ))}
      </div>
      {toNote && <p className="set-hint">Senza indirizzo, il link porta alla nota copiata: “{linkClipboard!.label}”.</p>}
      {err && <p className="set-msg">{err}</p>}
      <button className="btn primary" disabled={busy} onClick={insert}>{busy ? 'Leggo la pagina…' : 'Inserisci il link'}</button>
    </div>
  );
}

/** Empty plane to draw on, or one with a little table of values. */
function PlanePanel({ block, onDone }: { block: InkBlock; onDone: () => void }) {
  const pageId = useCurrentPageId(block);
  const [quad, setQuad] = useState<1 | 2 | 4>(4);
  const [data, setData] = useState(false);
  const insert = () => {
    const size = quad === 1 ? [300, 260] : quad === 2 ? [380, 220] : [340, 340];
    const item: PageItem = { id: nid(), type: 'plane', plane: newPlane(quad, data), x: 0, y: 0, w: size[0], h: size[1] };
    dispatchEvent(new CustomEvent('ink-insert', { detail: { pageId, item } }));
    onDone();
    if (data) setTimeout(() => dispatchEvent(new CustomEvent('plane-edit', { detail: item.id })), 250);
  };
  return (
    <div className="opts">
      <div>
        <p className="set-sub">Quadranti</p>
        <div className="plane-pick">
          {([1, 2, 4] as const).map((q) => (
            <button key={q} className={quad === q ? 'on' : ''} onClick={() => setQuad(q)} aria-pressed={quad === q}>
              <img alt="" src={planeDataUrl({ id: 'demo', type: 'plane', x: 0, y: 0, w: q === 2 ? 150 : 110, h: q === 2 ? 90 : 110, plane: { ...newPlane(q, false), xMax: 4, yMax: 4, xLabel: '', yLabel: '' } })} />
              {q === 1 ? '1 quadrante' : q === 2 ? '2 quadranti' : '4 quadranti'}
            </button>
          ))}
        </div>
      </div>
      <Seg full value={data ? 'd' : 'f'} options={[{ id: 'f', label: 'Libero, per disegnarci' }, { id: 'd', label: 'Con tabella di dati' }]} onChange={(v) => setData(v === 'd')} />
      <p className="set-hint">{data ? 'Scrivi i valori di x e y in una tabella: i punti compaiono sul grafico. Puoi comunque scriverci sopra con la penna.' : 'Assi e griglia: disegna tu la funzione con la penna.'} Per spostarlo o ingrandirlo usa il lazo.</p>
      <button className="btn primary" onClick={insert}>Inserisci il piano</button>
    </div>
  );
}

/** The table of a plane: points, axis names and ranges. */
function PlaneData({ block, id, onChange }: { block: InkBlock; id: string; onChange: (b: InkBlock) => void }) {
  const page = block.pages.find((p) => p.items?.some((x) => x.id === id));
  const it = page?.items?.find((x) => x.id === id);
  if (!page || !it?.plane) return <p className="set-hint">Il grafico non c’è più.</p>;
  const p = it.plane;
  const set = (np: Partial<typeof p>) => onChange({ ...block, pages: block.pages.map((pg) => (pg.id === page.id ? { ...pg, items: pg.items!.map((x) => (x.id === id ? { ...x, plane: { ...p, ...np } } : x)) } : pg)) });
  const num = (v: string) => { const n = parseFloat(v.replace(',', '.')); return isFinite(n) ? n : 0; };
  const rows = p.pts.length ? p.pts : [];
  const fit = () => {
    if (!p.pts.length) return;
    const mx = Math.max(...p.pts.map(([x]) => Math.abs(x))), my = Math.max(...p.pts.map(([, y]) => Math.abs(y)));
    const nice = (v: number) => { const st = niceStep(v || 1, 5); return Math.ceil((v || 1) / st) * st; };
    const neg = p.pts.some(([x]) => x < 0), negY = p.pts.some(([, y]) => y < 0);
    set({ xMax: nice(mx), yMax: nice(my), quad: negY ? 4 : neg ? 2 : p.quad });
  };
  return (
    <div className="opts">
      <div className="plane-table">
        <div className="pt-head"><input value={p.xLabel} onChange={(e) => set({ xLabel: e.target.value })} aria-label="Nome dell’asse x" /><input value={p.yLabel} onChange={(e) => set({ yLabel: e.target.value })} aria-label="Nome dell’asse y" /><span /></div>
        {rows.map(([x, y], i) => (
          <div key={i} className="pt-row">
            <input inputMode="decimal" defaultValue={String(x).replace('.', ',')} onBlur={(e) => set({ pts: p.pts.map((q, j) => (j === i ? [num(e.target.value), q[1]] : q)) })} aria-label={`x del punto ${i + 1}`} />
            <input inputMode="decimal" defaultValue={String(y).replace('.', ',')} onBlur={(e) => set({ pts: p.pts.map((q, j) => (j === i ? [q[0], num(e.target.value)] : q)) })} aria-label={`y del punto ${i + 1}`} />
            <button className="icon small" onClick={() => set({ pts: p.pts.filter((_, j) => j !== i) })} aria-label="Togli il punto"><Trash2 size={15} /></button>
          </div>
        ))}
        <button className="text-btn" onClick={() => set({ pts: [...p.pts, [p.pts.length ? p.pts[p.pts.length - 1][0] + 1 : 0, 0]] })}><Plus size={15} /> Aggiungi un punto</button>
      </div>
      <label className="opt"><span className="opt-l"><span>Unisci i punti con una linea</span></span><input type="checkbox" className="switch" checked={p.line} onChange={(e) => set({ line: e.target.checked })} /></label>
      <Opt label="Colore">
        <span className="sw-row">{['#1e88e5', '#e53935', '#43a047', '#8e24aa', '#222222'].map((c) => <button key={c} className={p.color === c ? 'sw on' : 'sw'} style={{ background: c }} onClick={() => set({ color: c })} aria-label={c} />)}</span>
      </Opt>
      <Opt label="Fino a" hint="Valore massimo sugli assi">
        <span className="pt-max">x <input inputMode="decimal" defaultValue={p.xMax} onBlur={(e) => set({ xMax: Math.max(0.1, Math.abs(num(e.target.value))) })} aria-label="Massimo x" /> y <input inputMode="decimal" defaultValue={p.yMax} onBlur={(e) => set({ yMax: Math.max(0.1, Math.abs(num(e.target.value))) })} aria-label="Massimo y" /></span>
      </Opt>
      <button className="btn" onClick={fit}>Adatta gli assi ai dati</button>
    </div>
  );
}

/** Put the saved signature on the page (draw it the first time). */
function SignaturePanel({ block, onDone }: { block: InkBlock; onDone: () => void }) {
  const pageId = useCurrentPageId(block);
  const sig = useSignature();
  const [draw, setDraw] = useState(!sig);
  const place = () => {
    const s = getSignature();
    if (!s) return;
    // About 5 cm wide on the page.
    const k = 190 / s.w;
    const strokes = s.strokes.map((st) => ({ ...st, size: st.size * k, pts: st.pts.map((v, i) => (i % 3 === 2 ? v : v * k)) }));
    dispatchEvent(new CustomEvent('ink-insert', { detail: { pageId, strokes, w: s.w * k, h: s.h * k } }));
    onDone();
  };
  if (draw) return <div className="opts"><p className="set-hint">Disegna la tua firma: la salvo e poi la metti con un tocco, anche sui PDF. La ritrovi in Impostazioni → Penna e scrittura.</p><SignaturePad onDone={() => setDraw(false)} /></div>;
  return (
    <div className="opts">
      {sig && <div className="sig-saved"><SignaturePreview sig={sig} height={70} /></div>}
      <button className="btn primary" onClick={place}>Metti la firma sulla pagina</button>
      <button className="text-btn" onClick={() => setDraw(true)}>Ridisegna la firma</button>
      <p className="set-hint">Compare al centro dello schermo, già selezionata: trascinala dove serve e ridimensionala.</p>
    </div>
  );
}
