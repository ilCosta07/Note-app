// Folders (with sub-folders) and tag colours/icons. Synced with the other preferences.
import { useEffect, useState } from 'react';
import { markPrefsChanged } from './prefs';

export interface Folder {
  id: string;
  name: string;
  parent: string | null;
  color: string;
  icon: string;
  /** Preset cover id, or 'file:<id>' for an own photo. */
  cover?: string;
  order: number;
}
export interface TagMeta { color: string; icon?: string }
interface OrgState { folders: Folder[]; tags: Record<string, TagMeta> }

let state: OrgState = (() => {
  try { return { folders: [], tags: {}, ...JSON.parse(localStorage.getItem('orgs') || '{}') }; } catch { return { folders: [], tags: {} }; }
})();
const subs = new Set<() => void>();
const save = (fromSync = false) => {
  try { localStorage.setItem('orgs', JSON.stringify(state)); } catch { /* ignore */ }
  if (!fromSync) markPrefsChanged();
  subs.forEach((f) => f());
};
export const getOrgs = () => state;
export function setOrgs(s: OrgState, fromSync = false) { state = { folders: s.folders ?? [], tags: s.tags ?? {} }; save(fromSync); }
export function useOrgs() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((x) => x + 1); subs.add(f); return () => void subs.delete(f); }, []);
  return state;
}

export function saveFolder(f: Folder) {
  const exists = state.folders.some((x) => x.id === f.id);
  state = { ...state, folders: exists ? state.folders.map((x) => (x.id === f.id ? f : x)) : [...state.folders, f] };
  save();
}
/** Delete a folder; its sub-folders move up to its parent (notes are moved by the caller). */
export function deleteFolder(id: string) {
  const f = state.folders.find((x) => x.id === id);
  state = { ...state, folders: state.folders.filter((x) => x.id !== id).map((x) => (x.parent === id ? { ...x, parent: f?.parent ?? null } : x)) };
  save();
}
export const childrenOf = (parent: string | null) => state.folders.filter((f) => f.parent === parent).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
export function pathOf(id: string | null): Folder[] {
  const out: Folder[] = [];
  let cur = id ? state.folders.find((f) => f.id === id) : undefined;
  while (cur) { out.unshift(cur); cur = cur.parent ? state.folders.find((f) => f.id === cur!.parent) : undefined; }
  return out;
}
/** All folder ids inside `id`, including itself. */
export function subtree(id: string): Set<string> {
  const out = new Set([id]);
  let grew = true;
  while (grew) { grew = false; for (const f of state.folders) if (f.parent && out.has(f.parent) && !out.has(f.id)) { out.add(f.id); grew = true; } }
  return out;
}

export function setTagMeta(name: string, meta: TagMeta | null) {
  const tags = { ...state.tags };
  if (meta) tags[name] = meta; else delete tags[name];
  state = { ...state, tags };
  save();
}

export const FOLDER_COLORS = ['#1f6feb', '#e5484d', '#f59e0b', '#3cb371', '#14b8a6', '#8b5cf6', '#ec4899', '#64748b'];
export const FOLDER_ICONS = ['folder', 'book', 'graduation', 'briefcase', 'flask', 'calculator', 'globe', 'music', 'heart', 'star', 'home', 'pen'] as const;
/** Ready-made notebook covers (CSS backgrounds). */
export const COVERS: { id: string; label: string; css: string }[] = [
  { id: 'plain', label: 'Tinta unita', css: 'var(--folder-color)' },
  { id: 'stripes', label: 'Righe', css: 'repeating-linear-gradient(135deg, var(--folder-color) 0 14px, color-mix(in srgb, var(--folder-color) 75%, #fff) 14px 28px)' },
  { id: 'dots', label: 'Pois', css: 'radial-gradient(circle, rgb(255 255 255 / 0.35) 3px, transparent 3.5px) 0 0 / 18px 18px, var(--folder-color)' },
  { id: 'grid', label: 'Quadretti', css: 'linear-gradient(rgb(255 255 255 / 0.25) 1px, transparent 1px) 0 0 / 16px 16px, linear-gradient(90deg, rgb(255 255 255 / 0.25) 1px, transparent 1px) 0 0 / 16px 16px, var(--folder-color)' },
  { id: 'sunset', label: 'Tramonto', css: 'linear-gradient(160deg, #ff9a8b, #ff6a88 55%, #ff99ac)' },
  { id: 'ocean', label: 'Oceano', css: 'linear-gradient(160deg, #2b5876, #4e4376)' },
  { id: 'forest', label: 'Bosco', css: 'linear-gradient(160deg, #134e5e, #71b280)' },
  { id: 'paper', label: 'Carta', css: 'linear-gradient(160deg, #e9dcc4, #d6c2a0)' },
  { id: 'night', label: 'Notte', css: 'radial-gradient(circle at 20% 30%, #fff 1px, transparent 1.5px) 0 0 / 40px 40px, radial-gradient(circle at 70% 60%, #fff 1px, transparent 1.5px) 0 0 / 55px 55px, linear-gradient(160deg, #0f2027, #203a43, #2c5364)' },
  { id: 'leather', label: 'Pelle', css: 'linear-gradient(160deg, #6b3e26, #3e2212)' },
];
