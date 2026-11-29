// "Seleziona testo": while on, dragging over the text of a PDF page selects words (to highlight,
// underline, strike or copy them) instead of writing.
import { useEffect, useState } from 'react';

let on = false;
export const textSelOn = () => on;
export function setTextSel(v: boolean) { on = v; dispatchEvent(new Event('textsel-change')); }
export function useTextSel() {
  const [v, setV] = useState(on);
  useEffect(() => { const f = () => setV(on); addEventListener('textsel-change', f); return () => removeEventListener('textsel-change', f); }, []);
  return v;
}
