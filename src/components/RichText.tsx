import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { colorName } from './colors';
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, Heading, Highlighter, Italic, List, ListOrdered, Minus, Plus, RemoveFormatting, Strikethrough, Underline } from 'lucide-react';
import type { TextBlock } from '../db';
import { escapeHtml, FONTS, fontCss, getTextDefaults, sanitizeHtml, SIZES } from '../textfmt';
import { $t } from '../i18n';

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
    if (document.activeElement !== d && d.innerHTML !== html) d.innerHTML = sanitizeHtml(html);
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
  const inList = () => { const n = getSelection()?.anchorNode; const e = n && (n.nodeType === 1 ? n as Element : n.parentElement); return !!e?.closest('li'); };
  const inHeading = () => { const n = getSelection()?.anchorNode; const e = n && (n.nodeType === 1 ? n as Element : n.parentElement); return !!e?.closest('h1, h2, h3') && el.current?.contains(e); };
  const state = (c: string) => { try { return document.queryCommandState(c); } catch { return false; } };
  const font = block.font ?? defs.font, size = block.size ?? defs.size;
  const step = (d: number) => { const i = SIZES.indexOf(size); const n = SIZES[Math.max(0, Math.min(SIZES.length - 1, (i < 0 ? SIZES.indexOf(16) : i) + d))]; onChange({ ...block, size: n }); };
  const keep = (e: React.PointerEvent | React.MouseEvent) => { if ((e.target as Element).tagName !== 'SELECT') e.preventDefault(); }; // buttons must not take the cursor away

  return (
    <div className={focus ? 'block rich on' : 'block rich'}>
      {focus && (
        <div className="fmt-bar" onMouseDown={keep} onPointerDown={keep}>
          <select className="fmt-font" value={font} onChange={(e) => onChange({ ...block, font: e.target.value })} aria-label={$t("Carattere")} style={{ fontFamily: fontCss(font) }}>
            {FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
          <span className="fmt-size">
            <button onClick={() => step(-1)} aria-label={$t("Testo più piccolo")}><Minus size={14} /></button>
            <b>{size}</b>
            <button onClick={() => step(1)} aria-label={$t("Testo più grande")}><Plus size={14} /></button>
          </span>
          <i className="fmt-sep" />
          <button className={state('bold') ? 'on' : ''} onClick={() => cmd('bold')} aria-label={$t("Grassetto")} title={$t("Grassetto")}><Bold size={17} /></button>
          <button className={state('italic') ? 'on' : ''} onClick={() => cmd('italic')} aria-label={$t("Corsivo")} title={$t("Corsivo")}><Italic size={17} /></button>
          <button className={state('underline') ? 'on' : ''} onClick={() => cmd('underline')} aria-label={$t("Sottolineato")} title={$t("Sottolineato")}><Underline size={17} /></button>
          <button className={state('strikeThrough') ? 'on' : ''} onClick={() => cmd('strikeThrough')} aria-label={$t("Barrato")} title={$t("Barrato")}><Strikethrough size={17} /></button>
          <i className="fmt-sep" />
          <span className="fmt-colors" aria-label={$t("Colore del testo")}>
            {COLORS.map((c) => <button key={c || 'auto'} className="fmt-sw" style={{ background: c || 'var(--text)' }} onClick={() => cmd('foreColor', c || getComputedStyle(document.body).color)} aria-label={c ? $t("Colore {0}", [colorName(c).toLowerCase()]) : $t("Colore normale")} />)}
          </span>
          <span className="fmt-colors" aria-label={$t("Evidenzia")}>
            <Highlighter size={15} className="muted" />
            {MARKS.map((c) => <button key={c || 'none'} className={c ? 'fmt-sw' : 'fmt-sw none'} style={{ background: c || 'transparent' }} onClick={() => cmd('hiliteColor', c || 'transparent')} aria-label={c ? $t("Evidenzia in {0}", [colorName(c).toLowerCase()]) : $t("Togli evidenziatura")} />)}
          </span>
          <i className="fmt-sep" />
          <button className={inHeading() ? 'on' : ''} onClick={() => cmd('formatBlock', inHeading() ? 'div' : 'h2')} aria-label={$t("Titolo")} title={$t("Titolo (compare nell'indice della nota)")}><Heading size={17} /></button>
          <button onClick={() => cmd('justifyLeft')} aria-label={$t("Allinea a sinistra")} title={$t("A sinistra")}><AlignLeft size={17} /></button>
          <button onClick={() => cmd('justifyCenter')} aria-label={$t("Centra")} title={$t("Centrato")}><AlignCenter size={17} /></button>
          <button onClick={() => cmd('justifyRight')} aria-label={$t("Allinea a destra")} title={$t("A destra")}><AlignRight size={17} /></button>
          <button onClick={() => cmd('justifyFull')} aria-label={$t("Giustifica")} title={$t("Giustificato")}><AlignJustify size={17} /></button>
          <i className="fmt-sep" />
          <button onClick={() => cmd('insertUnorderedList')} aria-label={$t("Elenco puntato")} title={$t("Elenco puntato")}><List size={17} /></button>
          <button onClick={() => cmd('insertOrderedList')} aria-label={$t("Elenco numerato")} title={$t("Elenco numerato")}><ListOrdered size={17} /></button>
          <button onClick={() => cmd('removeFormat')} aria-label={$t("Togli formattazione")} title={$t("Togli formattazione")}><RemoveFormatting size={17} /></button>
        </div>
      )}
      <div ref={el} data-block-id={block.id} className="text-block rich-text" contentEditable suppressContentEditableWarning role="textbox" aria-multiline
        data-placeholder={$t("Scrivi qui…")} style={{ fontFamily: fontCss(font), fontSize: size }}
        onFocus={() => setFocus(true)}
        onBlur={(e) => {
          save();
          if ((e.relatedTarget as Element | null)?.closest?.('.fmt-bar')) return;
          // Hide the bar only after the click that moved the focus has landed, so nothing shifts under it.
          const hide = () => { removeEventListener('pointerup', hide, true); setTimeout(() => { const a = document.activeElement; if (a !== el.current && !a?.closest?.('.fmt-bar')) setFocus(false); }, 0); };
          if (!document.hasFocus()) hide(); else addEventListener('pointerup', hide, true);
          setTimeout(hide, 600);
        }}
        onInput={(e) => {
          // 1.9.07: «- », «* » or «1. » at the start of a line becomes a list (as in most note apps); Annulla undoes it.
          const ie = e.nativeEvent as InputEvent;
          if (ie.inputType === 'insertText' && ie.data === ' ' && !inList()) {
            const sel = getSelection(), n = sel?.anchorNode;
            if (n && n.nodeType === 3 && sel!.anchorOffset <= 3) {
              const before = (n.textContent ?? '').slice(0, sel!.anchorOffset);
              const kind = /^[-*•]\s$/.test(before) ? 'insertUnorderedList' : /^1[.)]\s$/.test(before) ? 'insertOrderedList' : '';
              const lineStart = !n.previousSibling || (n.previousSibling as Element).tagName === 'BR';
              if (kind && lineStart) {
                const r = document.createRange(); r.setStart(n, 0); r.setEnd(n, sel!.anchorOffset);
                sel!.removeAllRanges(); sel!.addRange(r);
                document.execCommand('delete');
                document.execCommand(kind);
              }
            }
          }
          save();
        }}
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
