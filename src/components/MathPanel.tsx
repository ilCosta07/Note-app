import { GraduationCap } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { Calculator, Copy, ImagePlus, Keyboard, LineChart, MessageSquareText, Sparkles, Square, X } from 'lucide-react';
import { explain, readExercise, readWordProblem, type ReadResult } from '../cas/ai';
import { gemmaCancel, gemmaOnDevice, gemmaStatus, type GemmaStatus } from '../gemma';
import { cas, casState, onCasState, warmCas, type CasRequest, type CasResult } from '../cas';
import { FN_COLORS, niceStep, planeDataUrl, planeRange, type PlaneSpec } from '../plane';
import type { PageItem } from '../db';
import { $t, decSep } from '../i18n';

type Op = CasRequest['op'];
const OPS: { id: Op; label: () => string }[] = [
  { id: 'auto', label: () => $t("Calcola") },
  { id: 'simplify', label: () => $t("Semplifica") },
  { id: 'factor', label: () => $t("Scomponi") },
  { id: 'expand', label: () => $t("Sviluppa") },
  { id: 'diff', label: () => $t("Derivata") },
  { id: 'integrate', label: () => $t("Integrale") },
  { id: 'limit', label: () => $t("Limite") },
  { id: 'study', label: () => $t("Studio di funzione") },
  { id: 'series', label: () => $t("Serie di Taylor") },
  { id: 'plot', label: () => $t("Grafico") },
  { id: 'matrix', label: () => $t("Matrice") },
  { id: 'balance', label: () => $t("Bilancia reazione") },
];
const EXAMPLES: Partial<Record<Op, string>> = {
  auto: 'x^2 - 5x + 6 = 0', simplify: '(x^2 - 1)/(x - 1)', factor: 'x^3 - 8', expand: '(a + b)^3', diff: 'x^2 sin(x)', integrate: 'x e^x',
  limit: 'sin(x)/x', study: 'x^3 - 3x', series: 'e^x', plot: 'x^2; sin(x)', matrix: '[[1, 2], [3, 4]]', balance: 'H2 + O2 -> H2O',
};
const KEYS: [string, string][] = [
  ['x', 'x'], ['y', 'y'], ['^', '^'], ['√', 'sqrt('], ['(', '('], [')', ')'], ['/', '/'], ['·', '*'],
  ['π', 'pi'], ['e', 'e'], ['=', '='], ['<', '<'], ['>', '>'], ['≤', '<='], ['≥', '>='], ['|x|', '|'],
  ['sin', 'sin('], ['cos', 'cos('], ['tan', 'tan('], ['ln', 'ln('], ['log₁₀', 'log10('], ['∞', 'oo'], [';', '; '], ['[ ]', '['],
];

/** Labels of the lines the engine marks with "@key". */
function label(key: string) {
  const m: Record<string, string> = {
    nosol: $t("Nessuna soluzione"), nosolreal: $t("Nessuna soluzione reale"), kint: $t("con k numero intero (k ∈ ℤ)"),
    nolimit: $t("Il limite non esiste: da destra e da sinistra è diverso"), noinv: $t("La matrice non è invertibile (determinante 0)"),
    domain: $t("Dominio"), zeros: $t("Zeri"), yint: $t("Intersezione con l’asse y"), min: $t("Minimo"), max: $t("Massimo"), stat: $t("Punto stazionario"), rank: $t("Rango"),
    left: $t("Porto tutto a sinistra"), disc: $t("Calcolo il discriminante"),
    expand: $t("Svolgo i calcoli"), lcm: $t("Moltiplico per il minimo comune multiplo dei denominatori"), move: $t("Porto le incognite a sinistra e i numeri a destra"),
    collect: $t("Sommo i termini simili"), divide: $t("Divido entrambi i membri per il coefficiente dell’incognita"), flip: $t("Divido per un numero negativo: il verso si inverte"),
    result: $t("Risultato"), std: $t("Scrivo l’equazione in forma normale"), coef: $t("Riconosco i coefficienti"), pure: $t("Equazione pura: isolo il quadrato"),
    spuria: $t("Equazione spuria: raccolgo l’incognita"), noreal: $t("Nessuna soluzione reale"), formula: $t("Applico la formula risolutiva"),
    factorzero: $t("Annullo ogni fattore"), isolate: $t("Ricavo un’incognita da un’equazione"), subst: $t("La sostituisco nell’altra equazione"), back: $t("Trovo l’altra incognita"), factor: $t("Scompongo"), linsys: $t("Sistema lineare"), nonlinsys: $t("Sistema non lineare"), primitive: $t("Primitiva"),
  };
  return m[key] ?? key;
}
function errorText(r: CasResult) {
  const m: Record<string, string> = {
    parse: $t("Non riesco a leggere l’espressione: controlla parentesi e simboli."),
    empty: $t("Scrivi un’espressione o un’equazione."),
    one: $t("Per questa operazione scrivi una sola espressione, senza “=”."),
    nosolve: $t("Non ho trovato una soluzione, né esatta né numerica."),
    nointegral: $t("Questo integrale non ha una primitiva elementare: prova con un integrale definito (risultato numerico)."),
    timeout: $t("Il calcolo era troppo lungo ed è stato interrotto."),
    chem: $t("Scrivi la reazione così: H2 + O2 -> H2O"),
    matrix: $t("Scrivi la matrice così: [[1, 2], [3, 4]]"),
    plot: $t("Per il grafico scrivi una o più funzioni di x, separate da “;”."),
    engine: $t("Il motore di calcolo non si è avviato. Riprova."),
  };
  return m[r.error ?? ''] ?? $t("Errore nel calcolo.");
}
const tex = (s: string, display = true) => ({ __html: katex.renderToString(s, { throwOnError: false, displayMode: display, output: 'html' }) });
const fmtNum = (s: string) => s.replace(/(\d)\.(\d)/g, `$1${decSep()}$2`);

/** Gemma's explanation: paragraphs, numbered steps, **bold**, and formulas between $…$ / $$…$$ (also \(…\), \[…\]). */
function md(t: string) {
  const parts: string[] = [];
  const keep = (html: string) => { parts.push(html); return `\u0000${parts.length - 1}\u0000`; };
  let s = t.replace(/\\\[([\s\S]+?)\\\]/g, (_, m) => '$$' + m + '$$').replace(/\\\((.+?)\\\)/g, (_, m) => '$' + m + '$');
  s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, m) => keep(katex.renderToString(m, { throwOnError: false, displayMode: true })))
    .replace(/\$([^$\n]+?)\$/g, (_, m) => keep(katex.renderToString(m, { throwOnError: false })));
  s = s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/^#+\s*/gm, '');
  s = s.split(/\n{2,}|\n(?=\s*\d+[.)]\s)/).filter((p) => p.trim()).map((p) => `<p>${p.trim().replace(/\n/g, '<br>')}</p>`).join('');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => parts[+i]);
}

function Line({ s, num }: { s: string; num?: string | null }) {
  if (s.startsWith('@')) {
    const [key, body] = s.slice(1).split('|');
    return <div className="mp-line"><span className="mp-label">{label(key)}{body !== undefined ? ':' : ''}</span>{body !== undefined && <span dangerouslySetInnerHTML={tex(body, false)} />}</div>;
  }
  return <div className="mp-line"><span dangerouslySetInnerHTML={tex(s)} />{num && <span className="mp-num">≈ {fmtNum(num)}</span>}</div>;
}

/** A plane spec showing the curves of a plot result. */
export function planeFromPlot(r: CasResult, x1 = 10): PlaneSpec {
  // Like a graphing calculator: the same scale on both axes (-10…10) when every curve is mostly visible there;
  // otherwise as tall as most of the points need.
  const ys = (r.curves ?? []).map((c) => c.segs.flat().map(([, y]) => y));
  const visible = (lim: number) => ys.every((v) => v.length === 0 || v.filter((y) => Math.abs(y) <= lim).length / v.length >= 0.3);
  let span = x1;
  if (!visible(x1)) {
    const all = ys.flat().map(Math.abs).sort((a, b) => a - b);
    span = Math.min(1000, Math.max(1, all[Math.floor(all.length * 0.8)] ?? x1));
  }
  const st = niceStep(span, 5);
  return {
    quad: 4, data: false, xMax: x1, yMax: Math.ceil(span / st) * st, xLabel: 'x', yLabel: 'y', pts: [], line: true, color: FN_COLORS[0],
    fns: (r.curves ?? []).map((c, i) => ({ expr: c.expr, tex: c.tex, color: FN_COLORS[i % FN_COLORS.length], segs: c.segs })),
  };
}

/**
 * The calculator: write an exercise, see how it was understood, pick what to do, get an exact result.
 * Everything runs on the device (SymPy in a worker): free, offline, no limits.
 */
export default function MathPanel({ onClose, onInsert, initial = '', image }: { onClose: () => void; onInsert?: (item: PageItem) => void; initial?: string; image?: string }) {
  const [text, setText] = useState(initial);
  const [op, setOp] = useState<Op>('auto');
  const [opts, setOpts] = useState({ var: '', order: '1', a: '', b: '', point: '0', dir: '+-' as '+' | '-' | '+-', what: 'det', complex: false });
  const [preview, setPreview] = useState<CasResult | null>(null);
  const [res, setRes] = useState<CasResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [keys, setKeys] = useState(false);
  const [steps, setSteps] = useState(false);
  // Learning mode: problems with several steps show one step at a time, the result only at the end.
  const [learn, setLearn] = useState(() => { try { return localStorage.getItem('mathLearn') === '1'; } catch { return false; } });
  const [shown, setShown] = useState(0);
  const [engine, setEngine] = useState(casState());
  const input = useRef<HTMLTextAreaElement>(null);
  const out = useRef<HTMLDivElement>(null);
  useEffect(() => { warmCas(); return onCasState(setEngine); }, []);

  // Gemma (Android app, after the download): reads the exercise in a picture or in words, explains the steps.
  const [ai, setAi] = useState<GemmaStatus | null>(null);
  const aiReady = ai?.state === 'ready';
  const [reading, setReading] = useState(false);
  const [aiErr, setAiErr] = useState('');
  const [exText, setExText] = useState<string | undefined>();
  const [setup, setSetup] = useState('');
  const [words, setWords] = useState<string | null>(null);
  const [explainText, setExplainText] = useState('');
  const [explaining, setExplaining] = useState(false);
  const lastReq = useRef<CasRequest | null>(null);
  useEffect(() => { if (gemmaOnDevice) void gemmaStatus().then(setAi); }, []);
  const apply = (r: ReadResult) => {
    setOp(r.op); setText(r.input); setRes(null); setExplainText('');
    setOpts((o) => ({ ...o, var: r.var ?? '', a: r.a ?? '', b: r.b ?? '', point: r.point ?? o.point, order: r.order ? String(r.order) : o.order, what: r.what ?? o.what }));
    setExText(r.text); setSetup(r.setup ?? '');
  };
  const readImage = async () => {
    if (!image) return;
    setReading(true); setAiErr('');
    try { const r = await readExercise(image); if (r) { autoRun.current = true; apply(r); } else setAiErr($t("Non sono riuscito a leggere l’esercizio: scrivilo qui sotto.")); }
    catch { setAiErr($t("L’IA non ha risposto. Riprova.")); }
    setReading(false);
  };
  const readWords = async () => {
    if (!words?.trim()) return;
    setReading(true); setAiErr('');
    try { const r = await readWordProblem(words); if (r) apply(r); else setAiErr($t("Non sono riuscito a impostare il problema: prova a scriverlo in un altro modo.")); }
    catch { setAiErr($t("L’IA non ha risposto. Riprova.")); }
    setReading(false);
  };
  const started = useRef(false);
  // An exercise that arrives already read (from the page) is solved right away: one tap, not two.
  const autoRun = useRef(false);
  useEffect(() => {
    if (!initial || !image || started.current) return;
    if (!gemmaOnDevice || (ai && !aiReady)) { started.current = true; void run(); }
  }, [ai]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (image && aiReady && !started.current) { started.current = true; void readImage(); } }, [image, aiReady]); // eslint-disable-line react-hooks/exhaustive-deps
  const explainSteps = async () => {
    if (!res?.ok || !lastReq.current) return;
    setExplaining(true); setExplainText('');
    try { await explain(lastReq.current, res, exText, setExplainText); }
    catch { setExplainText((t) => t + '\n\n' + $t("L’IA non ha risposto. Riprova.")); }
    setExplaining(false);
  };

  // "I understood": the input as the engine reads it, a moment after typing stops.
  useEffect(() => {
    if (!text.trim() || op === 'balance') { setPreview(null); return; }
    const t = setTimeout(async () => setPreview(await cas({ input: text, op: 'preview' }, 8000)), 300);
    return () => clearTimeout(t);
  }, [text, op]);

  const run = async () => {
    if (!text.trim()) return;
    setBusy(true); setRes(null); setSteps(false); setExplainText(''); setShown(1);
    const req: CasRequest = { input: text, op };
    if (opts.var.trim()) { req.var = opts.var.trim(); req.vars = opts.var.split(/[,\s]+/).filter(Boolean); }
    if (op === 'diff') req.order = Math.max(1, parseInt(opts.order) || 1);
    if (op === 'series') req.order = Math.max(2, parseInt(opts.order) || 6);
    if (op === 'integrate' && opts.a.trim() && opts.b.trim()) { req.a = opts.a; req.b = opts.b; }
    if (op === 'limit' || op === 'series') { req.point = opts.point || '0'; req.dir = opts.dir; }
    if (op === 'matrix') req.what = opts.what;
    if (op === 'auto') req.complex = opts.complex;
    if (op === 'plot') { req.x0 = -10; req.x1 = 10; }
    lastReq.current = req;
    setRes(await cas(req));
    setBusy(false);
  };

  useEffect(() => { if (autoRun.current && text.trim()) { autoRun.current = false; void run(); } }, [text, op, opts]); // eslint-disable-line react-hooks/exhaustive-deps

  // Simple calculations (fewer than two steps) always show the result straight away.
  const learning = !!(learn && res?.ok && (res.steps?.length ?? 0) >= 2 && shown <= (res.steps?.length ?? 0));

  const put = (s: string) => {
    const el = input.current;
    if (!el) { setText(text + s); return; }
    const a = el.selectionStart ?? text.length, b = el.selectionEnd ?? text.length;
    const close = s.endsWith('(') ? ')' : s === '[' ? ']' : s === '|' ? '|' : '';
    const nt = text.slice(0, a) + s + text.slice(a, b) + close + text.slice(b);
    setText(nt);
    requestAnimationFrame(() => { el.focus(); const p = a + s.length + (b - a); el.setSelectionRange(p, p); });
  };

  const plane = useMemo(() => (res?.ok && res.op === 'plot' ? planeFromPlot(res) : null), [res]);
  const insertResult = async () => {
    if (!onInsert || !out.current) return;
    const { toBlob } = await import('html-to-image');
    const el = out.current;
    const blob = await toBlob(el, { backgroundColor: '#ffffff', pixelRatio: 3, style: { color: '#1c1d21', background: '#ffffff' } });
    if (!blob) return;
    const { addFile } = await import('../files');
    const hash = await addFile(blob, 'image/png');
    const k = 1.1; // screen px -> page units: about the size of handwriting
    onInsert({ id: Math.random().toString(36).slice(2, 10), type: 'image', file: hash, x: 0, y: 0, w: el.offsetWidth * k, h: el.offsetHeight * k });
    onClose();
  };
  const insertPlot = () => {
    if (!onInsert || !plane) return;
    onInsert({ id: Math.random().toString(36).slice(2, 10), type: 'plane', plane, x: 0, y: 0, w: 380, h: 320 });
    onClose();
  };
  const copy = () => { const t = [...(res?.lines ?? [])].join('\n'); void navigator.clipboard?.writeText(t); };

  const field = (k: keyof typeof opts, lab: string, w = 70, ph = '') => (
    <label className="mp-opt"><span>{lab}</span><input value={String(opts[k])} placeholder={ph} style={{ width: w }} onChange={(e) => setOpts({ ...opts, [k]: e.target.value })} /></label>
  );

  return (
    <div className="sheet-backdrop" onPointerDown={(e) => { e.stopPropagation(); onClose(); }}>
      <div className="sheet math-panel" onPointerDown={(e) => e.stopPropagation()} role="dialog" aria-label={$t("Calcolatrice")}>
        <div className="sheet-handle" />
        <div className="panel-head"><b><Calculator size={17} /> {$t("Calcolatrice")}</b><button className="icon small" onClick={onClose} aria-label={$t("Chiudi")}><X size={18} /></button></div>

        {image && (
          <div className="mp-photo">
            <img src={`data:image/png;base64,${image}`} alt={$t("Esercizio selezionato")} />
            <div className="mp-photo-side">
              {reading ? <p className="muted small">{$t("Leggo l’esercizio…")}</p>
                : aiReady ? <button className="btn" onClick={() => void readImage()}><Sparkles size={16} /> {$t("Leggi di nuovo")}</button>
                : initial ? <p className="muted small">{$t("Ho trascritto quello che hai scritto: controllalo qui sotto.")}</p>
                : <p className="muted small">{gemmaOnDevice
                  ? (ai?.state === 'downloading' || ai?.state === 'verifying' ? $t("L’IA si sta scaricando: quando è pronta potrai farle leggere l’esercizio.") : $t("Per leggere la scrittura a mano serve l’IA sul dispositivo: scaricala in Impostazioni → Intelligenza artificiale."))
                  : $t("La lettura della scrittura a mano funziona nell’app Android. Intanto puoi scrivere l’esercizio qui sotto.")}</p>}
            </div>
          </div>
        )}
        {aiErr && <p className="mp-error">{aiErr}</p>}

        <div className="mp-ops" role="group" aria-label={$t("Operazione")}>
          {OPS.map((o) => <button key={o.id} className={op === o.id ? 'chip on' : 'chip'} onClick={() => { setOp(o.id); setRes(null); }}>{o.label()}</button>)}
        </div>

        <textarea ref={input} dir="ltr" className="mp-input" rows={2} value={text} spellCheck={false} autoCapitalize="off" autoCorrect="off"
          placeholder={$t("Per esempio: {0}", [EXAMPLES[op] ?? ''])} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void run(); } }} />

        <div className="mp-params">
          {(op === 'diff' || op === 'integrate' || op === 'limit' || op === 'series' || op === 'study' || op === 'auto') && field('var', $t("Variabile"), 54, 'x')}
          {op === 'diff' && field('order', $t("Ordine"), 44)}
          {op === 'series' && field('order', $t("Termini"), 44)}
          {op === 'integrate' && <>{field('a', $t("Da"), 64, $t("(facoltativo)"))}{field('b', $t("A"), 64)}</>}
          {(op === 'limit' || op === 'series') && field('point', op === 'limit' ? $t("Per x che tende a") : $t("Centro"), 64)}
          {op === 'limit' && (
            <span className="seg mini">{(['+-', '-', '+'] as const).map((d) => <button key={d} className={opts.dir === d ? 'on' : ''} onClick={() => setOpts({ ...opts, dir: d })}>{d === '+-' ? $t("Entrambi") : d === '-' ? $t("Sinistra") : $t("Destra")}</button>)}</span>
          )}
          {op === 'matrix' && (
            <span className="seg mini">{[['det', $t("Determinante")], ['inv', $t("Inversa")], ['rref', $t("Riduzione a scala")], ['eig', $t("Autovalori")]].map(([k, l]) => <button key={k} className={opts.what === k ? 'on' : ''} onClick={() => setOpts({ ...opts, what: k })}>{l}</button>)}</span>
          )}
          {op === 'auto' && <label className="mp-opt check"><input type="checkbox" checked={opts.complex} onChange={(e) => setOpts({ ...opts, complex: e.target.checked })} /> {$t("Soluzioni complesse")}</label>}
        </div>

        {preview?.ok && preview.tex?.length ? (
          <div className="mp-preview"><span className="mp-label">{$t("Ho capito:")}</span>{preview.tex.map((t, i) => <span key={i} dangerouslySetInnerHTML={tex(t, false)} />)}</div>
        ) : text.trim() && preview && !preview.ok ? <p className="mp-preview bad">{errorText(preview)}</p> : null}

        {setup && <p className="mp-setup">{setup}</p>}
        <div className="row mp-actions">
          <button className="btn primary" disabled={!text.trim() || busy || reading} onClick={() => void run()}>{busy ? $t("Calcolo…") : OPS.find((o) => o.id === op)!.label()}</button>
          <button className={keys ? 'btn on' : 'btn'} onClick={() => setKeys(!keys)} aria-pressed={keys}><Keyboard size={16} /> {$t("Simboli")}</button>
          {aiReady && <button className={words !== null ? 'btn on' : 'btn'} onClick={() => setWords(words === null ? '' : null)} aria-pressed={words !== null}><MessageSquareText size={16} /> {$t("Problema a parole")}</button>}
          <button className={learn ? 'btn on' : 'btn'} aria-pressed={learn} title={$t("Per i calcoli con più passaggi mostra un passaggio alla volta, il risultato solo alla fine")}
            onClick={() => { const v = !learn; setLearn(v); setShown(1); try { localStorage.setItem('mathLearn', v ? '1' : '0'); } catch { /* ignore */ } }}>
            <GraduationCap size={16} /> {$t("Impara passo per passo")}</button>
        </div>
        {words !== null && (
          <div className="mp-words">
            <textarea className="mp-input" rows={3} value={words} onChange={(e) => setWords(e.target.value)}
              placeholder={$t("Per esempio: un treno parte alle 8 a 90 km/h, un altro alle 9 a 120 km/h: quando lo raggiunge?")} />
            <button className="btn" disabled={!words.trim() || reading} onClick={() => void readWords()}><Sparkles size={16} /> {reading ? $t("Imposto il problema…") : $t("Imposta il problema")}</button>
          </div>
        )}
        {keys && <div className="mp-keys" dir="ltr">{KEYS.map(([l, v]) => <button key={l} onClick={() => put(v)}>{l}</button>)}</div>}

        {engine === 'starting' && (busy || !res) && <p className="muted small">{$t("Avvio del motore di calcolo… (solo la prima volta, qualche secondo)")}</p>}

        {res && !res.ok && <p className="mp-error">{errorText(res)}</p>}
        {res?.ok && learning && (
          <div className="mp-result mp-learn">
            <div className="mp-steps">
              {res.steps!.slice(0, shown).map(([k, t], i) => <div key={i} className={i === shown - 1 ? 'new' : ''}><span className="mp-label">{i + 1}. {label(k)}</span><span dangerouslySetInnerHTML={tex(t)} /></div>)}
            </div>
            <p className="muted small">{$t("Passaggio {0} di {1}. Prova a fare il prossimo da solo, poi controlla.", [shown, res.steps!.length])}</p>
            <div className="row">
              {shown < res.steps!.length
                ? <button className="btn primary" onClick={() => setShown(shown + 1)}>{$t("Passaggio successivo")}</button>
                : <button className="btn primary" onClick={() => setShown(res.steps!.length + 1)}>{$t("Mostra il risultato")}</button>}
              {shown > 1 && <button className="btn" onClick={() => setShown(shown - 1)}>{$t("Indietro")}</button>}
              <button className="text-btn" onClick={() => setShown(res.steps!.length + 1)}>{$t("Mostra tutto")}</button>
            </div>
          </div>
        )}
        {res?.ok && !learning && (
          <div className="mp-result">
            <div className="mp-out">
              {res.op !== 'plot' && <div ref={out} className="mp-cap">{(res.lines ?? []).map((l, i) => <Line key={i} s={l} num={res.nums?.[i]} />)}</div>}
              {plane && <img className="mp-plot" alt={$t("Grafico")} src={planeDataUrl({ id: 'preview', type: 'plane', x: 0, y: 0, w: 380, h: 320, plane })} />}
            </div>
            {(res.steps?.length ?? 0) > 0 && (
              <>
                <button className={steps ? 'set-sub theme-more-btn ns-more open' : 'set-sub theme-more-btn ns-more'} onClick={() => setSteps(!steps)} aria-expanded={steps}>{$t("Passaggi")}</button>
                {steps && <div className="mp-steps">{res.steps!.map(([k, t], i) => <div key={i}><span className="mp-label">{label(k)}</span><span dangerouslySetInnerHTML={tex(t)} /></div>)}</div>}
              </>
            )}
            {aiReady && res.op !== 'plot' && (
              <div className="mp-explain-box">
                {!explainText && !explaining && <button className="btn" onClick={() => void explainSteps()}><Sparkles size={16} /> {$t("Spiega i passaggi")}</button>}
                {(explainText || explaining) && <div className="mp-explain" dangerouslySetInnerHTML={{ __html: md(explainText) || `<p class="muted">${$t("Scrivo la spiegazione…")}</p>` }} />}
                {explaining && <button className="btn" onClick={() => void gemmaCancel()}><Square size={14} /> {$t("Ferma")}</button>}
              </div>
            )}
            <div className="row">
              {onInsert && plane && <button className="btn" onClick={insertPlot}><LineChart size={16} /> {$t("Metti il grafico nella nota")}</button>}
              {onInsert && !plane && <button className="btn" onClick={() => void insertResult()}><ImagePlus size={16} /> {$t("Inserisci nella nota")}</button>}
              {!plane && <button className="btn" onClick={copy}><Copy size={16} /> {$t("Copia (LaTeX)")}</button>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Re-sample the curves of a plane after its range changed. */
export async function resamplePlane(p: PlaneSpec): Promise<PlaneSpec | null> {
  if (!p.fns?.length) return null;
  const { x0, x1 } = planeRange(p);
  const r = await cas({ input: p.fns.map((f) => f.expr).join('; '), op: 'plot', x0, x1, n: 480 });
  if (!r.ok || !r.curves) return null;
  return { ...p, fns: p.fns.map((f, i) => ({ ...f, segs: r.curves![i]?.segs ?? f.segs })) };
}
