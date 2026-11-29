// The floating window ("finestra mobile"): a video, a web page or a video file from the device, kept over
// the notes while you write — like picture-in-picture. Nothing is downloaded: videos are streamed and
// files are only read from where they are.
import { useEffect, useState } from 'react';

export type FloatSrc =
  | { kind: 'video'; url: string; embed: string; title: string }
  | { kind: 'web'; url: string; title: string; reader?: boolean }
  | { kind: 'file'; url: string; title: string; audio?: boolean };
export interface FloatState { src: FloatSrc | null; x: number; y: number; w: number; h: number; min: boolean }

const KEY = 'floatWin';
const load = (): FloatState => {
  const d = { src: null, x: -1, y: 90, w: Math.min(480, innerWidth - 24), h: 300, min: false };
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); return s ? { ...d, ...s, src: null } : d; } catch { return d; }
};
let st: FloatState = load();
export const getFloat = () => st;
export function setFloat(p: Partial<FloatState>) {
  st = { ...st, ...p };
  try { const { src: _s, ...geo } = st; localStorage.setItem(KEY, JSON.stringify(geo)); } catch { /* ignore */ }
  dispatchEvent(new Event('float-change'));
}
export function useFloat() {
  const [s, setS] = useState(st);
  useEffect(() => { const f = () => setS(st); addEventListener('float-change', f); return () => removeEventListener('float-change', f); }, []);
  return s;
}

/** The address a video site lets other pages show its player at, or null if it is not a known video site. */
export function videoEmbed(url: string): string | null {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\.|^m\./, '');
    if (host === 'youtu.be') return `https://www.youtube-nocookie.com/embed/${u.pathname.slice(1)}?autoplay=1&rel=0`;
    if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
      const id = u.searchParams.get('v') ?? /\/(?:embed|shorts|live)\/([\w-]+)/.exec(u.pathname)?.[1];
      const t = u.searchParams.get('t');
      if (id) return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0${t ? `&start=${parseInt(t, 10) || 0}` : ''}`;
    }
    if (host === 'vimeo.com') { const id = /\/(\d+)/.exec(u.pathname)?.[1]; if (id) return `https://player.vimeo.com/video/${id}?autoplay=1`; }
    if (host.endsWith('dailymotion.com')) { const id = /\/video\/([\w]+)/.exec(u.pathname)?.[1]; if (id) return `https://www.dailymotion.com/embed/video/${id}?autoplay=1`; }
  } catch { /* not a URL */ }
  return null;
}

/** Opens an address in the floating window: a video player for video sites, the page for anything else. */
export function floatUrl(url: string, title?: string) {
  const embed = videoEmbed(url);
  const name = title || (() => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } })();
  if (embed) setFloat({ src: { kind: 'video', url, embed, title: name }, min: false });
  else if (/\.(mp4|webm|ogv|mov|m4v|mp3|ogg|wav|m4a)($|\?)/i.test(url)) setFloat({ src: { kind: 'file', url, title: name, audio: /\.(mp3|ogg|wav|m4a)($|\?)/i.test(url) }, min: false });
  else setFloat({ src: { kind: 'web', url, title: name }, min: false });
}

/** A video (or audio) file chosen on the device: played from where it is, not copied into the app. */
export function floatFile(file: File) {
  const prev = st.src;
  if (prev?.kind === 'file' && prev.url.startsWith('blob:')) URL.revokeObjectURL(prev.url);
  setFloat({ src: { kind: 'file', url: URL.createObjectURL(file), title: file.name, audio: file.type.startsWith('audio/') }, min: false });
}
