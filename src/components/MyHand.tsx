import { useEffect, useRef, useState } from 'react';
import { Eraser, Trash2 } from 'lucide-react';
import { drawAll, type Stroke } from '../ink';
import { addMySample, forgetMyHand, MY_SIGNS, myCounts, myHandOn, setMyHandOn } from '../myhand';
import { confirmAsk, toast } from '../dialogs';
import { $t } from '../i18n';

const PAD = 220;
const PER_SIGN = 3;

/** One sign written on a square pad, as on the page (the pad is about as big as a line of notes, zoomed). */
function SamplePad({ sign, onSave }: { sign: string; onSave: (strokes: number[][]) => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const cur = useRef<Stroke | null>(null);
  const paint = (list = strokes) => {
    const c = cv.current;
    if (!c) return;
    const r = c.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
    const ctx = c.getContext('2d')!;
    ctx.setTransform((r.width / PAD) * dpr, 0, 0, (r.width / PAD) * dpr, 0, 0);
    drawAll(ctx, cur.current ? [...list, cur.current] : list, '#1c1d21');
  };
  useEffect(() => paint(), [strokes]);
  useEffect(() => setStrokes([]), [sign]);
  const pos = (e: { clientX: number; clientY: number }) => { const r = cv.current!.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * PAD, ((e.clientY - r.top) / r.height) * PAD]; };
  return (
    <div className="myhand-pad">
      <canvas ref={cv} className="sig-canvas myhand-canvas" style={{ aspectRatio: '1 / 1' }} aria-label={$t("Spazio per scrivere il segno")}
        onPointerDown={(e) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* gone */ } const [x, y] = pos(e); cur.current = { tool: 'pen', color: '#1c1d21', size: 3, pressure: false, pts: [x, y, 0.5] }; paint(); }}
        onPointerMove={(e) => { if (!cur.current) return; for (const ev of e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent]) { const [x, y] = pos(ev); cur.current.pts.push(x, y, 0.5); } paint(); }}
        onPointerUp={() => { if (cur.current) { const s = cur.current; cur.current = null; setStrokes((l) => [...l, s]); } }} />
      <span className="myhand-line" aria-hidden />
      <div className="row sig-actions">
        <button className="btn" onClick={() => setStrokes([])}><Eraser size={15} /> {$t("Ricomincia")}</button>
        <span className="spacer" />
        <button className="btn primary" disabled={!strokes.length} onClick={() => {
          onSave(strokes.map((s) => s.pts.filter((_, i) => i % 3 !== 2)));
          setStrokes([]);
        }}>{$t("Avanti")}</button>
      </div>
    </div>
  );
}

/**
 * «Impara la mia scrittura»: facoltativa, spenta all'inizio. Prima di cominciare dice dove restano i campioni e come
 * si spegne; poi chiede ogni segno dei calcoli tre volte.
 */
export function MyHandCard() {
  const [on, setOn] = useState(myHandOn);
  const [counts, setCounts] = useState(myCounts);
  const [learning, setLearning] = useState(false);
  const todo = MY_SIGNS.filter((c) => (counts[c] ?? 0) < PER_SIGN);
  const sign = todo[0];
  const done = MY_SIGNS.length - todo.length;
  const label = (c: string) => (c === '-' ? $t("meno (−)") : c === '×' ? $t("per (×)") : c === ':' ? $t("diviso (:)") : c === '/' ? $t("barra (/)") : c === ',' ? $t("virgola (,)") : c === '∫' ? $t("integrale (∫)") : c === '√' ? $t("radice (√)") : c);
  return (
    <div className="myhand">
      <label className="opt">
        <span className="opt-l">
          <span>{$t("Impara la mia scrittura")}</span>
          <small>{$t("Scrivi una volta ogni cifra e ogni segno dei calcoli (tre volte ciascuno, circa cinque minuti): l’app li usa per leggere i tuoi calcoli e sbaglia molto meno. I campioni restano solo su questo dispositivo, non vengono mandati a nessuno e non servono ad altro. Puoi spegnerla quando vuoi e cancellarli con un tocco.")}</small>
        </span>
        <input type="checkbox" className="switch" checked={on} onChange={(e) => {
          const v = e.target.checked;
          setMyHandOn(v); setOn(v);
          if (v && todo.length) setLearning(true);
          if (!v) setLearning(false);
        }} />
      </label>
      {on && (
        <div className="myhand-body">
          <p className="small">{todo.length ? $t("Segni imparati: {0} di {1}", [String(done), String(MY_SIGNS.length)]) : $t("Tutti i segni sono imparati: i tuoi calcoli vengono letti con la tua scrittura.")}</p>
          {learning && sign ? (
            <>
              <p className="myhand-ask">{$t("Scrivi")} <b className="myhand-sign">{label(sign)}</b> <small>{$t("({0} di {1}) come lo scrivi negli appunti, sopra la linea", [String((counts[sign] ?? 0) + 1), String(PER_SIGN)])}</small></p>
              <SamplePad sign={sign + (counts[sign] ?? 0)} onSave={(strokes) => { addMySample(sign, strokes); setCounts(myCounts()); }} />
              <div className="row"><button className="btn" onClick={() => setLearning(false)}>{$t("Continua dopo")}</button></div>
            </>
          ) : (
            <div className="row">
              {todo.length > 0 && <button className="btn primary" onClick={() => setLearning(true)}>{done ? $t("Continua") : $t("Comincia")}</button>}
              {done > 0 && (
                <button className="btn" onClick={async () => {
                  if (!(await confirmAsk($t("Cancellare la tua scrittura? I campioni vengono tolti da questo dispositivo e la funzione si spegne: i calcoli tornano a essere letti come prima."), { ok: $t("Cancella"), danger: true }))) return;
                  forgetMyHand(); setOn(false); setCounts({}); setLearning(false); toast($t("Scrittura cancellata"));
                }}><Trash2 size={15} /> {$t("Cancella la mia scrittura")}</button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
