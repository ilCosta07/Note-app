import { $t } from '../i18n';

/** Size of the arrow head: from a quarter to three times the usual size, with a little preview. */
export function HeadSlider({ value, onChange, onDone }: { value: number; onChange: (k: number) => void; onDone?: () => void }) {
  const L = 7 + 9 * value;
  return (
    <div className="head-slider">
      <p className="set-sub">{$t("Grandezza della punta:")} <b>{Math.round(value * 100)}%</b></p>
      <div className="head-row">
        <svg width={64} height={36} viewBox="0 0 64 36" aria-hidden><path d={`M6 18 H58 M${58 - L * 0.9} ${18 - L * 0.44} L58 18 L${58 - L * 0.9} ${18 + L * 0.44}`} stroke="currentColor" strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
        <input className="slider" type="range" min={0.25} max={3} step={0.05} value={value} aria-label={$t("Grandezza della punta")}
          onChange={(e) => onChange(+e.target.value)} onPointerUp={onDone} onKeyUp={onDone} onBlur={onDone} />
      </div>
    </div>
  );
}
