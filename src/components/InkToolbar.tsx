import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, Eye, EyeOff, GripVertical, Grid3x3, Layers, Lock, Minimize2, Minus, PanelLeft, Plus, Redo2, RotateCw, Trash2, Undo2, X } from 'lucide-react';
import { uid } from '../db';
import { useCurrentPage } from './PageNav';
import type { InkBlock } from '../db';
import { getZoomPrefs, setZoomPrefs, useZoomPrefs } from '../zoom';
import {
  addTool, currentCase, currentTool, fmtMm, fmtPx, fmtSize, KINDS, onSPen, PALETTE, rememberColor, removeTool, selectTool,
  setTools, SPEN_ACTIONS, updateCase, updateTool, useTools, type Kind, type PenCase, type PenTool,
} from '../ink';
import { paperLabel, type PageFormat, type PaperSpec } from '../paper';
import { KindIcon } from './icons';
import { SheetEditor } from './PaperEditor';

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
}

type Panel = 'none' | 'tool' | 'case' | 'paper' | 'zoom' | 'layers';

// Position / shape of the floating toolbar: remembered on this device.
interface Float { x: number; y: number; vertical: boolean; collapsed: boolean }
const loadFloat = (): Float => {
  try { const f = JSON.parse(localStorage.getItem('toolbarFloat') || 'null'); if (f) return f; } catch { /* ignore */ }
  return { x: -1, y: -1, vertical: false, collapsed: false };
};
const saveFloat = (f: Float) => { try { localStorage.setItem('toolbarFloat', JSON.stringify(f)); } catch { /* ignore */ } };

export default function InkToolbar({ sheet, onSheet, onBlock, sidebar, onSidebar, zoom, onZoom, canUndo, canRedo, onUndo, onRedo }: Props) {
  const st = useTools();
  const pc = currentCase(st);
  const tool = currentTool(st);
  const [panel, setPanel] = useState<Panel>('none');
  const toggle = (p: Panel) => setPanel(panel === p ? 'none' : p);
  const [fl, setFl] = useState<Float>(loadFloat);
  const box = useRef<HTMLDivElement>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);

  // Keep the toolbar on screen (also after rotating the tablet).
  const place = (f: Float) => {
    const el = box.current;
    const w = el?.offsetWidth ?? 300, h = el?.offsetHeight ?? 60;
    const x = f.x < 0 ? (innerWidth - w) / 2 : Math.min(Math.max(4, f.x), innerWidth - w - 4);
    const y = f.y < 0 ? innerHeight - h - 16 : Math.min(Math.max(4, f.y), innerHeight - h - 4);
    return { ...f, x, y };
  };
  useLayoutEffect(() => {
    const p = place(fl);
    if (p.x !== fl.x || p.y !== fl.y) setFl(p);
    setRect(box.current?.getBoundingClientRect() ?? null);
  }, [fl, st, panel]);
  useEffect(() => {
    const onResize = () => setFl((f) => place(f));
    addEventListener('resize', onResize);
    return () => removeEventListener('resize', onResize);
  }, []);
  const update = (f: Float) => { setFl(f); saveFloat(f); };

  // Drag by the handle (or the collapsed button). A short tap on the collapsed button opens it.
  const drag = useRef<{ dx: number; dy: number; sx: number; sy: number; moved: boolean } | null>(null);
  const onGripDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { dx: e.clientX - fl.x, dy: e.clientY - fl.y, sx: e.clientX, sy: e.clientY, moved: false };
  };
  const onGripMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 6) d.moved = true;
    if (d.moved) setFl((f) => place({ ...f, x: e.clientX - d.dx, y: e.clientY - d.dy }));
  };
  const onGripUp = (expandOnTap: boolean) => () => {
    const d = drag.current;
    drag.current = null;
    if (d && !d.moved && expandOnTap) update({ ...fl, collapsed: false });
    else saveFloat(fl);
  };

  const tap = (t: PenTool) => {
    // Tapping the tool that is already selected opens its settings.
    if (t.id === tool.id) toggle('tool');
    else selectTool(t.id);
  };

  // Panels open above the toolbar when it is in the lower half of the screen, below otherwise.
  const popStyle: React.CSSProperties = rect
    ? {
        left: Math.max(8, Math.min(rect.left, innerWidth - Math.min(560, innerWidth - 16) - 8)),
        ...(rect.top > innerHeight / 2 ? { bottom: innerHeight - rect.top + 8, maxHeight: rect.top - 16 } : { top: rect.bottom + 8, maxHeight: innerHeight - rect.bottom - 16 }),
      }
    : {};

  if (fl.collapsed) {
    return (
      <div ref={box} className="ink-float collapsed" style={{ left: fl.x, top: fl.y }}
        onPointerDown={onGripDown} onPointerMove={onGripMove} onPointerUp={onGripUp(true)}>
        <KindIcon kind={tool.kind} size={22} />
        {tool.kind !== 'eraser' && <span className="pen-swatch" style={{ background: tool.color === 'ink' ? 'var(--text)' : tool.color }} />}
      </div>
    );
  }

  return (
    <>
      {panel !== 'none' && (
        <div className="ink-popover" style={popStyle} onPointerDown={(e) => e.stopPropagation()}>
          <div className="panel-head">
            <b>{panel === 'tool' ? 'Strumento' : panel === 'case' ? 'Portapenne' : panel === 'zoom' ? 'Zoom' : panel === 'layers' ? 'Livelli' : 'Pagina e foglio'}</b>
            <button className="icon small" onClick={() => setPanel('none')} aria-label="Chiudi"><X size={18} /></button>
          </div>
          {panel === 'tool' && <ToolEditor key={tool.id} tool={tool} canDelete={pc.tools.length > 1} />}
          {panel === 'case' && <CaseEditor pc={pc} />}
          {panel === 'paper' && sheet && <SheetEditor paper={sheet.paper} format={sheet.format} landscape={!!sheet.landscape} custom={sheet.custom} onChange={onSheet} />}
          {panel === 'layers' && sheet && <LayersPanel block={sheet} onChange={onBlock} />}
          {panel === 'zoom' && <ZoomPanel zoom={zoom} onZoom={onZoom} />}
        </div>
      )}
      <div ref={box} className={fl.vertical ? 'ink-float vertical' : 'ink-float'} style={{ left: fl.x, top: fl.y }} onPointerDown={(e) => e.stopPropagation()}>
        <span className="grip" onPointerDown={onGripDown} onPointerMove={onGripMove} onPointerUp={onGripUp(false)} title="Trascina per spostare"><GripVertical size={18} /></span>
        <button className={panel === 'case' ? 'case-btn on' : 'case-btn'} onClick={() => toggle('case')} title="Portapenne">
          {pc.name} <ChevronDown size={16} />
        </button>
        <span className="sep" />
        {pc.tools.map((t) => <ToolButton key={t.id} t={t} on={t.id === tool.id} onClick={() => tap(t)} />)}
        <button className="tool" onClick={() => { addTool(); setPanel('tool'); }} title="Aggiungi strumento" aria-label="Aggiungi strumento"><Plus size={20} /></button>
        <span className="sep" />
        <button className="tool" disabled={!canUndo} onClick={onUndo} title="Annulla" aria-label="Annulla"><Undo2 size={20} /></button>
        <button className="tool" disabled={!canRedo} onClick={onRedo} title="Ripeti" aria-label="Ripeti"><Redo2 size={20} /></button>
        <button className={panel === 'zoom' ? 'tool zoom on' : 'tool zoom'} onClick={() => toggle('zoom')} title="Zoom" aria-label="Zoom">
          {getZoomPrefs().locked && <Lock size={11} />}{Math.round(zoom * 100)}%
        </button>
        {sheet && (
          <button className={panel === 'layers' ? 'tool on' : 'tool'} onClick={() => toggle('layers')} title="Livelli" aria-label="Livelli"><Layers size={20} /></button>
        )}
        {sheet && sheet.format !== 'infinite' && (
          <button className={sidebar ? 'tool on' : 'tool'} onClick={onSidebar} title="Pagine" aria-label="Pagine"><PanelLeft size={20} /></button>
        )}
        {sheet && (
          <button className={panel === 'paper' ? 'tool on' : 'tool'} onClick={() => toggle('paper')} title={`Foglio: ${paperLabel(sheet.paper)}`} aria-label="Foglio"><Grid3x3 size={20} /></button>
        )}
        <span className="sep" />
        <button className="tool" onClick={() => update({ ...fl, vertical: !fl.vertical })} title={fl.vertical ? 'Barra orizzontale' : 'Barra verticale'} aria-label="Ruota barra"><RotateCw size={18} /></button>
        <button className="tool" onClick={() => { setPanel('none'); update({ ...fl, collapsed: true }); }} title="Riduci a icona" aria-label="Riduci a icona"><Minimize2 size={18} /></button>
      </div>
    </>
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
  const remove = (id: string) => {
    if (layers.length === 1) return;
    const n = counts.get(id) ?? 0;
    if (n && !confirm(`Eliminare il livello e i suoi ${n} tratti?`)) return;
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
            <button className="layer-name" onClick={() => set(layers, l.id)} onDoubleClick={() => { const n = prompt('Nome del livello', l.name); if (n) upd(l.id, { name: n }); }}>
              {l.name} <small className="muted">{l.pageId ? `solo pagina ${pageNo(l.pageId)}` : 'tutta la nota'} · {counts.get(l.id) ?? 0} tratti</small>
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
        <button className="btn" onClick={() => { const l = layers.find((x) => x.id === block.activeLayer); const n = l && prompt('Nome del livello', l.name); if (l && n) upd(l.id, { name: n }); }}>Rinomina</button>
      </div>
    </>
  );
}

const MIN_PCT = 10, MAX_PCT = 1600;

function ToolButton({ t, on, onClick }: { t: PenTool; on: boolean; onClick: () => void }) {
  const label = KINDS.find((k) => k.id === t.kind)!.label;
  const color = t.color === 'ink' ? 'var(--text)' : t.color;
  return (
    <button className={on ? 'tool pen on' : 'tool pen'} onClick={onClick} title={`${label} ${fmtSize(t)}`} aria-label={label}>
      <KindIcon kind={t.kind} size={20} />
      {t.kind !== 'eraser' ? <span className="pen-swatch" style={{ background: color, height: Math.min(7, 2 + (t.sizeMode === 'screen' ? (t.px ?? 3) / 4 : t.mm * 1.5)) }} /> : <span className="pen-swatch none" />}
      <span className="pen-size">{fmtSize(t).replace(' mm', '')}</span>
    </button>
  );
}

// Slider positions map to millimetres on a log scale (fine steps for thin pens).
const MIN_MM = 0.1;
const toSlider = (mm: number, max: number) => Math.round((Math.log(mm / MIN_MM) / Math.log(max / MIN_MM)) * 1000);
const fromSlider = (v: number, max: number) => { const mm = MIN_MM * Math.pow(max / MIN_MM, v / 1000); return mm < 1 ? Math.round(mm * 100) / 100 : Math.round(mm * 10) / 10; };
const PEN_PRESETS = [0.1, 0.25, 0.4, 0.5, 0.7, 1, 2, 5, 10];
const ERASER_PRESETS = [1, 2, 5, 10, 20, 40];
const PEN_PX = [0.5, 1, 2, 3, 5, 8, 12, 20];
const ERASER_PX = [5, 10, 20, 40, 80, 150];
const pxRange = (eraser: boolean) => (eraser ? [2, 300] : [0.3, 60]);
const pxToSlider = (px: number, eraser: boolean) => { const [a, b] = pxRange(eraser); return Math.round((Math.log(px / a) / Math.log(b / a)) * 1000); };
const pxFromSlider = (v: number, eraser: boolean) => { const [a, b] = pxRange(eraser); const px = a * Math.pow(b / a, v / 1000); return px < 10 ? Math.round(px * 10) / 10 : Math.round(px); };

function ToolEditor({ tool, canDelete }: { tool: PenTool; canDelete: boolean }) {
  const st = useTools();
  const [hex, setHex] = useState(tool.color === 'ink' ? '' : tool.color);
  const set = (p: Partial<PenTool>) => updateTool({ ...tool, ...p });
  const pickColor = (c: string) => { set({ color: c }); if (c !== 'ink') { rememberColor(c); setHex(c); } };
  const isEraser = tool.kind === 'eraser';
  const hasPressure = tool.kind === 'pen' || tool.kind === 'fountain' || tool.kind === 'pencil';
  const max = isEraser ? 50 : 20;

  return (
    <>
      <div className="ink-row wrap">
        {KINDS.map((k) => (
          <button key={k.id} className={tool.kind === k.id ? 'chip on' : 'chip'}
            onClick={() => set({ kind: k.id as Kind, pressure: k.id === 'pen' || k.id === 'fountain' || k.id === 'pencil' ? tool.pressure : false, eraseMode: tool.eraseMode ?? 'area' })}>
            <KindIcon kind={k.id} size={16} /> {k.label}
          </button>
        ))}
      </div>

      {isEraser && (
        <>
          <p className="panel-label">Cosa cancella</p>
          <div className="seg">
            <button className={(tool.eraseMode ?? 'area') === 'area' ? 'on' : ''} onClick={() => set({ eraseMode: 'area' })}>Solo dove passo</button>
            <button className={tool.eraseMode === 'stroke' ? 'on' : ''} onClick={() => set({ eraseMode: 'stroke' })}>Tratto intero</button>
          </div>
        </>
      )}

      {!isEraser && (
        <>
          <p className="panel-label">Colore</p>
          <div className="ink-row">
            <button className={tool.color === 'ink' ? 'cell on' : 'cell'} style={{ background: 'var(--text)' }} onClick={() => pickColor('ink')} aria-label="Automatico" />
            <span className="muted small">Automatico: nero sui fogli chiari, bianco sui fogli scuri</span>
          </div>
          <div className="palette">
            {PALETTE.flat().map((c) => (
              <button key={c} className={tool.color === c ? 'cell on' : 'cell'} style={{ background: c }} aria-label={c} onClick={() => pickColor(c)} />
            ))}
          </div>
          {st.recentColors.length > 0 && (
            <div className="ink-row">
              <span className="muted small">Recenti</span>
              {st.recentColors.map((c) => <button key={c} className={tool.color === c ? 'cell on' : 'cell'} style={{ background: c }} aria-label={c} onClick={() => pickColor(c)} />)}
            </div>
          )}
          <div className="ink-row">
            <input type="color" value={/^#[0-9a-f]{6}$/i.test(hex) ? hex : '#000000'} onChange={(e) => pickColor(e.target.value)} aria-label="Scegli colore" />
            <input className="hex" value={hex} placeholder="#RRGGBB" maxLength={7}
              onChange={(e) => { const v = e.target.value.startsWith('#') ? e.target.value : '#' + e.target.value; setHex(v); if (/^#[0-9a-f]{6}$/i.test(v)) set({ color: v.toLowerCase() }); }}
              onBlur={() => /^#[0-9a-f]{6}$/i.test(hex) && rememberColor(hex.toLowerCase())} />
          </div>
        </>
      )}

      <p className="panel-label">{isEraser ? 'Dimensione' : 'Spessore'}</p>
      <div className="seg">
        <button className={tool.sizeMode !== 'screen' ? 'on' : ''} onClick={() => set({ sizeMode: 'paper' })}>Sul foglio (mm)</button>
        <button className={tool.sizeMode === 'screen' ? 'on' : ''} onClick={() => set({ sizeMode: 'screen', px: tool.px ?? (isEraser ? 30 : 3) })}>Sullo schermo (px)</button>
      </div>
      <p className="muted small">{tool.sizeMode === 'screen'
        ? 'Il tratto ha sempre questa dimensione sullo schermo, a qualsiasi zoom: zoomando tanto puoi fare dettagli finissimi.'
        : 'Il tratto ha questa dimensione sul foglio: zoomando si vede più grande, come su carta.'}</p>
      {tool.sizeMode === 'screen' ? (
        <>
          <p className="panel-label"><b>{fmtPx(tool.px ?? 3)}</b></p>
          <input className="slider" type="range" min={0} max={1000} value={pxToSlider(tool.px ?? 3, isEraser)} onChange={(e) => set({ px: pxFromSlider(+e.target.value, isEraser) })} />
          <div className="ink-row wrap">
            {(isEraser ? ERASER_PX : PEN_PX).map((px) => <button key={px} className={tool.px === px ? 'chip on' : 'chip'} onClick={() => set({ px })}>{fmtPx(px)}</button>)}
          </div>
        </>
      ) : (
        <>
          <p className="panel-label"><b>{fmtMm(tool.mm)}</b></p>
          <input className="slider" type="range" min={0} max={1000} value={toSlider(tool.mm, max)} onChange={(e) => set({ mm: fromSlider(+e.target.value, max) })} />
          <div className="ink-row wrap">
            {(isEraser ? ERASER_PRESETS : PEN_PRESETS).map((mm) => <button key={mm} className={tool.mm === mm ? 'chip on' : 'chip'} onClick={() => set({ mm })}>{fmtMm(mm)}</button>)}
          </div>
        </>
      )}

      {hasPressure && (
        <label className="check-opt">
          <input type="checkbox" checked={tool.pressure} onChange={(e) => set({ pressure: e.target.checked })} />
          La pressione della penna cambia lo spessore
        </label>
      )}

      <div className="row">
        <button className="btn" onClick={() => { const c = currentCase(); const copy = { ...tool, id: Math.random().toString(36).slice(2, 10) }; updateCase({ ...c, tools: [...c.tools, copy] }); selectTool(copy.id); }}>Duplica</button>
        {canDelete && <button className="btn danger" onClick={() => removeTool(tool.id)}>Rimuovi dal portapenne</button>}
      </div>
    </>
  );
}

function CaseEditor({ pc }: { pc: PenCase }) {
  const st = useTools();
  const [spenSeen, setSpenSeen] = useState<boolean | null>(null);
  useEffect(() => onSPen((down) => setSpenSeen(down)), []);

  const choose = (c: PenCase) => setTools({ caseId: c.id, toolId: c.tools[0].id, prevToolId: null });
  const create = () => {
    const name = prompt('Nome del nuovo portapenne', 'Nuovo portapenne');
    if (!name) return;
    const c: PenCase = { id: Math.random().toString(36).slice(2, 10), name, spen: 'eraser', tools: currentCase().tools.map((t) => ({ ...t, id: Math.random().toString(36).slice(2, 10) })) };
    setTools({ cases: [...st.cases, c] });
    choose(c);
  };
  const rename = () => { const name = prompt('Nuovo nome', pc.name); if (name) updateCase({ ...pc, name }); };
  const remove = () => {
    if (st.cases.length <= 1 || !confirm(`Eliminare il portapenne "${pc.name}"?`)) return;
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

      <label className="check-opt">
        <input type="checkbox" checked={st.fingerDraws} onChange={(e) => setTools({ fingerDraws: e.target.checked })} />
        Disegna anche col dito (se disattivo, il dito scorre la pagina e scopre il nastro)
      </label>
    </>
  );
}
