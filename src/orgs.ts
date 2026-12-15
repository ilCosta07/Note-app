// Folders (with sub-folders) and tag colours/icons. Synced with the other preferences.
import { useEffect, useState } from 'react';
import { markPrefsChanged } from './prefs';
import { $t } from './i18n';

export interface Folder {
  id: string;
  name: string;
  parent: string | null;
  color: string;
  icon: string;
  /** Preset cover id, or 'file:<id>' for an own photo. */
  cover?: string;
  /** 1.9.02: a notebook (cover with spine) or a plain folder. Missing: notebook only if it already had a cover chosen. */
  kind?: 'notebook' | 'folder';
  /** Notebook: elastic band on the cover (default yes). */
  band?: boolean;
  /** Notebook: name written on the cover (default yes). */
  showName?: boolean;
  order: number;
}
export const isNotebook = (f: Folder) => (f.kind ? f.kind === 'notebook' : !!f.cover && f.cover !== 'plain');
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

// 1.9.02: softer colours that look good together (the old ones stay valid for existing folders and tags).
export const FOLDER_COLORS = ['#4f7fb8', '#2f5a8a', '#3f8f73', '#6f8f4f', '#c4a043', '#c47a4c', '#b0504a', '#b0697a', '#8a6aa6', '#3a3f45'];
/** 1.9.07: each folder colour with a name of its own (two were both «Verde», two «Blu»). */
export const FOLDER_COLOR_NAMES: Record<string, string> = { '#4f7fb8': 'Azzurro', '#2f5a8a': 'Blu', '#3f8f73': 'Verde acqua', '#6f8f4f': 'Verde oliva', '#c4a043': 'Ocra', '#c47a4c': 'Terracotta', '#b0504a': 'Rosso mattone', '#b0697a': 'Rosa antico', '#8a6aa6': 'Viola', '#3a3f45': 'Grafite' };
// Folder and tag icons: see ICON_GROUPS in components/FolderIcon.tsx.
const W = (a: number) => `rgb(255 255 255 / ${a})`;
/** Ready-made notebook covers: a light pattern over the folder colour, or a picture-like preset. */
export const COVERS: { id: string; label: string; css: string }[] = [
  { id: 'plain', label: $t("Nessuno"), css: 'var(--folder-color)' },
  { id: 'fdots', label: $t("Puntini"), css: `radial-gradient(circle at 1px 1px, ${W(0.13)} 1.2px, transparent 1.4px) 0 0 / 10px 10px, var(--folder-color)` },
  { id: 'stripes', label: $t("Righe"), css: `repeating-linear-gradient(135deg, ${W(0.11)} 0 2px, transparent 2px 12px), var(--folder-color)` },
  { id: 'grid', label: $t("Quadretti"), css: `linear-gradient(${W(0.13)} 1px, transparent 1px) 0 0 / 11px 11px, linear-gradient(90deg, ${W(0.13)} 1px, transparent 1px) 0 0 / 11px 11px, var(--folder-color)` },
  { id: 'waves', label: $t("Onde"), css: `radial-gradient(circle at 50% 100%, transparent 5px, ${W(0.13)} 5.5px 7px, transparent 7.5px) 0 0 / 16px 9px, var(--folder-color)` },
  { id: 'dots', label: $t("Pois"), css: `radial-gradient(circle, ${W(0.15)} 3.2px, transparent 3.6px) 0 0 / 18px 18px, var(--folder-color)` },
  { id: 'bands', label: $t("Strisce"), css: `repeating-linear-gradient(90deg, ${W(0.09)} 0 5px, transparent 5px 18px), var(--folder-color)` },
  { id: 'check', label: $t("Scacchi"), css: `linear-gradient(45deg, ${W(0.08)} 25%, transparent 25% 75%, ${W(0.08)} 75%) 0 0 / 16px 16px, linear-gradient(45deg, ${W(0.08)} 25%, transparent 25% 75%, ${W(0.08)} 75%) 8px 8px / 16px 16px, var(--folder-color)` },
  { id: 'sunset', label: $t("Tramonto"), css: 'linear-gradient(160deg, #ff9a8b, #ff6a88 55%, #ff99ac)' },
  { id: 'ocean', label: $t("Oceano"), css: 'linear-gradient(160deg, #2b5876, #4e4376)' },
  { id: 'forest', label: $t("Bosco"), css: 'linear-gradient(160deg, #134e5e, #71b280)' },
  { id: 'paper', label: $t("Carta"), css: 'linear-gradient(160deg, #e9dcc4, #d6c2a0)' },
  { id: 'night', label: $t("Notte"), css: 'radial-gradient(circle at 20% 30%, #fff 1px, transparent 1.5px) 0 0 / 40px 40px, radial-gradient(circle at 70% 60%, #fff 1px, transparent 1.5px) 0 0 / 55px 55px, linear-gradient(160deg, #0f2027, #203a43, #2c5364)' },
  { id: 'leather', label: $t("Pelle"), css: 'linear-gradient(160deg, #6b3e26, #3e2212)' },
];
