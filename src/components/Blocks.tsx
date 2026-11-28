import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import csharp from 'highlight.js/lib/languages/csharp';
import css from 'highlight.js/lib/languages/css';
import go from 'highlight.js/lib/languages/go';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import kotlin from 'highlight.js/lib/languages/kotlin';
import php from 'highlight.js/lib/languages/php';
import python from 'highlight.js/lib/languages/python';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import swift from 'highlight.js/lib/languages/swift';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import matlab from 'highlight.js/lib/languages/matlab';
import { Copy, Minus, Plus, Trash2 } from 'lucide-react';
import type { CodeBlock, TableBlock } from '../db';
import { confirmAsk } from '../dialogs';

const LANGS: [string, string, unknown][] = [
  ['python', 'Python', python], ['javascript', 'JavaScript', javascript], ['typescript', 'TypeScript', typescript], ['java', 'Java', java],
  ['c', 'C', c], ['cpp', 'C++', cpp], ['csharp', 'C#', csharp], ['kotlin', 'Kotlin', kotlin], ['swift', 'Swift', swift], ['go', 'Go', go],
  ['rust', 'Rust', rust], ['php', 'PHP', php], ['sql', 'SQL', sql], ['xml', 'HTML / XML', xml], ['css', 'CSS', css], ['json', 'JSON', json],
  ['bash', 'Bash / terminale', bash], ['matlab', 'MATLAB', matlab],
];
for (const [id, , def] of LANGS) hljs.registerLanguage(id, def as Parameters<typeof hljs.registerLanguage>[1]);
export const CODE_LANGS = LANGS.map(([id, label]) => ({ id, label }));

/** Code with syntax colours: a transparent text box over the highlighted copy. */
export function CodeEditor({ block, onChange, onRemove, autoFocus }: { block: CodeBlock; onChange: (b: CodeBlock) => void; onRemove: () => void; autoFocus?: boolean }) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const html = useMemo(() => {
    try { return hljs.highlight(block.code + '\n', { language: block.lang, ignoreIllegals: true }).value; } catch { return block.code.replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]!); }
  }, [block.code, block.lang]);
  useLayoutEffect(() => { const el = ta.current; if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; } }, [block.code]);
  return (
    <div className="block code-block">
      <div className="code-head">
        <select value={block.lang} onChange={(e) => { try { localStorage.setItem('lastLang', e.target.value); } catch { /* ignore */ } onChange({ ...block, lang: e.target.value }); }} aria-label="Linguaggio">
          {CODE_LANGS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
        </select>
        <span className="spacer" />
        <button className="icon small" onClick={() => navigator.clipboard?.writeText(block.code)} title="Copia codice" aria-label="Copia codice"><Copy size={15} /></button>
        <button className="icon small" onClick={async () => (await confirmAsk('Eliminare il blocco di codice?')) && onRemove()} title="Elimina" aria-label="Elimina blocco"><Trash2 size={15} /></button>
      </div>
      <div className="code-area">
        <pre className="hljs" aria-hidden dangerouslySetInnerHTML={{ __html: html }} />
        <textarea ref={ta} autoFocus={autoFocus} spellCheck={false} autoCapitalize="off" autoCorrect="off" value={block.code} placeholder="Scrivi il codice…"
          onChange={(e) => onChange({ ...block, code: e.target.value })}
          onKeyDown={(e) => {
            // Tab inserts spaces instead of leaving the box.
            if (e.key !== 'Tab') return;
            e.preventDefault();
            const el = e.currentTarget, a = el.selectionStart, z = el.selectionEnd;
            onChange({ ...block, code: block.code.slice(0, a) + '    ' + block.code.slice(z) });
            requestAnimationFrame(() => { el.selectionStart = el.selectionEnd = a + 4; });
          }} />
      </div>
    </div>
  );
}

/** Simple table: type in the cells, add or remove rows and columns. */
export function TableEditor({ block, onChange, onRemove, autoFocus }: { block: TableBlock; onChange: (b: TableBlock) => void; onRemove: () => void; autoFocus?: boolean }) {
  const [focus, setFocus] = useState<[number, number] | null>(null);
  const rows = block.rows, cols = rows[0]?.length ?? 0;
  const setCell = (r: number, c: number, v: string) => onChange({ ...block, rows: rows.map((row, i) => (i === r ? row.map((x, j) => (j === c ? v : x)) : row)) });
  const addRow = (at = rows.length) => { const n = [...rows]; n.splice(at, 0, Array(cols).fill('')); onChange({ ...block, rows: n }); };
  const addCol = (at = cols) => onChange({ ...block, rows: rows.map((row) => { const n = [...row]; n.splice(at, 0, ''); return n; }) });
  const delRow = (r: number) => rows.length > 1 && onChange({ ...block, rows: rows.filter((_, i) => i !== r) });
  const delCol = (c: number) => cols > 1 && onChange({ ...block, rows: rows.map((row) => row.filter((_, j) => j !== c)) });
  return (
    <div className="block table-block">
      <div className="table-scroll">
        <table>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r} className={r === 0 && block.header ? 'th' : ''}>
                {row.map((cell, c) => (
                  <td key={c}>
                    <textarea rows={1} value={cell} autoFocus={autoFocus && r === 0 && c === 0} onFocus={() => setFocus([r, c])}
                      onChange={(e) => { setCell(r, c, e.target.value); e.target.style.height = 'auto'; e.target.style.height = e.target.scrollHeight + 'px'; }} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="table-tools">
        <button className="text-btn" onClick={() => addRow(focus ? focus[0] + 1 : rows.length)}><Plus size={14} /> Riga</button>
        <button className="text-btn" onClick={() => addCol(focus ? focus[1] + 1 : cols)}><Plus size={14} /> Colonna</button>
        {focus && <button className="text-btn" onClick={() => { delRow(focus[0]); setFocus(null); }}><Minus size={14} /> Riga</button>}
        {focus && <button className="text-btn" onClick={() => { delCol(focus[1]); setFocus(null); }}><Minus size={14} /> Colonna</button>}
        <label className="check-opt"><input type="checkbox" checked={!!block.header} onChange={(e) => onChange({ ...block, header: e.target.checked })} />Intestazione</label>
        <span className="spacer" />
        <button className="icon small" onClick={async () => (await confirmAsk('Eliminare la tabella?')) && onRemove()} aria-label="Elimina tabella"><Trash2 size={15} /></button>
      </div>
    </div>
  );
}
