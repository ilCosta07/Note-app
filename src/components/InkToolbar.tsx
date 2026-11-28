import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Hand, PenLine as PenLineIcon, ZoomIn, Timer as TimerIcon, LayoutGrid, ArrowDown, ArrowUp, BookOpen, ClipboardPaste, ImagePlus, Maximize2, Ruler, Image as ImageIcon, MoreHorizontal, SlidersHorizontal, ChevronDown, ChevronUp, Copy, Eye, EyeOff, GripVertical, Grid3x3, Layers, Lock, Minimize2, Minus, PanelLeft, Plus, Redo2, RotateCw, Trash2, Undo2, X } from 'lucide-react';
import { uid } from '../db';
import { useCurrentPage } from './PageNav';
import type { InkBlock } from '../db';
import { getZoomPrefs, setZoomPrefs, useZoomPrefs } from '../zoom';
import {
  addTool, PRESSURE_KINDS, currentCase, currentTool, fmtMm, fmtPx, fmtSize, KINDS, onSPen, PALETTE, rememberColor, removeTool, selectTool,
  setTools, SPEN_ACTIONS, updateCase, updateTool, useTools, type Kind, type PenCase, type PenTool,
} from '../ink';
import { paperLabel, type PageFormat, type PaperSpec } from '../paper';
import { KindIcon } from './icons';
import { getRuler, setRuler, useRuler } from '../ruler';
import { getMag, setMag, useMag } from '../magnifier';
import { STICKERS } from '../stickers';
import { STICKY_COLORS } from './Items';
import { clipboard } from './Selection';
import { isVideo, linkClipboard, normalizeUrl, setLinkClipboard } from '../links';
import { Globe, Link2 } from 'lucide-react';
/** The note a handwriting block belongs to (read from the editor on screen). */
const noteIdOf = (blockId: string) => document.querySelector(`.ink-pages[data-block="${blockId}"]`)?.closest('[data-note]')?.getAttribute('data-note') ?? '';
import ColorWheel from './ColorWheel';
import { tiltSupported } from '../ink';
import { SheetEditor } from './PaperEditor';
import { ask, choose, confirmAsk, notify } from '../dialogs';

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


type Sheet = 'none' | 'tool' | 'case' | 'paper' | 'zoom' | 'layers' | 'more' | 'customize' | 'extend' | 'insert';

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
    let asked = false;
    try { asked = !!localStorage.getItem('fingerChosen') || !!localStorage.getItem('tutorialRunning'); } catch { /* ignore */ }
    if (asked) return;
    const t = setTimeout(async () => {
      const i = await choose('Come scrivi su questo dispositivo?', [
        { label: 'Con la penna', hint: 'Il dito scorre e ingrandisce la pagina, il palmo non lascia segni' },
        { label: 'Con il dito', hint: 'Il dito scrive; per scorrere usa due dita' },
      ]);
      if (i === null) return;
      setTools({ fingerDraws: i === 1 });
      try { localStorage.setItem('fingerChosen', '1'); } catch { /* ignore */ }
      void notify('Puoi cambiarlo quando vuoi dal primo pulsante del portapenne (penna o mano).');
    }, 600);
    return () => clearTimeout(t);
  }, []);
  const [open, setOpen] = useState<Sheet>('none');
  const toggle = (p: Sheet) => setOpen(open === p ? 'none' : p);
  const [hidden, setHidden] = useState(loadBar);
  const [bar, setBar] = useState<string[]>(loadBarItems);
  const rulerOn = useRuler().on;
  const magOn = useMag().on;
  const [pos, setPos] = useState<BarPos>(() => { try { return (localStorage.getItem('toolbarPos') as BarPos) || 'top'; } catch { return 'top'; } });
  const savePos = (p: BarPos) => { setPos(p); try { localStorage.setItem('toolbarPos', p); } catch { /* ignore */ } };
  // Gestures and other screens can show / hide the bar.
  useEffect(() => {
    const t = () => setHidden((h) => { const n = !h; try { localStorage.setItem('toolbarHidden', n ? '1' : '0'); } catch { /* ignore */ } return n; });
    addEventListener('toolbar-toggle', t);
    return () => removeEventListener('toolbar-toggle', t);
  }, []);
  const saveBar = (b: string[]) => { setBar(b); try { localStorage.setItem('toolbarItems', JSON.stringify(b)); } catch { /* ignore */ } };
  // Everything the bar can show. What is not on the bar is in "Altro" (more).
  const items: BarItem[] = [
    { id: 'undo', label: 'Annulla', icon: <Undo2 size={19} />, run: onUndo, disabled: !canUndo, show: true },
    { id: 'redo', label: 'Ripeti', icon: <Redo2 size={19} />, run: onRedo, disabled: !canRedo, show: true },
    { id: 'zoom', label: 'Zoom', icon: <>{getZoomPrefs().locked && <Lock size={11} />}{Math.round(zoom * 100)}%</>, run: () => toggle('zoom'), on: open === 'zoom', show: true },
    { id: 'layers', label: 'Livelli', icon: <Layers size={19} />, run: () => toggle('layers'), on: open === 'layers', show: !!sheet },
    { id: 'pages', label: 'Pagine (barra laterale)', icon: <PanelLeft size={19} />, run: onSidebar, on: sidebar, show: !!sheet && sheet.format !== 'infinite' },
    { id: 'grid', label: 'Tutte le pagine (griglia)', icon: <LayoutGrid size={19} />, run: () => dispatchEvent(new Event('page-grid')), show: !!sheet && sheet.format !== 'infinite' },
    { id: 'paper', label: 'Pagina e foglio', icon: <Grid3x3 size={19} />, run: () => toggle('paper'), on: open === 'paper', show: !!sheet },
    { id: 'insert', label: 'Inserisci', icon: <ImagePlus size={19} />, run: () => toggle('insert'), on: open === 'insert', show: !!sheet },
    { id: 'ruler', label: 'Righello', icon: <Ruler size={19} />, run: () => setRuler({ on: !getRuler().on }), on: rulerOn, show: !!sheet },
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
      <PenCaseFloat pc={pc} tool={tool} openTool={() => toggle('tool')} openCase={() => toggle('case')} />

      {open !== 'none' && (
        <div className="sheet-backdrop" onPointerDown={() => setOpen('none')}>
          <div className="sheet" onPointerDown={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="panel-head">
              <b>{open === 'insert' ? 'Inserisci' : open === 'extend' ? 'Allarga la pagina' : open === 'tool' ? kindLabel(tool.kind) : open === 'case' ? 'Portapenne' : open === 'zoom' ? 'Zoom' : open === 'layers' ? 'Livelli' : open === 'more' ? 'Altro' : open === 'customize' ? 'Barra strumenti' : 'Pagina e foglio'}</b>
              <button className="icon small" onClick={() => setOpen('none')} aria-label="Chiudi"><X size={18} /></button>
            </div>
            {open === 'tool' && <ToolEditor key={tool.id} tool={tool} canDelete={pc.tools.length > 1} />}
            {open === 'case' && <CaseEditor pc={pc} />}
            {open === 'paper' && sheet && <SheetEditor paper={sheet.paper} format={sheet.format} landscape={!!sheet.landscape} custom={sheet.custom} onChange={onSheet} />}
            {open === 'layers' && sheet && <LayersPanel block={sheet} onChange={onBlock} />}
            {open === 'zoom' && <ZoomPanel zoom={zoom} onZoom={onZoom} />}
            {open === 'extend' && sheet && <ExtendPanel block={sheet} onChange={onBlock} />}
            {open === 'insert' && sheet && <InsertPanel block={sheet} onDone={() => setOpen('none')} />}
            {open === 'more' && (
              <div className="more-list">
                {items.filter((it) => it.show && !bar.includes(it.id)).map((it) => (
                  <button key={it.id} className="more-item" disabled={it.disabled} onClick={() => { setOpen('none'); it.run(); }}><span className="more-ic">{it.icon}</span>{it.label}</button>
                ))}
                <button className="more-item" onClick={() => setOpen('customize')}><span className="more-ic"><SlidersHorizontal size={19} /></span>Personalizza la barra…</button>
              </div>
            )}
            {open === 'customize' && <>
              <p className="panel-label">Posizione della barra</p>
              <div className="seg full">
                {(['top', 'bottom', 'left', 'right'] as BarPos[]).map((p) => (
                  <button key={p} className={pos === p ? 'on' : ''} onClick={() => savePos(p)}>{{ top: 'Sopra', bottom: 'Sotto', left: 'Sinistra', right: 'Destra' }[p]}</button>
                ))}
              </div>
              <CustomizeBar items={items} bar={bar} onChange={saveBar} />
            </>}
          </div>
        </div>
      )}
    </>
  );
}

const kindLabel = (k: Kind) => KINDS.find((x) => x.id === k)!.label;

type BarPos = 'top' | 'bottom' | 'left' | 'right';
export interface BarItem { id: string; label: string; icon: React.ReactNode; run: () => void; on?: boolean; disabled?: boolean; show?: boolean }
const DEFAULT_BAR = ['undo', 'redo', 'zoom', 'layers', 'pages', 'paper'];
// Which tools the bar shows is chosen per device (phone, tablet and PC are used differently).
function loadBarItems(): string[] {
  try { const b = JSON.parse(localStorage.getItem('toolbarItems') || 'null'); if (Array.isArray(b)) return b; } catch { /* ignore */ }
  return DEFAULT_BAR;
}

function CustomizeBar({ items, bar, onChange }: { items: BarItem[]; bar: string[]; onChange: (b: string[]) => void }) {
  const all = [...items].sort((x, y) => (bar.includes(x.id) ? bar.indexOf(x.id) : 99) - (bar.includes(y.id) ? bar.indexOf(y.id) : 99));
  const move = (id: string, d: number) => { const i = bar.indexOf(id), j = i + d; if (i < 0 || j < 0 || j >= bar.length) return; const b = [...bar]; [b[i], b[j]] = [b[j], b[i]]; onChange(b); };
  return (
    <>
      <p className="muted small">Scegli cosa mostrare nella barra su questo dispositivo. Il resto rimane nel menu “Altro” (⋯).</p>
      <div className="more-list">
        {all.map((it) => (
          <div key={it.id} className="cust-row">
            <span className="more-ic">{it.id === 'zoom' ? <ZoomIn size={19} /> : it.icon}</span>
            <span className="cust-label">{it.label}</span>
            {bar.includes(it.id) && <>
              <button className="icon small" onClick={() => move(it.id, -1)} aria-label="Sposta prima"><ArrowUp size={15} /></button>
              <button className="icon small" onClick={() => move(it.id, 1)} aria-label="Sposta dopo"><ArrowDown size={15} /></button>
            </>}
            <input type="checkbox" className="switch" checked={bar.includes(it.id)} aria-label={`Mostra ${it.label}`}
              onChange={(e) => onChange(e.target.checked ? [...bar, it.id] : bar.filter((x) => x !== it.id))} />
          </div>
        ))}
      </div>
      <button className="text-btn" onClick={() => onChange(DEFAULT_BAR)}>Ripristina predefinita</button>
    </>
  );
}

/** The floating pen case: drag it by its handle, turn it vertical, or shrink it to one round button. */
function PenCaseFloat({ pc, tool, openTool, openCase }: { pc: PenCase; tool: PenTool; openTool: () => void; openCase: () => void }) {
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
        {!['eraser', 'lasso', 'laser'].includes(tool.kind) && <span className="dot-color" style={{ background: tool.color === 'ink' ? 'var(--text)' : tool.color }} />}
      </div>
    );
  }
  return (
    <div ref={box} className={fl.vertical ? 'pencase vertical' : 'pencase'} style={{ left: fl.x, top: fl.y }} onPointerDown={(e) => e.stopPropagation()}>
      <span className="grip" onPointerDown={down} onPointerMove={move} onPointerUp={up(false)} onPointerCancel={up(false)} title="Trascina"><GripVertical size={16} /></span>
      <FingerToggle />
      <button className="pc-name" onClick={openCase} title="Portapenne">{pc.name.slice(0, 1).toUpperCase()}</button>
      {pc.tools.map((t) => <ToolButton key={t.id} t={t} on={t.id === tool.id} onClick={() => tap(t)} />)}
      <button className="pen-btn add" onClick={() => { addTool(); openTool(); }} title="Aggiungi" aria-label="Aggiungi strumento"><Plus size={18} /></button>
      <button className="pen-btn small" onClick={() => save({ ...fl, collapsed: true })} title="Riduci" aria-label="Riduci portapenne"><Minimize2 size={15} /></button>
    </div>
  );
}

/** Always in view: does the finger write, or scroll the page? */
function FingerToggle() {
  const st = useTools();
  const [tip, setTip] = useState('');
  useEffect(() => { if (!tip) return; const t = setTimeout(() => setTip(''), 1800); return () => clearTimeout(t); }, [tip]);
  const on = st.fingerDraws;
  return (
    <span className="finger-wrap">
      <button className={on ? 'pen-btn finger on' : 'pen-btn finger'} aria-pressed={on} aria-label={on ? 'Il dito scrive: tocca per scorrere col dito' : 'Il dito scorre: tocca per scrivere col dito'}
        title={on ? 'Il dito scrive' : 'Il dito scorre la pagina'}
        onClick={() => { setTools({ fingerDraws: !on }); try { localStorage.setItem('fingerChosen', '1'); } catch { /* ignore */ } setTip(!on ? 'Ora scrivi anche col dito' : 'Ora il dito scorre la pagina; scrivi con la penna'); }}>
        {on ? <Hand size={19} /> : <PenLineIcon size={19} />}
      </button>
      {tip && <span className="finger-tip">{tip}</span>}
    </span>
  );
}

function ToolButton({ t, on, onClick }: { t: PenTool; on: boolean; onClick: () => void }) {
  const color = t.color === 'ink' ? 'var(--text)' : t.color;
  return (
    <button className={on ? 'pen-btn on' : 'pen-btn'} onClick={onClick} title={`${kindLabel(t.kind)} ${fmtSize(t)}${on ? ' — tocca di nuovo per le opzioni' : ''}`} aria-label={kindLabel(t.kind)}>
      <KindIcon kind={t.kind} size={19} />
      {!['eraser', 'lasso', 'laser'].includes(t.kind) && <span className="dot-color" style={{ background: color }} />}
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

/** Minimal options for one tool: type, colour, size, pressure. More colours on demand. */
function ToolEditor({ tool, canDelete }: { tool: PenTool; canDelete: boolean }) {
  const st = useTools();
  const [more, setMore] = useState(false);
  const [hex, setHex] = useState(tool.color === 'ink' ? '' : tool.color);
  const set = (p: Partial<PenTool>) => updateTool({ ...tool, ...p });
  const pickColor = (c: string) => { set({ color: c }); if (c !== 'ink') { rememberColor(c); setHex(c); } };
  const isEraser = tool.kind === 'eraser';
  const hasPressure = PRESSURE_KINDS.has(tool.kind);
  const screen = tool.sizeMode === 'screen';
  const max = isEraser ? 50 : 20;
  const swatch = (c: string) => (
    <button key={c} className={tool.color === c ? 'sw on' : 'sw'} style={{ background: c === 'ink' ? 'var(--text)' : c }} aria-label={c === 'ink' ? 'Automatico' : c} title={c === 'ink' ? 'Automatico (nero / bianco)' : c} onClick={() => pickColor(c)} />
  );

  return (
    <div className="opts">
      <div className="kind-row">
        {KINDS.map((k) => (
          <button key={k.id} className={tool.kind === k.id ? 'kind on' : 'kind'} title={k.label} aria-label={k.label}
            onClick={() => set({ kind: k.id as Kind, pressure: PRESSURE_KINDS.has(k.id) ? (tool.pressure || k.id === 'brush' || k.id === 'calligraphy') : false, eraseMode: tool.eraseMode ?? 'area' })}>
            <KindIcon kind={k.id} size={20} />
          </button>
        ))}
      </div>

      {isEraser ? (
        <div className="seg full">
          <button className={(tool.eraseMode ?? 'area') === 'area' ? 'on' : ''} onClick={() => set({ eraseMode: 'area' })}>Dove passo</button>
          <button className={tool.eraseMode === 'stroke' ? 'on' : ''} onClick={() => set({ eraseMode: 'stroke' })}>Tratto intero</button>
        </div>
      ) : (
        <>
          <div className="sw-row">
            {QUICK.map(swatch)}
            <button className={more ? 'sw more on' : 'sw more'} onClick={() => setMore(!more)} aria-label="Altri colori" title="Altri colori"><Plus size={14} /></button>
          </div>
          {more && (
            <>
              <ColorWheel value={/^#[0-9a-f]{6}$/i.test(hex) ? hex : '#1e88e5'} onChange={(c) => { set({ color: c }); setHex(c); }} />
              <div className="palette">{PALETTE.flat().map(swatch)}</div>
              {st.recentColors.length > 0 && <div className="sw-row">{st.recentColors.map(swatch)}</div>}
              <div className="sw-row">
                <input className="hex" value={hex} placeholder="#RRGGBB" maxLength={7}
                  onChange={(e) => { const v = e.target.value.startsWith('#') ? e.target.value : '#' + e.target.value; setHex(v); if (/^#[0-9a-f]{6}$/i.test(v)) set({ color: v.toLowerCase() }); }}
                  onBlur={() => /^#[0-9a-f]{6}$/i.test(hex) && rememberColor(hex.toLowerCase())} />
              </div>
            </>
          )}
        </>
      )}

      <div className="size-row">
        <input className="slider" type="range" min={0} max={1000}
          value={screen ? pxToSlider(tool.px ?? 3, isEraser) : toSlider(tool.mm, max)}
          onChange={(e) => (screen ? set({ px: pxFromSlider(+e.target.value, isEraser) }) : set({ mm: fromSlider(+e.target.value, max) }))} aria-label="Dimensione" />
        <span className="size-val">{screen ? fmtPx(tool.px ?? 3) : fmtMm(tool.mm)}</span>
        <div className="seg mini">
          <button className={!screen ? 'on' : ''} onClick={() => set({ sizeMode: 'paper' })} title="Dimensione sul foglio: cresce con lo zoom">mm</button>
          <button className={screen ? 'on' : ''} onClick={() => set({ sizeMode: 'screen', px: tool.px ?? (isEraser ? 30 : 3) })} title="Dimensione sullo schermo: uguale a ogni zoom">px</button>
        </div>
      </div>

      {hasPressure && (
        <label className="switch-row">
          <span>Pressione della penna</span>
          <input type="checkbox" className="switch" checked={tool.pressure} onChange={(e) => set({ pressure: e.target.checked })} />
        </label>
      )}
      {hasPressure && (
        <label className="switch-row">
          <span>Inclinazione della penna <small className="muted">{tiltSupported() ? '(rilevata su questo dispositivo)' : '(non ancora rilevata: prova a scrivere inclinando la penna)'}</small></span>
          <input type="checkbox" className="switch" checked={!!tool.tilt} onChange={(e) => set({ tilt: e.target.checked })} />
        </label>
      )}

      <div className="opts-foot">
        <button className="text-btn" onClick={() => { const c = currentCase(); const copy = { ...tool, id: Math.random().toString(36).slice(2, 10) }; updateCase({ ...c, tools: [...c.tools, copy] }); selectTool(copy.id); }}><Copy size={15} /> Duplica</button>
        {canDelete && <button className="text-btn danger" onClick={() => removeTool(tool.id)}><Trash2 size={15} /> Rimuovi</button>}
      </div>
    </div>
  );
}

function CaseEditor({ pc }: { pc: PenCase }) {
  const rotate = () => dispatchEvent(new Event('pencase-rotate'));
  const st = useTools();
  const [spenSeen, setSpenSeen] = useState<boolean | null>(null);
  useEffect(() => onSPen((down) => setSpenSeen(down)), []);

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

  return (
    <>
      <div className="ink-row wrap">
        {st.cases.map((c) => <button key={c.id} className={c.id === pc.id ? 'chip on' : 'chip'} onClick={() => choose(c)}>{c.name}</button>)}
        <button className="chip" onClick={create}><Plus size={14} /> Nuovo</button>
      </div>
      <div className="row">
        <button className="btn" onClick={rotate}><RotateCw size={14} /> Verticale / orizzontale</button>
        <button className="btn" onClick={rename}>Rinomina</button>
        {st.cases.length > 1 && <button className="btn danger" onClick={remove}>Elimina</button>}
      </div>

      <p className="panel-label">Tasto della S Pen in “{pc.name}”</p>
      <select className="select" value={pc.spen} onChange={(e) => updateCase({ ...pc, spen: e.target.value as PenCase['spen'] })}>
        {SPEN_ACTIONS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
      </select>
      <p className={spenSeen ? 'spen-test ok' : 'spen-test'}>
        {spenSeen === null ? 'Prova: avvicina la S Pen allo schermo e premi il tasto.' : spenSeen ? 'Tasto premuto: rilevato ✓' : 'Tasto rilasciato: funziona ✓'}
      </p>

      <p className="panel-label">Stabilizzazione del tratto: <b>{(st.stabilize ?? 0) === 0 ? 'spenta' : st.stabilize}</b></p>
      <input className="slider" type="range" min={0} max={10} value={st.stabilize ?? 0} onChange={(e) => setTools({ stabilize: +e.target.value })} aria-label="Stabilizzazione" />
      <p className="muted small">Rende il tratto più morbido e regolare; più è alta, più la linea “segue” la penna con calma.</p>
      <label className="check-opt">
        <input type="checkbox" checked={st.fingerDraws} onChange={(e) => setTools({ fingerDraws: e.target.checked })} />
        Disegna anche col dito (se disattivo, il dito scorre la pagina e scopre il nastro)
      </label>
    </>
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
