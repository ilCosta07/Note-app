import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, Highlighter, Italic, List, ListOrdered, Minus, Plus, RemoveFormatting, Strikethrough, Underline } from 'lucide-react';
import type { TextBlock } from '../db';
import { escapeHtml, FONTS, fontCss, getTextDefaults, sanitizeHtml, SIZES } from '../textfmt';

const COLORS = ['', '#e53935', '#fb8c00', '#2e7d32', '#1e88e5', '#8e24aa', '#757575'];
const MARKS = ['', '#fff59d', '#c8e6c9', '#bbdefb', '#f8bbd0'];

/**
 * A text block with formatting: the text itself (bold, italic, colours, lists, alignment) is
 * edited in place; font and size apply to the whole block. A small bar appears while typing.
 */
export default function RichText({ block, onChange, onRemove, autoFocus }: { block: TextBlock; onChange: (b: TextBlock) => void; onRemove?: () => void; autoFocus?: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  const [focus, setFocus] = useState(false);
  const [, force] = useState(0);
  const [defs, setDefs] = useState(getTextDefaults());
  useEffect(() => { const f = () => setDefs(getTextDefaults()); addEventListener('text-defaults', f); return () => removeEventListener('text-defaults', f); }, []);
  const html = block.html ?? escapeHtml(block.text);
  // Put the content in only when it changed from outside (not while typing: the cursor would jump).
  useLayoutEffect(() => {
    const d = el.current!;
    if (document.activeElement !== d && d.innerHTML !== html) d.innerHTML = html;
  }, [html]);
  useEffect(() => { if (autoFocus) el.current?.focus(); }, []);
  const blockRef = useRef(block);
  blockRef.current = block;
  const save = () => {
    const d = el.current!;
    const clean = sanitizeHtml(d.innerHTML);
    const text = d.innerText.replace(/\n{3,}/g, '\n\n').replace(/\n$/, '');
    onChange({ ...blockRef.current, html: clean, text });
  };
  const cmd = (c: string, v?: string) => {
    el.current?.focus();
    document.execCommand('styleWithCSS', false, 'true');
    document.execCommand(c, false, v);
    save();
    force((x) => x + 1);
  };
  const state = (c: string) => { try { return document.queryCommandState(c); } catch { return false; } };
  const font = block.font ?? defs.font, size = block.size ?? defs.size;
  const step = (d: number) => { const i = SIZES.indexOf(size); const n = SIZES[Math.max(0, Math.min(SIZES.length - 1, (i < 0 ? SIZES.indexOf(16) : i) + d))]; onChange({ ...block, size: n }); };
  const keep = (e: React.PointerEvent | React.MouseEvent) => e.preventDefault(); // buttons must not take the cursor away

  return (
    <div className={focus ? 'block rich on' : 'block rich'}>
      {focus && (
        <div className="fmt-bar" onMouseDown={keep} onPointerDown={keep}>
          <select className="fmt-font" value={font} onChange={(e) => onChange({ ...block, font: e.target.value })} aria-label="Carattere" style={{ fontFamily: fontCss(font) }}>
            {FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
          <span className="fmt-size">
            <button onClick={() => step(-1)} aria-label="Testo più piccolo"><Minus size={14} /></button>
            <b>{size}</b>
            <button onClick={() => step(1)} aria-label="Testo più grande"><Plus size={14} /></button>
          </span>
          <i className="fmt-sep" />
          <button className={state('bold') ? 'on' : ''} onClick={() => cmd('bold')} aria-label="Grassetto" title="Grassetto"><Bold size={17} /></button>
          <button className={state('italic') ? 'on' : ''} onClick={() => cmd('italic')} aria-label="Corsivo" title="Corsivo"><Italic size={17} /></button>
          <button className={state('underline') ? 'on' : ''} onClick={() => cmd('underline')} aria-label="Sottolineato" title="Sottolineato"><Underline size={17} /></button>
          <button className={state('strikeThrough') ? 'on' : ''} onClick={() => cmd('strikeThrough')} aria-label="Barrato" title="Barrato"><Strikethrough size={17} /></button>
          <i className="fmt-sep" />
          <span className="fmt-colors" aria-label="Colore del testo">
            {COLORS.map((c) => <button key={c || 'auto'} className="fmt-sw" style={{ background: c || 'var(--text)' }} onClick={() => cmd('foreColor', c || getComputedStyle(document.body).color)} aria-label={c ? `Colore ${c}` : 'Colore normale'} />)}
          </span>
          <span className="fmt-colors" aria-label="Evidenzia">
            <Highlighter size={15} className="muted" />
            {MARKS.map((c) => <button key={c || 'none'} className={c ? 'fmt-sw' : 'fmt-sw none'} style={{ background: c || 'transparent' }} onClick={() => cmd('hiliteColor', c || 'transparent')} aria-label={c ? `Evidenzia ${c}` : 'Togli evidenziatura'} />)}
          </span>
          <i className="fmt-sep" />
          <button onClick={() => cmd('justifyLeft')} aria-label="Allinea a sinistra" title="A sinistra"><AlignLeft size={17} /></button>
          <button onClick={() => cmd('justifyCenter')} aria-label="Centra" title="Centrato"><AlignCenter size={17} /></button>
          <button onClick={() => cmd('justifyRight')} aria-label="Allinea a destra" title="A destra"><AlignRight size={17} /></button>
          <button onClick={() => cmd('justifyFull')} aria-label="Giustifica" title="Giustificato"><AlignJustify size={17} /></button>
          <i className="fmt-sep" />
          <button onClick={() => cmd('insertUnorderedList')} aria-label="Elenco puntato" title="Elenco puntato"><List size={17} /></button>
          <button onClick={() => cmd('insertOrderedList')} aria-label="Elenco numerato" title="Elenco numerato"><ListOrdered size={17} /></button>
          <button onClick={() => cmd('removeFormat')} aria-label="Togli formattazione" title="Togli formattazione"><RemoveFormatting size={17} /></button>
        </div>
      )}
      <div ref={el} className="text-block rich-text" contentEditable suppressContentEditableWarning role="textbox" aria-multiline
        data-placeholder="Scrivi qui…" style={{ fontFamily: fontCss(font), fontSize: size }}
        onFocus={() => setFocus(true)}
        onBlur={(e) => { if (!(e.relatedTarget as Element | null)?.closest?.('.fmt-bar')) setFocus(false); save(); }}
        onInput={save}
        onKeyUp={() => force((x) => x + 1)}
        onPaste={(e) => {
          // Pasted text arrives clean (no styles from web pages).
          e.preventDefault();
          document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
        }}
        onKeyDown={(e) => {
          if (e.key === 'Backspace' && !el.current!.innerText.trim() && onRemove) { e.preventDefault(); onRemove(); }
          if ((e.ctrlKey || e.metaKey) && ['b', 'i', 'u'].includes(e.key.toLowerCase())) { e.preventDefault(); cmd({ b: 'bold', i: 'italic', u: 'underline' }[e.key.toLowerCase()]!); }
        }} />
    </div>
  );
}
