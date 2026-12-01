// "Converti tra basi" in the calculator: a number in any base (0b…, 0x…, 1011₂, 1F₁₆ or decimal) shown in binary,
// octal, decimal, hexadecimal and in two's complement (CA2) on the chosen number of bits; or bits read as CA2.
import { useState } from 'react';
import { bitsFor, fromTwos, parseBased, toBase, toTwos, type Base } from '../bases';
import { $t } from '../i18n';

export default function BaseConverter({ text }: { text: string }) {
  const [from, setFrom] = useState<'auto' | Base | 'ca2'>('auto');
  const [bits, setBits] = useState<number | 'auto'>('auto');
  const t = text.trim();
  let value: bigint | null = null;
  if (from === 'ca2') value = fromTwos(t);
  else if (from === 'auto') value = parseBased(t)?.value ?? null;
  else { const p = parseBased(`${t.replace(/^-/, '')}_${from}`); value = p ? (t.startsWith('-') ? -p.value : p.value) : null; }
  const nb = bits === 'auto' ? (value !== null ? bitsFor(value) : 8) : bits;
  const ca2 = value !== null ? toTwos(value, nb) : null;
  const row = (k: string, v: string) => <div className="bc-row"><span>{k}</span><code>{v}</code><button className="icon small" onClick={() => void navigator.clipboard?.writeText(v.replace(/\s/g, ''))} aria-label={$t("Copia")} title={$t("Copia")}>⧉</button></div>;
  return (
    <div className="mp-result bc">
      <div className="seg full">
        {([['auto', $t("Riconosci")], [2, 'bin'], [8, 'oct'], [10, 'dec'], [16, 'hex'], ['ca2', 'CA2']] as const).map(([id, l]) => <button key={String(id)} className={from === id ? 'on' : ''} onClick={() => setFrom(id)}>{l}</button>)}
      </div>
      {value === null ? <p className="muted small">{t ? $t("Non è un numero valido in questa base.") : $t("Scrivi un numero: 1011₂, 0b1011, 1F₁₆, 0x1F, 17₈ o un decimale (anche negativo). Con CA2 scrivi i bit in complemento a due.")}</p> : <>
        {row($t("Decimale"), toBase(value, 10))}
        {row($t("Binario"), toBase(value, 2, true))}
        {row($t("Ottale"), toBase(value, 8))}
        {row($t("Esadecimale"), toBase(value, 16))}
        <div className="bc-row"><span>{$t("Complemento a due")}</span><code>{ca2 ? ca2.replace(/\B(?=(\d{4})+$)/g, ' ') : $t("non sta in {0} bit", [nb])}</code>
          <select value={String(bits)} onChange={(e) => setBits(e.target.value === 'auto' ? 'auto' : +e.target.value)} aria-label={$t("Numero di bit")}>
            <option value="auto">{$t("bit: {0}", [nb])}</option>{[4, 8, 16, 32, 64].map((b) => <option key={b} value={b}>{b} bit</option>)}
          </select></div>
        {value < 0n && <p className="muted small">{$t("Negativo in CA2: inverti i bit di {0} e aggiungi 1.", [toTwos(-value, nb) ?? ''])}</p>}
      </>}
    </div>
  );
}
