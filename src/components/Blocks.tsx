import { memo, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Copy, Minus, Plus, Search, Trash2 } from 'lucide-react';
import type { CodeBlock, TableBlock } from '../db';
import { confirmAsk } from '../dialogs';
import { $t } from '../i18n';
import { TextIn, TextArea } from './TextField';

/** Languages by group (id, name, grammar, words to find it by). */
const GROUPS: { name: string; langs: [string, string, unknown, string?][] }[] = [
  { name: $t("Scuola e scienza"), langs: [['python', $t("Python"), 0, 'py'], ['matlab', $t("MATLAB / Octave"), 0, 'octave'], ['r', 'R', 0, 'statistica'], ['latex', 'LaTeX', 0, 'tex formule'], ['arduino', $t("Arduino"), 0, 'ino elettronica']] },
  { name: $t("Pagine web"), langs: [['xml', $t("HTML / XML"), 0, 'html svg'], ['css', 'CSS', 0, 'stile'], ['javascript', 'JavaScript', 0, 'js node'], ['typescript', 'TypeScript', 0, 'ts'], ['json', 'JSON', 0], ['php', 'PHP', 0]] },
  { name: $t("Programmi e app"), langs: [['c', 'C', 0], ['cpp', 'C++', 0, 'cplusplus'], ['csharp', 'C#', 0, 'c sharp dotnet unity'], ['java', $t("Java"), 0], ['kotlin', $t("Kotlin"), 0, 'android'], ['swift', $t("Swift"), 0, 'ios'], ['dart', $t("Dart / Flutter"), 0, 'flutter'], ['go', $t("Go"), 0, 'golang'], ['rust', $t("Rust"), 0], ['vbnet', $t("Visual Basic"), 0, 'vb basic'], ['ruby', $t("Ruby"), 0], ['lua', $t("Lua"), 0]] },
  { name: $t("Università e calcolo"), langs: [['julia', 'Julia', 0, 'calcolo numerico'], ['haskell', 'Haskell', 0, 'funzionale'], ['scala', 'Scala', 0], ['prolog', 'Prolog', 0, 'logica'], ['lisp', 'Lisp', 0, 'clojure'], ['scheme', 'Scheme / Racket', 0, 'racket'], ['fortran', 'Fortran', 0], ['delphi', $t("Pascal / Delphi"), 0, 'pascal'], ['elixir', 'Elixir', 0, 'erlang'], ['objectivec', 'Objective-C', 0, 'objc'], ['perl', 'Perl', 0]] },
  { name: $t("Elettronica e basso livello"), langs: [['x86asm', $t("Assembly x86"), 0, 'asm assembler intel'], ['armasm', $t("Assembly ARM"), 0, 'asm assembler'], ['vhdl', 'VHDL', 0, 'fpga'], ['verilog', 'Verilog', 0, 'fpga systemverilog']] },
  { name: $t("Dati e sistema"), langs: [['sql', 'SQL', 0, 'database query'], ['bash', $t("Terminale (Bash)"), 0, 'shell sh linux comandi'], ['powershell', 'PowerShell', 0, 'windows ps1 cmd'], ['yaml', 'YAML', 0, 'yml configurazione'], ['ini', $t("INI / TOML"), 0, 'toml configurazione'], ['dockerfile', 'Dockerfile', 0, 'docker'], ['makefile', 'Makefile', 0, 'make'], ['diff', $t("Differenze (diff)"), 0, 'patch git'], ['markdown', $t("Markdown"), 0, 'md'], ['plaintext', $t("Testo semplice"), 0, 'nessuno normale']] },
];
const LANGS = GROUPS.flatMap((g) => g.langs);
// Syntax colours (highlight.js and its grammars) are loaded the first time a code block is shown.
let hlMod: typeof import('../hl') | null = null;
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
      <label className="lang-search"><Search size={15} /><TextIn autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={$t("Cerca un linguaggio")} aria-label={$t("Cerca un linguaggio")}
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
type CodeProps = { block: CodeBlock; onChange: (b: CodeBlock) => void; onRemove: () => void; autoFocus?: boolean };
const escapeHtml = (code: string) => code.replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]!) + '\n';
// Many code blocks in one note (1.9.03): a block is drawn again only when its own code changes (the callbacks
// it gets find the block by id, so they stay right), colours are worked out only for the blocks near the
// screen (the others show plain text: one text node instead of thousands of coloured pieces), and while
// typing fast the colours follow a moment later instead of at every key.
export const CodeEditor = memo(CodeEditorBox, (a, b) => a.block === b.block && a.autoFocus === b.autoFocus);
function CodeEditorBox({ block, onChange, onRemove, autoFocus }: CodeProps) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [hl, setHl] = useState(hlMod);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setNear(true); return; }
    const io = new IntersectionObserver((es) => setNear(es.some((e) => e.isIntersecting)), { rootMargin: '600px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => { if (!hl && near) void import('../hl').then((m) => { hlMod = m; setHl(m); }); }, [hl, near]);
  const code = useDeferredValue(block.code);
  const html = useMemo(() => {
    if (!near || !hl) return escapeHtml(code);
    try { return hl.highlight(code + '\n', block.lang); } catch { return escapeHtml(code); }
  }, [code, block.lang, hl, near]);
  const [pick, setPick] = useState(false);
  const [copied, setCopied] = useState(false);
  const pickRef = useRef<HTMLDivElement>(null);
  // The list opens where it can be seen whole, and the floating pen case steps aside meanwhile.
  useEffect(() => {
    if (!pick) return;
    document.documentElement.classList.add('lang-picking');
    requestAnimationFrame(() => pickRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    return () => document.documentElement.classList.remove('lang-picking');
  }, [pick]);
  const quick = recentLangs().filter((id) => id !== block.lang).slice(0, 3).map((id) => LANGS.find((l) => l[0] === id)).filter(Boolean) as (typeof LANGS)[number][];
  const lines = block.code ? block.code.split('\n').length : 0;
  // The box grows with the code (long lines wrap, so nothing is cut at the right edge).
  // It is measured again only when its code or its width changes (not at every change of height it makes itself).
  useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px';
  }, [block.code]);
  useEffect(() => {
    const el = ta.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let w = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === w) return;
      w = el.clientWidth;
      el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px';
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="block code-block" ref={box}>
      <div className="code-head">
        <button className="code-lang" onClick={() => setPick(!pick)} aria-label={$t("Linguaggio")} aria-expanded={pick}>{CODE_LANGS.find((l) => l.id === block.lang)?.label ?? block.lang}<ChevronDown size={15} /></button>
        {!pick && quick.map((l) => <button key={l[0]} className="chip code-quick" onClick={() => { rememberLang(l[0]); onChange({ ...block, lang: l[0] }); }} title={$t("Passa a {0}", [l[1]])}>{l[1]}</button>)}
        <span className="spacer" />
        {lines > 0 && <span className="code-lines muted small">{lines === 1 ? $t("1 riga") : $t("{0} {0|riga|righe}", [lines])}</span>}
        <button className={copied ? 'icon small on' : 'icon small'} onClick={() => { void navigator.clipboard?.writeText(block.code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }); }} title={copied ? $t("Copiato") : $t("Copia codice")} aria-label={copied ? $t("Copiato") : $t("Copia codice")}>{copied ? <Check size={15} /> : <Copy size={15} />}</button>
        <button className="icon small" onClick={async () => (await confirmAsk($t("Eliminare il blocco di codice?"))) && onRemove()} title={$t("Elimina")} aria-label={$t("Elimina blocco")}><Trash2 size={15} /></button>
      </div>
      {pick && <div ref={pickRef}><LangPicker value={block.lang} onClose={() => setPick(false)} onPick={(id) => { rememberLang(id); onChange({ ...block, lang: id }); setPick(false); }} /></div>}
      <div className="code-area">
        <pre className="hljs" aria-hidden dangerouslySetInnerHTML={{ __html: html }} />
        <TextArea ref={ta} autoFocus={autoFocus} spellCheck={false} autoCapitalize="off" autoCorrect="off" value={block.code} placeholder={$t("Scrivi il codice…")}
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
  // 1.9.09: after + Riga and + Colonna the cursor is in the new cell. Before, the buttons took the focus and disappeared
  // with it: to add a second row the table had to be tapped again.
  const box = useRef<HTMLDivElement>(null);
  const go = (r: number, c: number) => requestAnimationFrame(() => box.current?.querySelectorAll('tr')[r]?.querySelectorAll('textarea')[c]?.focus());
  const setCell = (r: number, c: number, v: string) => onChange({ ...block, rows: rows.map((row, i) => (i === r ? row.map((x, j) => (j === c ? v : x)) : row)) });
  const addRow = (at = rows.length) => { const n = [...rows]; n.splice(at, 0, Array(cols).fill('')); onChange({ ...block, rows: n }); go(at, focus?.[1] ?? 0); };
  const addCol = (at = cols) => { onChange({ ...block, rows: rows.map((row) => { const n = [...row]; n.splice(at, 0, ''); return n; }) }); go(focus?.[0] ?? 0, at); };
  const delRow = (r: number) => rows.length > 1 && onChange({ ...block, rows: rows.filter((_, i) => i !== r) });
  const delCol = (c: number) => cols > 1 && onChange({ ...block, rows: rows.map((row) => row.filter((_, j) => j !== c)) });
  return (
    <div className="block table-block" ref={box}>
      <div className="table-scroll">
        <table>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r} className={r === 0 && block.header ? 'th' : ''}>
                {row.map((cell, c) => (
                  <td key={c}>
                    <TextArea rows={1} value={cell} ref={(el) => { if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; } }} autoFocus={autoFocus && r === 0 && c === 0} onFocus={() => setFocus([r, c])}
                      onChange={(e) => { setCell(r, c, e.target.value); e.target.style.height = 'auto'; e.target.style.height = e.target.scrollHeight + 'px'; }} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="table-tools" onMouseDown={(e) => { if ((e.target as HTMLElement).closest('button')) e.preventDefault(); }}>
        <button className="text-btn" onClick={() => addRow(focus ? focus[0] + 1 : rows.length)}><Plus size={14} /> {$t("Riga")}</button>
        <button className="text-btn" onClick={() => addCol(focus ? focus[1] + 1 : cols)}><Plus size={14} /> {$t("Colonna")}</button>
        {focus && <button className="text-btn" onClick={() => { delRow(focus[0]); go(Math.min(focus[0], rows.length - 2), focus[1]); }}><Minus size={14} /> {$t("Riga")}</button>}
        {focus && <button className="text-btn" onClick={() => { delCol(focus[1]); go(focus[0], Math.min(focus[1], cols - 2)); }}><Minus size={14} /> {$t("Colonna")}</button>}
        <label className="check-opt"><input type="checkbox" checked={!!block.header} onChange={(e) => onChange({ ...block, header: e.target.checked })} />{$t("Intestazione")}</label>
        <span className="spacer" />
        <button className="icon small" onClick={async () => (await confirmAsk($t("Eliminare la tabella?"))) && onRemove()} aria-label={$t("Elimina tabella")}><Trash2 size={15} /></button>
      </div>
    </div>
  );
}
