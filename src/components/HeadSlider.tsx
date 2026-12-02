import { $t } from '../i18n';
import { Slider } from './Slider';

/** Size of the arrow head: from a tenth to three times the usual size (or typed), with a little preview. */
export function HeadSlider({ value, onChange, onDone }: { value: number; onChange: (k: number) => void; onDone?: () => void }) {
  const L = 3 + 10 * value;
  return (
    <div className="head-slider">
      <p className="set-sub">{$t("Grandezza della punta")}</p>
      <div className="head-row">
        <svg width={64} height={36} viewBox="0 0 64 36" aria-hidden><path d={`M6 18 H58 M${58 - L * 0.9} ${18 - L * 0.44} L58 18 L${58 - L * 0.9} ${18 + L * 0.44}`} stroke="currentColor" strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
        <Slider label={$t("Grandezza della punta")} unit="%" value={value} min={0.1} max={3} step={0.05} show={(v) => Math.round(v * 100)} parse={(t) => t / 100}
          onChange={onChange} onDone={() => onDone?.()} />
      </div>
    </div>
  );
}
