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
import rlang from 'highlight.js/lib/languages/r';
import markdown from 'highlight.js/lib/languages/markdown';
import yaml from 'highlight.js/lib/languages/yaml';
import latex from 'highlight.js/lib/languages/latex';
import plaintext from 'highlight.js/lib/languages/plaintext';
import ruby from 'highlight.js/lib/languages/ruby';
import dart from 'highlight.js/lib/languages/dart';
import lua from 'highlight.js/lib/languages/lua';
import arduino from 'highlight.js/lib/languages/arduino';
import vbnet from 'highlight.js/lib/languages/vbnet';
import { Check, ChevronDown, Copy, Minus, Plus, Search, Trash2 } from 'lucide-react';
import type { CodeBlock, TableBlock } from '../db';
import { confirmAsk } from '../dialogs';
import { $t } from '../i18n';

/** Languages by group (id, name, grammar, words to find it by). */
const GROUPS: { name: string; langs: [string, string, unknown, string?][] }[] = [
  { name: $t("Scuola e scienza"), langs: [['python', $t("Python"), python, 'py'], ['matlab', $t("MATLAB / Octave"), matlab, 'octave'], ['r', 'R', rlang, 'statistica'], ['latex', 'LaTeX', latex, 'tex formule'], ['arduino', $t("Arduino"), arduino, 'ino elettronica']] },
  { name: $t("Pagine web"), langs: [['xml', $t("HTML / XML"), xml, 'html svg'], ['css', 'CSS', css, 'stile'], ['javascript', 'JavaScript', javascript, 'js node'], ['typescript', 'TypeScript', typescript, 'ts'], ['json', 'JSON', json], ['php', 'PHP', php]] },
  { name: $t("Programmi e app"), langs: [['c', 'C', c], ['cpp', 'C++', cpp, 'cplusplus'], ['csharp', 'C#', csharp, 'c sharp dotnet unity'], ['java', $t("Java"), java], ['kotlin', $t("Kotlin"), kotlin, 'android'], ['swift', $t("Swift"), swift, 'ios'], ['dart', $t("Dart / Flutter"), dart, 'flutter'], ['go', $t("Go"), go, 'golang'], ['rust', $t("Rust"), rust], ['vbnet', $t("Visual Basic"), vbnet, 'vb basic'], ['ruby', $t("Ruby"), ruby], ['lua', $t("Lua"), lua]] },
  { name: $t("Dati e sistema"), langs: [['sql', 'SQL', sql, 'database query'], ['bash', $t("Terminale (Bash)"), bash, 'shell sh linux comandi'], ['yaml', 'YAML', yaml, 'yml configurazione'], ['markdown', $t("Markdown"), markdown, 'md'], ['plaintext', $t("Testo semplice"), plaintext, 'nessuno normale']] },
];
const LANGS = GROUPS.flatMap((g) => g.langs);
for (const [id, , def] of LANGS) hljs.registerLanguage(id, def as Parameters<typeof hljs.registerLanguage>[1]);
const recentLangs = (): string[] => { try { return JSON.parse(localStorage.getItem('recentLangs') || '[]'); } catch { return []; } };
function rememberLang(id: string) {
  try { localStorage.setItem('lastLang', id); localStorage.setItem('recentLangs', JSON.stringify([id, ...recentLangs().filter((x) => x !== id)].slice(0, 4))); } catch { /* ignore */ }
}

/** Language picker: search box, recently used first, then the languages by group. */
function LangPicker({ value, onPick, onClose }: { value: string; onPick: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const n = q.trim().toLowerCase();
  const hit = ([id, label, , words]: (typeof LANGS)[number]) => !n || `${id} ${label} ${words ?? ''}`.toLowerCase().includes(n);
  const rec = recentLangs().map((id) => LANGS.find((l) => l[0] === id)).filter(Boolean) as (typeof LANGS)[number][];
  const row = (l: (typeof LANGS)[number]) => (
    <button key={l[0]} className={l[0] === value ? 'lang-row on' : 'lang-row'} onClick={() => onPick(l[0])}>{l[1]}{l[0] === value && <Check size={15} />}</button>
  );
  const groups = [...(!n && rec.length ? [{ name: $t("Usati di recente"), langs: rec }] : []), ...GROUPS.map((g) => ({ name: g.name, langs: g.langs.filter(hit) }))].filter((g) => g.langs.length);
  return (
    <div className="lang-pick" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <label className="lang-search"><Search size={15} /><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={$t("Cerca un linguaggio")} aria-label={$t("Cerca un linguaggio")}
        onKeyDown={(e) => { if (e.key === 'Enter') { const f = LANGS.find(hit); if (f) onPick(f[0]); } }} /></label>
      <div className="lang-list">
        {groups.map((g) => <div key={g.name} className="lang-group"><p>{g.name}</p>{g.langs.map(row)}</div>)}
        {!groups.length && <p className="muted small" style={{ padding: 8 }}>{$t("Nessun linguaggio con questo nome: scegli “Testo semplice”.")}</p>}
      </div>
    </div>
  );
}

export const CODE_LANGS = LANGS.map(([id, label]) => ({ id, label }));

/** Code with syntax colours: a transparent text box over the highlighted copy. */
export function CodeEditor({ block, onChange, onRemove, autoFocus }: { block: CodeBlock; onChange: (b: CodeBlock) => void; onRemove: () => void; autoFocus?: boolean }) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const html = useMemo(() => {
    try { return hljs.highlight(block.code + '\n', { language: block.lang, ignoreIllegals: true }).value; } catch { return block.code.replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]!); }
  }, [block.code, block.lang]);
  const [pick, setPick] = useState(false);
  // The box grows with the code (long lines wrap, so nothing is cut at the right edge).
  useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    const fit = () => { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(el);
    return () => ro.disconnect();
  }, [block.code]);
  return (
    <div className="block code-block">
      <div className="code-head">
        <button className="code-lang" onClick={() => setPick(!pick)} aria-label={$t("Linguaggio")} aria-expanded={pick}>{CODE_LANGS.find((l) => l.id === block.lang)?.label ?? block.lang}<ChevronDown size={15} /></button>
        <span className="spacer" />
        <button className="icon small" onClick={() => navigator.clipboard?.writeText(block.code)} title={$t("Copia codice")} aria-label={$t("Copia codice")}><Copy size={15} /></button>
        <button className="icon small" onClick={async () => (await confirmAsk($t("Eliminare il blocco di codice?"))) && onRemove()} title={$t("Elimina")} aria-label={$t("Elimina blocco")}><Trash2 size={15} /></button>
      </div>
      {pick && <LangPicker value={block.lang} onClose={() => setPick(false)} onPick={(id) => { rememberLang(id); onChange({ ...block, lang: id }); setPick(false); }} />}
      <div className="code-area">
        <pre className="hljs" aria-hidden dangerouslySetInnerHTML={{ __html: html }} />
        <textarea ref={ta} autoFocus={autoFocus} spellCheck={false} autoCapitalize="off" autoCorrect="off" value={block.code} placeholder={$t("Scrivi il codice…")}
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
        <button className="text-btn" onClick={() => addRow(focus ? focus[0] + 1 : rows.length)}><Plus size={14} /> {$t("Riga")}</button>
        <button className="text-btn" onClick={() => addCol(focus ? focus[1] + 1 : cols)}><Plus size={14} /> {$t("Colonna")}</button>
        {focus && <button className="text-btn" onClick={() => { delRow(focus[0]); setFocus(null); }}><Minus size={14} /> {$t("Riga")}</button>}
        {focus && <button className="text-btn" onClick={() => { delCol(focus[1]); setFocus(null); }}><Minus size={14} /> {$t("Colonna")}</button>}
        <label className="check-opt"><input type="checkbox" checked={!!block.header} onChange={(e) => onChange({ ...block, header: e.target.checked })} />{$t("Intestazione")}</label>
        <span className="spacer" />
        <button className="icon small" onClick={async () => (await confirmAsk($t("Eliminare la tabella?"))) && onRemove()} aria-label={$t("Elimina tabella")}><Trash2 size={15} /></button>
      </div>
    </div>
  );
}
