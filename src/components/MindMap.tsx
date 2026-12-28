// Mind map block: the central idea, ideas branching from it, laid out by themselves from left to right.
// Tap an idea to select it: "Sotto-idea" (or Tab), "Idea sorella" (or Enter), colour, delete; type to change it.
import { colorName } from './colors';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownRight, Plus, Trash2 } from 'lucide-react';
import { uid, type MindBlock, type MindNode } from '../db';
import { confirmAsk } from '../dialogs';
import { $t } from '../i18n';
import { textOn } from '../contrast';
import { TextIn } from './TextField';

const COLORS = ['#1f6feb', '#e5484d', '#f59e0b', '#3cb371', '#8b5cf6', '#ec4899', '#14b8a6', '#64748b'];
const MAXW = 170, MINW = 110, H = 40, GX = 46, GY = 14;

export const newMindBlock = (): MindBlock => ({ id: uid(), type: 'mind', nodes: [{ id: uid(), text: '', parent: null }] });

/** Positions: each idea's x by depth, y in the middle of its children (leaves one under the other). */
function layout(nodes: MindNode[], W: number) {
  const pos = new Map<string, { x: number; y: number; depth: number }>();
  let row = 0;
  const place = (n: MindNode, depth: number): number => {
    const kids = nodes.filter((x) => x.parent === n.id);
    let y: number;
    if (!kids.length) { y = row * (H + GY); row++; }
    else { const ys = kids.map((k) => place(k, depth + 1)); y = (ys[0] + ys[ys.length - 1]) / 2; }
    pos.set(n.id, { x: depth * (W + GX), y, depth });
    return y;
  };
  for (const r of nodes.filter((x) => x.parent === null)) { place(r, 0); row++; }
  const maxX = Math.max(0, ...[...pos.values()].map((p) => p.x)) + W, maxY = Math.max(0, ...[...pos.values()].map((p) => p.y)) + H;
  return { pos, w: maxX, h: maxY };
}

export default function MindMap({ block, onChange, onRemove, autoFocus }: { block: MindBlock; onChange: (b: MindBlock) => void; onRemove: () => void; autoFocus?: boolean }) {
  const [sel, setSel] = useState<string | null>(autoFocus ? block.nodes[0]?.id ?? null : null);
  const [editing, setEditing] = useState<string | null>(autoFocus ? block.nodes[0]?.id ?? null : null);
  // Ideas get narrower (down to MINW) when the map would not fit the width of the note, e.g. on a phone (1.9.03).
  const scroll = useRef<HTMLDivElement>(null);
  const [avail, setAvail] = useState(0);
  useEffect(() => {
    const el = scroll.current; if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setAvail(el.clientWidth - 16)); ro.observe(el); return () => ro.disconnect();
  }, []);
  const W = useMemo(() => {
    const depthOf = (n: MindNode): number => { let d = 0; for (let p = n.parent; p && d < 50; d++) p = block.nodes.find((x) => x.id === p)?.parent ?? null; return d; };
    const cols = 1 + Math.max(0, ...block.nodes.map(depthOf));
    return avail > 0 ? Math.max(MINW, Math.min(MAXW, Math.floor((avail - GX * (cols - 1)) / cols))) : MAXW;
  }, [block.nodes, avail]);
  const { pos, w, h } = useMemo(() => layout(block.nodes, W), [block.nodes, W]);
  const input = useRef<HTMLInputElement>(null);
  const set = (nodes: MindNode[]) => onChange({ ...block, nodes });
  const add = (parent: string | null, after?: string) => {
    const n: MindNode = { id: uid(), text: '', parent, color: parent ? block.nodes.find((x) => x.id === parent)?.color : undefined };
    const nodes = [...block.nodes];
    const at = after ? nodes.findIndex((x) => x.id === after) + 1 : nodes.length;
    nodes.splice(at, 0, n);
    set(nodes); setSel(n.id); setEditing(n.id);
  };
  const remove = async (id: string) => {
    const gone = new Set([id]);
    for (let grew = true; grew;) { grew = false; for (const n of block.nodes) if (n.parent && gone.has(n.parent) && !gone.has(n.id)) { gone.add(n.id); grew = true; } }
    const node = block.nodes.find((x) => x.id === id);
    if (!node) return;
    if (node.parent === null) { if (await confirmAsk($t("Eliminare la mappa?"))) onRemove(); return; }
    if (gone.size > 2 && !(await confirmAsk($t("Eliminare questa idea e {0|quella che ne deriva|le {0} che ne derivano}?", [gone.size - 1])))) return;
    set(block.nodes.filter((x) => !gone.has(x.id))); setSel(node.parent);
  };
  /** An idea left without words goes away (1.9.09: Invio after the last one always left an empty box in the map). */
  const drop = (n: MindNode) => {
    if (n.text.trim() || n.parent === null || block.nodes.some((x) => x.parent === n.id)) return false;
    set(block.nodes.filter((x) => x.id !== n.id)); setSel(n.parent); setEditing(null);
    return true;
  };
  const cur = block.nodes.find((x) => x.id === sel);
  const colorOf = (n: MindNode) => n.color ?? (n.parent === null ? 'var(--accent, #1f6feb)' : '#64748b');
  return (
    <div className="block mind-block" onClick={(e) => { if (e.target === e.currentTarget) { setSel(null); setEditing(null); } }}>
      {/* The editing buttons only while an idea is selected: a map that is just read stays clean (1.9.03). */}
      {cur && <div className="mind-tools">
        <button className="text-btn" disabled={!cur} onClick={() => cur && add(cur.id)} title={$t("Sotto-idea (tasto Tab)")}><CornerDownRight size={15} /> {$t("Sotto-idea")}</button>
        <button className="text-btn" disabled={!cur || cur.parent === null} onClick={() => cur && add(cur.parent, cur.id)} title={$t("Idea sorella (tasto Invio)")}><Plus size={15} /> {$t("Idea sorella")}</button>
        {cur && <span className="mind-colors">{COLORS.map((c) => <button key={c} className={cur.color === c ? 'sw on' : 'sw'} style={{ background: c }} aria-label={colorName(c)} title={colorName(c)} onClick={() => set(block.nodes.map((x) => (x.id === cur.id ? { ...x, color: c } : x)))} />)}</span>}
        <span className="spacer" />
        {cur && <button className="icon small" onClick={() => void remove(cur.id)} aria-label={$t("Elimina l’idea")} title={$t("Elimina l’idea")}><Trash2 size={15} /></button>}
      </div>}
      <div className="mind-scroll" ref={scroll}>
        <div className="mind-canvas" style={{ width: w + 8, height: h + 8 }}>
          <svg width={w + 8} height={h + 8} aria-hidden>
            {block.nodes.filter((n) => n.parent).map((n) => {
              const a = pos.get(n.parent!), b = pos.get(n.id);
              if (!a || !b) return null;
              const x1 = a.x + W, y1 = a.y + H / 2, x2 = b.x, y2 = b.y + H / 2, mx = (x1 + x2) / 2;
              return <path key={n.id} d={`M${x1} ${y1} C${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`} stroke={colorOf(n)} strokeWidth={2} fill="none" opacity={0.7} />;
            })}
          </svg>
          {block.nodes.map((n) => {
            const p = pos.get(n.id);
            if (!p) return null;
            const st = { left: p.x, top: p.y, width: W, height: H, borderColor: colorOf(n), ...(n.parent === null ? { background: colorOf(n), color: n.color ? textOn(n.color) : 'var(--accent-text, #fff)' } : {}) };
            return editing === n.id ? (
              <TextIn key={n.id} ref={input} autoFocus onFocus={(e) => e.target.select()} className="mind-node edit" style={st} value={n.text} placeholder={n.parent === null ? $t("Argomento centrale") : $t("Idea")}
                onChange={(e) => set(block.nodes.map((x) => (x.id === n.id ? { ...x, text: e.target.value } : x)))}
                onBlur={(e) => { if (!(e.relatedTarget as HTMLElement | null)?.closest('.mind-tools')) drop(n); setEditing(null); }}
                onKeyDown={(e) => {
                  if (e.key === 'Tab') { e.preventDefault(); if (n.text.trim() || n.parent === null) add(n.id); }
                  else if (e.key === 'Enter') { e.preventDefault(); if (drop(n)) return; if (n.parent !== null) add(n.parent, n.id); else setEditing(null); }
                  else if (e.key === 'Escape') { drop(n); setEditing(null); }
                }} />
            ) : (
              <button key={n.id} className={sel === n.id ? 'mind-node on' : 'mind-node'} style={st} onClick={() => { if (sel === n.id) setEditing(n.id); else { setSel(n.id); setEditing(null); } }}
                onDoubleClick={() => setEditing(n.id)} title={$t("Tocca di nuovo per scrivere")}>{n.text || <span className="muted">{n.parent === null ? $t("Argomento centrale") : $t("Idea")}</span>}</button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
