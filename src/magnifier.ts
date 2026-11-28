// Magnifier writing: write large in a panel; it lands small inside the target box on the page.
import { useEffect, useState } from 'react';
export interface Mag { on: boolean; pageId: string; x: number; y: number; w: number }
let st: Mag = { on: false, pageId: '', x: 60, y: 60, w: 300 };
const subs = new Set<() => void>();
export const getMag = () => st;
export function setMag(p: Partial<Mag>) { st = { ...st, ...p }; subs.forEach((f) => f()); }
export function useMag() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((x) => x + 1); subs.add(f); return () => void subs.delete(f); }, []);
  return st;
}
