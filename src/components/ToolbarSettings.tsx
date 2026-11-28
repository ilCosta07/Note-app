import { ArrowDown, ArrowUp, BookOpen, Grid3x3, ImagePlus, Layers, LayoutGrid, Maximize2, PanelLeft, Redo2, Ruler, Search, Timer as TimerIcon, Triangle, Undo2, ZoomIn } from 'lucide-react';
import { DEFAULT_BAR, TOOL_GROUPS, setBar, useBar, type BarPos } from '../toolbar';

/** Half a circle with a centre mark, drawn like the other line icons. */
export function ProtractorIcon({ size = 19 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M3 17a9 9 0 0 1 18 0Z" /><path d="M12 17v-3" /><path d="M12 8v1M7.5 10.5l.7.7M16.5 10.5l-.7.7" /></svg>;
}

/** The icon of each tool, the same in the bar, in "Altro" and in Settings. */
export const TOOL_ICONS: Record<string, React.ReactNode> = {
  undo: <Undo2 size={19} />, redo: <Redo2 size={19} />, zoom: <Search size={19} />,
  pages: <PanelLeft size={19} />, grid: <LayoutGrid size={19} />, paper: <Grid3x3 size={19} />, layers: <Layers size={19} />, extend: <Maximize2 size={19} />,
  insert: <ImagePlus size={19} />,
  ruler: <Ruler size={19} />, square: <Triangle size={19} />, protractor: <ProtractorIcon />,
  magnifier: <ZoomIn size={19} />, reading: <BookOpen size={19} />, timer: <TimerIcon size={19} />,
};

/** Settings → Barra strumenti: where the bar sits and which tools it shows, by group. */
export default function ToolbarSettings() {
  const { items: bar, pos } = useBar();
  const move = (id: string, d: number) => { const i = bar.indexOf(id), j = i + d; if (i < 0 || j < 0 || j >= bar.length) return; const b = [...bar]; [b[i], b[j]] = [b[j], b[i]]; setBar({ items: b }); };
  const all = TOOL_GROUPS.flatMap((g) => g.tools);
  return (
    <>
      <section>
        <h2>Posizione</h2>
        <div className="seg">
          {(['top', 'bottom', 'left', 'right'] as BarPos[]).map((p) => (
            <button key={p} className={pos === p ? 'on' : ''} onClick={() => setBar({ pos: p })}>{{ top: 'Sopra', bottom: 'Sotto', left: 'Sinistra', right: 'Destra' }[p]}</button>
          ))}
        </div>
      </section>
      <section>
        <h2>Nella barra</h2>
        <p className="muted small">Questi strumenti sono sempre a portata di mano, in quest'ordine. Gli altri restano nel menu “Altro” (⋯) della nota. Vale solo su questo dispositivo.</p>
        <div className="more-list">
          {bar.map((id) => all.find((t) => t.id === id)).filter(Boolean).map((t) => (
            <div key={t!.id} className="cust-row">
              <span className="more-ic">{TOOL_ICONS[t!.id]}</span>
              <span className="cust-label">{t!.label}</span>
              <button className="icon small" onClick={() => move(t!.id, -1)} aria-label="Sposta prima"><ArrowUp size={15} /></button>
              <button className="icon small" onClick={() => move(t!.id, 1)} aria-label="Sposta dopo"><ArrowDown size={15} /></button>
              <input type="checkbox" className="switch" checked aria-label={`Togli ${t!.label} dalla barra`} onChange={() => setBar({ items: bar.filter((x) => x !== t!.id) })} />
            </div>
          ))}
          {!bar.length && <p className="muted small">La barra è vuota: resta solo “Altro”.</p>}
        </div>
      </section>
      {TOOL_GROUPS.map((g) => {
        const rest = g.tools.filter((t) => !bar.includes(t.id));
        return rest.length ? (
          <section key={g.name}>
            <h2>{g.name}</h2>
            <div className="more-list">
              {rest.map((t) => (
                <div key={t.id} className="cust-row">
                  <span className="more-ic">{TOOL_ICONS[t.id]}</span>
                  <span className="cust-label">{t.label}</span>
                  <input type="checkbox" className="switch" checked={false} aria-label={`Aggiungi ${t.label} alla barra`} onChange={() => setBar({ items: [...bar, t.id] })} />
                </div>
              ))}
            </div>
          </section>
        ) : null;
      })}
      <button className="text-btn" onClick={() => setBar({ items: DEFAULT_BAR, pos: 'top' })}>Ripristina la barra predefinita</button>
    </>
  );
}
