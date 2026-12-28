import { useEffect, useRef, useState } from 'react';
import { Camera, Check, ImagePlus, RotateCw, Undo2, X } from 'lucide-react';
import { clean, findCorners, loadPhoto, pagesToPdf, straighten, type Pt, type ScanFilter } from '../scan';
import { saveNote } from '../db';
import { $t, locale } from '../i18n';
import { notify } from '../dialogs';
import '../extras.css';
import { useBackClose } from '../backkey';

const FILTERS: { id: ScanFilter; label: () => string }[] = [
  { id: 'documento', label: () => $t("Documento") },
  { id: 'bn', label: () => $t("Bianco e nero") },
  { id: 'colore', label: () => $t("Colori originali") },
];

/** The scanner: photo → corners (moved by hand if needed) → straightened and cleaned page → next photo or done. */
export default function ScanPanel({ onClose }: { onClose: () => void }) {
  useBackClose(onClose);
  const cam = useRef<HTMLInputElement>(null), gal = useRef<HTMLInputElement>(null);
  const [queue, setQueue] = useState<File[]>([]);
  const [photo, setPhoto] = useState<HTMLCanvasElement | null>(null);
  const [corners, setCorners] = useState<Pt[]>([]);
  const [flat, setFlat] = useState<HTMLCanvasElement | null>(null);
  const [filter, setFilter] = useState<ScanFilter>(() => { try { return (localStorage.getItem('scanFilter') as ScanFilter) || 'documento'; } catch { return 'documento'; } });
  const [result, setResult] = useState<HTMLCanvasElement | null>(null);
  const [pages, setPages] = useState<{ c: HTMLCanvasElement; url: string }[]>([]);
  const [busy, setBusy] = useState('');

  useEffect(() => { if (!photo && !queue.length && !pages.length) cam.current?.click(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Next photo of the ones chosen together.
  useEffect(() => {
    if (photo || flat || !queue.length) return;
    const [f, ...rest] = queue;
    setQueue(rest);
    setBusy($t("Preparo la foto…"));
    void loadPhoto(f).then((c) => { setPhoto(c); setCorners(findCorners(c)); }).catch(() => void notify($t("Questa immagine non si apre."))).finally(() => setBusy(''));
  }, [queue, photo, flat]);
  useEffect(() => { if (flat) { setResult(clean(flat, filter)); try { localStorage.setItem('scanFilter', filter); } catch { /* ignore */ } } }, [flat, filter]);

  const pick = (files: FileList | null) => { if (files?.length) setQueue((q) => [...q, ...Array.from(files)]); };
  const cut = () => { if (!photo) return; setBusy($t("Raddrizzo il foglio…")); setTimeout(() => { setFlat(straighten(photo, corners)); setBusy(''); }, 30); };
  const rotate = () => {
    if (!flat) return;
    const c = document.createElement('canvas'); c.width = flat.height; c.height = flat.width;
    const g = c.getContext('2d')!; g.translate(c.width, 0); g.rotate(Math.PI / 2); g.drawImage(flat, 0, 0);
    setFlat(c);
  };
  const add = () => {
    if (!result) return;
    setPages((p) => [...p, { c: result, url: result.toDataURL('image/jpeg', 0.5) }]);
    setPhoto(null); setFlat(null); setResult(null); setCorners([]);
  };
  const finish = async (list = pages) => {
    if (!list.length) { onClose(); return; }
    setBusy($t("Creo la nota…"));
    try {
      const pdf = await pagesToPdf(list.map((p) => p.c));
      const { pdfNote } = await import('../importers');
      const title = $t("Scansione del {0}", [new Date().toLocaleDateString(locale(), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })]);
      const n = await pdfNote(pdf, title + '.pdf', setBusy);
      await saveNote(n);
      onClose();
      dispatchEvent(new CustomEvent('open-link', { detail: { note: n.id } }));
    } catch (e) { setBusy(''); void notify($t("Non sono riuscito a creare la nota: {0}", [(e as Error).message])); }
  };

  return (
    <div className="scan" role="dialog" aria-label={$t("Scansione di fogli")}>
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
      <input ref={gal} type="file" accept="image/*" multiple hidden onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
      <div className="scan-top">
        <button className="btn" onClick={onClose} aria-label={$t("Chiudi")}><X size={18} /></button>
        <b>{flat ? $t("Pulizia della pagina") : photo ? $t("Sposta gli angoli sul bordo del foglio") : $t("Scansione di fogli")}</b>
        <button className="btn primary" disabled={!pages.length || !!busy} onClick={() => void finish()}><Check size={16} /> {pages.length ? $t("Fine ({0} {0|pagina|pagine})", [pages.length]) : $t("Fine")}</button>
      </div>
      <div className="scan-stage">
        {busy ? <p>{busy}</p>
          : result ? <Preview canvas={result} />
          : photo ? <Corners photo={photo} corners={corners} onChange={setCorners} />
          : <div className="col" style={{ textAlign: 'center', padding: 24, maxWidth: 420 }}>
              <p>{$t("Fotografa un foglio, una fotocopia o la lavagna: l’app trova il bordo, raddrizza la pagina e la pulisce. Più foto di fila diventano una nota sola su cui scrivere.")}</p>
              <div className="row" style={{ justifyContent: 'center' }}>
                <button className="btn primary" onClick={() => cam.current?.click()}><Camera size={16} /> {$t("Scatta una foto")}</button>
                <button className="btn" onClick={() => gal.current?.click()}><ImagePlus size={16} /> {$t("Dalla galleria")}</button>
              </div>
            </div>}
      </div>
      <div className="scan-bottom">
        {flat && !busy && <>
          {FILTERS.map((f) => <button key={f.id} className={filter === f.id ? 'btn on' : 'btn'} onClick={() => setFilter(f.id)}>{f.label()}</button>)}
          <button className="btn" onClick={rotate} aria-label={$t("Ruota")}><RotateCw size={16} /></button>
          <button className="btn" onClick={() => { setFlat(null); setResult(null); }}><Undo2 size={16} /> {$t("Angoli")}</button>
          <button className="btn primary" onClick={add}><Check size={16} /> {$t("Tieni la pagina")}</button>
        </>}
        {photo && !flat && !busy && <>
          <button className="btn" onClick={() => { setPhoto(null); setCorners([]); }}>{$t("Scarta la foto")}</button>
          <button className="btn primary" onClick={cut}>{$t("Raddrizza")}</button>
        </>}
        {!photo && !busy && pages.length > 0 && <>
          <button className="btn" onClick={() => cam.current?.click()}><Camera size={16} /> {$t("Un’altra pagina")}</button>
          <button className="btn" onClick={() => gal.current?.click()}><ImagePlus size={16} /> {$t("Dalla galleria")}</button>
        </>}
        {pages.length > 0 && <div className="scan-thumbs">{pages.map((p, i) => <img key={i} src={p.url} alt={$t("Pagina {0}", [i + 1])} />)}</div>}
      </div>
    </div>
  );
}

function Preview({ canvas }: { canvas: HTMLCanvasElement }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { const b = box.current; if (!b) return; b.innerHTML = ''; canvas.style.maxWidth = '100%'; canvas.style.maxHeight = '100%'; b.appendChild(canvas); }, [canvas]);
  return <div ref={box} style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 8 }} />;
}

/** The photo with the four corners: dragged with the finger, pen or mouse. */
function Corners({ photo, corners, onChange }: { photo: HTMLCanvasElement; corners: Pt[]; onChange: (c: Pt[]) => void }) {
  const wrap = useRef<HTMLDivElement>(null), img = useRef<HTMLImageElement>(null);
  const [url] = useState(() => photo.toDataURL('image/jpeg', 0.7));
  const [box, setBox] = useState<{ x: number; y: number; k: number } | null>(null);
  const drag = useRef(-1);
  const measure = () => {
    const w = wrap.current?.getBoundingClientRect(), r = img.current?.getBoundingClientRect();
    if (w && r && r.width) setBox({ x: r.left - w.left, y: r.top - w.top, k: r.width / photo.width });
  };
  useEffect(() => { addEventListener('resize', measure); return () => removeEventListener('resize', measure); });
  const at = (e: React.PointerEvent): Pt => {
    const w = wrap.current!.getBoundingClientRect();
    return [Math.max(0, Math.min(photo.width, (e.clientX - w.left - box!.x) / box!.k)), Math.max(0, Math.min(photo.height, (e.clientY - w.top - box!.y) / box!.k))];
  };
  const P = (p: Pt) => [box!.x + p[0] * box!.k, box!.y + p[1] * box!.k];
  return (
    <div ref={wrap} style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}
      onPointerMove={(e) => { if (drag.current >= 0 && box) { const c = [...corners]; c[drag.current] = at(e); onChange(c); } }}
      onPointerUp={() => { drag.current = -1; }} onPointerCancel={() => { drag.current = -1; }}>
      <img ref={img} src={url} alt="" onLoad={measure} style={{ maxWidth: '100%', maxHeight: '100%', userSelect: 'none', pointerEvents: 'none' }} />
      {box && corners.length === 4 && (
        <svg aria-hidden="false">
          <polygon points={corners.map((c) => P(c).join(',')).join(' ')} fill="rgba(80,180,150,0.18)" stroke="#6fcfb7" strokeWidth={2} />
          {corners.map((c, i) => { const [x, y] = P(c); return <circle key={i} className="scan-dot" cx={x} cy={y} r={16} role="slider" aria-label={$t("Angolo {0}", [i + 1])}
            onPointerDown={(e) => { drag.current = i; (e.target as Element).setPointerCapture?.(e.pointerId); }} />; })}
        </svg>
      )}
    </div>
  );
}
