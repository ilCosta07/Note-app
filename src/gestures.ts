// Finger gestures on the handwritten pages and free scrolling. Chosen per device.
export type GestureAction = 'none' | 'undo' | 'redo' | 'previous' | 'eraser' | 'reading' | 'toolbar';
export const GESTURE_ACTIONS: { id: GestureAction; label: string }[] = [
  { id: 'none', label: 'Nessuna azione' },
  { id: 'undo', label: 'Annulla' },
  { id: 'redo', label: 'Ripeti' },
  { id: 'previous', label: 'Strumento precedente' },
  { id: 'eraser', label: 'Gomma ↔ penna' },
  { id: 'reading', label: 'Modalità lettura' },
  { id: 'toolbar', label: 'Mostra / nascondi barra' },
];
export interface GestureSettings { two: GestureAction; three: GestureAction; double: GestureAction; freeScroll: boolean }
const DEF: GestureSettings = { two: 'undo', three: 'redo', double: 'previous', freeScroll: false };
export function getGestures(): GestureSettings {
  try { return { ...DEF, ...JSON.parse(localStorage.getItem('gestures') || '{}') }; } catch { return DEF; }
}
export function setGestures(g: GestureSettings) {
  try { localStorage.setItem('gestures', JSON.stringify(g)); } catch { /* ignore */ }
  dispatchEvent(new Event('gestures-changed'));
}
