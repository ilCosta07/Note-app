// Accessibility and comfort (Settings → Aspetto → Accessibilità), all optional and per device:
// size of the text and of the controls, high contrast, big buttons, more space, where the pen panels open,
// a light vibration when something snaps, and tips at the right moment.
import { useEffect, useState } from 'react';
import { toast } from './dialogs';
import { $t } from './i18n';

export interface Access {
  /** Text of the app (not the handwritten pages), in %. */ text: number;
  /** Buttons, bars and panels, in %. */ ui: number;
  contrast: boolean;
  /** Buttons at least 44 px. */ big: boolean;
  /** More space between rows and buttons. */ roomy: boolean;
  /** Pen and tool options: panel at the bottom, or at the side of the free hand. */ panel: 'bottom' | 'side';
  haptics: boolean;
  tips: boolean;
}
const DEF: Access = { text: 100, ui: 100, contrast: false, big: false, roomy: false, panel: 'bottom', haptics: true, tips: true };
let cur: Access = (() => { try { return { ...DEF, ...JSON.parse(localStorage.getItem('access') || '{}') }; } catch { return DEF; } })();
const subs = new Set<() => void>();
export const getAccess = () => cur;
export function setAccess(p: Partial<Access>) {
  cur = { ...cur, ...p };
  try { localStorage.setItem('access', JSON.stringify(cur)); } catch { /* ignore */ }
  applyAccess();
  subs.forEach((f) => f());
}
export function useAccess() {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return cur;
}

export function applyAccess() {
  const r = document.documentElement;
  r.style.fontSize = cur.text === 100 ? '' : `${cur.text}%`;
  r.style.setProperty('--ui', String(cur.ui / 100));
  r.classList.toggle('ui-scaled', cur.ui !== 100);
  // Text and controls much bigger (they multiply inside the panels): rows of boxes go from four to two.
  r.classList.toggle('text-large', cur.text * cur.ui >= 12500);
  r.classList.toggle('hi-contrast', cur.contrast);
  r.classList.toggle('big-touch', cur.big);
  r.classList.toggle('roomy', cur.roomy);
  r.classList.toggle('panel-side', cur.panel === 'side');
}

/** A light vibration (shape snapped, line levelled, loop closed), where the device has it. */
export function haptic(ms = 12) {
  if (!cur.haptics) return;
  try { navigator.vibrate?.(ms); } catch { /* ignore */ }
}

/** A tip shown once, the first time something happens ("Lo sapevi?"), with "Non mostrare più". */
export function tip(id: string, text: string) {
  if (!cur.tips) return;
  let seen: string[] = [];
  try { seen = JSON.parse(localStorage.getItem('tipsSeen') || '[]'); } catch { /* ignore */ }
  if (seen.includes(id)) return;
  try { localStorage.setItem('tipsSeen', JSON.stringify([...seen, id])); } catch { /* ignore */ }
  setTimeout(() => toast($t("Lo sapevi? {0}", [text]), { label: $t("Non mostrare più"), run: () => setAccess({ tips: false }) }), 600);
}
export const resetTips = () => { try { localStorage.removeItem('tipsSeen'); } catch { /* ignore */ } };

/** "Recenti" at the top of the home page. */
export const getRecentsOn = () => { try { return localStorage.getItem('recentsOn') !== '0'; } catch { return true; } };
/** Bottom bar on the phone (Note, Preferite, Cestino, Impostazioni): on by default, can be turned off. */
/** 1.9.05: «Home» beside the back arrow of a note (straight to the main screen). On unless turned off. */
export const getNoteHomeOn = () => { try { return localStorage.getItem('noteHome') !== '0'; } catch { return true; } };
export const setNoteHomeOn = (on: boolean) => { try { localStorage.setItem('noteHome', on ? '1' : '0'); } catch { /* ignore */ } };
export const getBottomNavOn = () => { try { return localStorage.getItem('bottomNav') !== '0'; } catch { return true; } };
export const setBottomNavOn = (on: boolean) => { try { localStorage.setItem('bottomNav', on ? '1' : '0'); } catch { /* ignore */ } dispatchEvent(new Event('bottomnav')); };
export const setRecentsOn = (on: boolean) => { try { localStorage.setItem('recentsOn', on ? '1' : '0'); } catch { /* ignore */ } };
