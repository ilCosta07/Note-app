import { Mic, PenTool as PenToolIcon, TextSearch, SquarePlus, Type } from 'lucide-react';
import { KindIcon } from './icons';
import { ArrowDown, ArrowUp, BookOpen, Highlighter, ChartSpline, Grid3x3, Hand, Layers, LayoutGrid, Link2, Maximize2, PanelLeft, Redo2, Ruler, ScanSearch, Search, Signature, Timer as TimerIcon, Triangle, Undo2, ZoomIn, TextSelect, PictureInPicture2, Calculator, Move } from 'lucide-react';
import { BAR_SPLIT, DEFAULT_BAR, TOOL_GROUPS, setBar, useBar, type BarPos } from '../toolbar';
import { $t } from '../i18n';

/** Half a circle with a centre mark, drawn like the other line icons. */
export function ProtractorIcon({ size = 19 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M3 17a9 9 0 0 1 18 0Z" /><path d="M12 17v-3" /><path d="M12 8v1M7.5 10.5l.7.7M16.5 10.5l-.7.7" /></svg>;
}

/** The icon of each tool, the same in the bar, in "Altro" and in Settings. */
export const TOOL_ICONS: Record<string, React.ReactNode> = {
  finger: <Hand size={19} />, search: <Search size={19} />, find: <TextSearch size={19} />, link: <Link2 size={19} />, plane: <ChartSpline size={19} />, signature: <Signature size={19} />, textsel: <TextSelect size={19} />, float: <PictureInPicture2 size={19} />,
  undo: <Undo2 size={19} />, redo: <Redo2 size={19} />, zoom: <ScanSearch size={19} />, freescroll: <Move size={19} />,
  pages: <PanelLeft size={19} />, grid: <LayoutGrid size={19} />, paper: <Grid3x3 size={19} />, layers: <Layers size={19} />, extend: <Maximize2 size={19} />,
  insert: <SquarePlus size={19} />, textbox: <Type size={19} />,
  calc: <Calculator size={19} />, record: <Mic size={19} />, eraser: <KindIcon kind="eraser" size={19} />, lasso: <KindIcon kind="lasso" size={19} />, shapes: <KindIcon kind="shapes" size={19} />, pick: <PenToolIcon size={19} />, ruler: <Ruler size={19} />, square: <Triangle size={19} />, protractor: <ProtractorIcon />,
  highlights: <Highlighter size={19} />, magnifier: <ZoomIn size={19} />, reading: <BookOpen size={19} />, timer: <TimerIcon size={19} />,
};

/** Settings → Barra strumenti: where the bar sits and which tools it shows, by group. */
export default function ToolbarSettings() {
  const { items: bar, pos, labels } = useBar();
  // New tools go before the mark (on the left), unless there is none.
  const add = (id: string) => { const c = bar.indexOf(BAR_SPLIT); setBar({ items: c >= 0 ? [...bar.slice(0, c), id, ...bar.slice(c)] : [...bar, id] }); };
  const move = (id: string, d: number) => { const i = bar.indexOf(id), j = i + d; if (i < 0 || j < 0 || j >= bar.length) return; const b = [...bar]; [b[i], b[j]] = [b[j], b[i]]; setBar({ items: b }); };
  const all = TOOL_GROUPS.flatMap((g) => g.tools);
  return (
    <>
      <section className="set-card">
        <h2>{$t("Posizione")}</h2>
        <div className="seg full">
          {(['top', 'bottom', 'left', 'right'] as BarPos[]).map((p) => (
            <button key={p} className={pos === p ? 'on' : ''} onClick={() => setBar({ pos: p })}>{{ top: $t("Sopra"), bottom: $t("Sotto"), left: $t("Sinistra"), right: $t("Destra") }[p]}</button>
          ))}
        </div>
        <label className="opt">
          <span className="opt-l"><span>{$t("Nomi sotto le icone")}</span><small>{$t("Ogni pulsante della barra dice cosa fa")}</small></span>
          <input type="checkbox" className="switch" checked={labels} onChange={(e) => setBar({ labels: e.target.checked })} />
        </label>
      </section>
      <section className="set-card">
        <h2>{$t("Nella barra")}</h2>
        <p className="set-hint">{$t("Sempre a portata di mano, in quest’ordine. Quelli sotto «A destra» stanno in fondo alla barra, vicino ad “Altro”: sposta la riga con le frecce. Il resto è in “Altro”. Vale solo su questo dispositivo.")}</p>
        <div className="more-list">
          {bar.map((id) => id === BAR_SPLIT ? { id, label: '' } : all.find((t) => t.id === id)).filter(Boolean).map((t) => t!.id === BAR_SPLIT ? (
            <div key="split" className="cust-row cust-split">
              <span className="cust-label">{pos === 'left' || pos === 'right' ? $t("In fondo") : $t("A destra")}</span>
              <button className="icon small" onClick={() => move(BAR_SPLIT, -1)} aria-label={$t("Sposta prima")}><ArrowUp size={15} /></button>
              <button className="icon small" onClick={() => move(BAR_SPLIT, 1)} aria-label={$t("Sposta dopo")}><ArrowDown size={15} /></button>
            </div>
          ) : (
            <div key={t!.id} className="cust-row">
              <span className="more-ic">{TOOL_ICONS[t!.id]}</span>
              <span className="cust-label">{t!.label}</span>
              <button className="icon small" onClick={() => move(t!.id, -1)} aria-label={$t("Sposta prima")}><ArrowUp size={15} /></button>
              <button className="icon small" onClick={() => move(t!.id, 1)} aria-label={$t("Sposta dopo")}><ArrowDown size={15} /></button>
              <input type="checkbox" className="switch" checked aria-label={$t("Togli {0} dalla barra", [t!.label])} onChange={() => setBar({ items: bar.filter((x) => x !== t!.id) })} />
            </div>
          ))}
          {!bar.filter((x) => x !== BAR_SPLIT).length && <p className="set-hint">{$t("La barra è vuota: resta solo “Altro”.")}</p>}
        </div>
      </section>
      <section className="set-card">
        <h2>{$t("Da aggiungere")}</h2>
        <p className="set-hint">{$t("Apri un gruppo e accendi gli strumenti da mettere nella barra.")}</p>
        {TOOL_GROUPS.map((g) => {
          const rest = g.tools.filter((t) => !bar.includes(t.id));
          return rest.length ? (
            // 1.9.07: one folded group per kind of tool (the card was almost three screens long).
            <details key={g.name} className="tool-group">
              <summary><span>{g.name}</span><small>{rest.length}</small></summary>
              <div className="more-list">
                {rest.map((t) => (
                  <div key={t.id} className="cust-row">
                    <span className="more-ic">{TOOL_ICONS[t.id]}</span>
                    <span className="cust-label">{t.label}</span>
                    <input type="checkbox" className="switch" checked={false} aria-label={$t("Aggiungi {0} alla barra", [t.label])} onChange={() => add(t.id)} />
                  </div>
                ))}
              </div>
            </details>
          ) : null;
        })}
      </section>
      <button className="text-btn" onClick={() => setBar({ items: DEFAULT_BAR, pos: 'top' })}>{$t("Ripristina la barra predefinita")}</button>
    </>
  );
}
