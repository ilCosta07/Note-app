// Links between notes / pages / parts of pages, and to web pages or videos.
import { Capacitor } from '@capacitor/core';
import type { LinkTarget } from './db';

/** What "Collega" copied, ready to be pasted as a link in another note. */
export let linkClipboard: { target: LinkTarget; label: string } | null = null;
export const setLinkClipboard = (l: typeof linkClipboard) => { linkClipboard = l; };

export const isVideo = (url: string) => /youtube\.com|youtu\.be|vimeo\.com|dailymotion|\.mp4($|\?)/i.test(url);
export function normalizeUrl(u: string) {
  const t = u.trim();
  return /^[a-z]+:\/\//i.test(t) ? t : 'https://' + t;
}
/** Where web links and videos open: the floating window over the notes (default) or the browser. */
export const getLinkOpen = (): 'float' | 'browser' => { try { return localStorage.getItem('linkOpen') === 'browser' ? 'browser' : 'float'; } catch { return 'float'; } };
export const setLinkOpen = (v: 'float' | 'browser') => { try { localStorage.setItem('linkOpen', v); } catch { /* ignore */ } };
/** In the normal browser, outside the app. */
export function openExternal(url: string) {
  if (Capacitor.isNativePlatform()) window.location.href = url; // Android hands external sites to the browser
  else window.open(url, '_blank', 'noopener');
}
/** A web link or video from a note: in the floating window, so the note stays in view (or in the browser, by choice). */
export function openUrl(url: string, title?: string) {
  if (getLinkOpen() === 'browser' || !/^https?:/i.test(url)) { openExternal(url); return; }
  void import('./floatwin').then((m) => m.floatUrl(url, title));
}
/** Ask the app to open a note (beside the current one when one is open) and show the linked spot. */
export function openTarget(t: LinkTarget) {
  dispatchEvent(new CustomEvent('open-link', { detail: t }));
}
