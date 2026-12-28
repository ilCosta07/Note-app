import { useEffect, useRef, useState } from 'react';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { ExternalLink, Maximize2, Minimize2, PenLine, Trash2 } from 'lucide-react';
import { db, newInkBlock, openNote, saveNote, uid, type WebBlock } from '../db';
import { addFile, getFile } from '../files';
import { openExternal } from '../links';
import { confirmAsk } from '../dialogs';
import { $t, locale } from '../i18n';

export async function getText(url: string) {
  if (Capacitor.isNativePlatform()) {
    const r = await CapacitorHttp.get({ url, responseType: 'text', headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36' } });
    if (r.status >= 400) throw new Error($t("il sito ha risposto {0}", [r.status]));
    return typeof r.data === 'string' ? r.data : JSON.stringify(r.data);
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error($t("il sito ha risposto {0}", [r.status]));
  return r.text();
}
async function getDataUrl(url: string): Promise<string | null> {
  try {
    if (Capacitor.isNativePlatform()) {
      const r = await CapacitorHttp.get({ url, responseType: 'blob' });
      if (r.status >= 400 || typeof r.data !== 'string') return null;
      const type = (r.headers['Content-Type'] || r.headers['content-type'] || 'image/jpeg').split(';')[0];
      return `data:${type};base64,${r.data}`;
    }
    const r = await fetch(url);
    if (!r.ok) return null;
    const b = await r.blob();
    if (b.size > 3_000_000) return null;
    return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result as string); fr.readAsDataURL(b); });
  } catch { return null; }
}

/**
 * Save a copy of a web page inside the note: its layout and styles are kept, scripts are removed,
 * pictures are stored with it so it stays readable even if the site changes or disappears.
 */
export async function snapshotPage(url: string): Promise<WebBlock> {
  let html: string;
  try { html = await getText(url); } catch (e) {
    throw new Error(Capacitor.isNativePlatform() || navigator.userAgent.includes('Electron') ? (e as Error).message : $t("dal browser i siti non si lasciano copiare: usa l’app Android o Windows"));
  }
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script, iframe, object, embed, noscript, link[rel="preload"], link[rel="modulepreload"]').forEach((n) => n.remove());
  const base = doc.createElement('base');
  base.href = url;
  doc.head.prepend(base);
  // Styles: copied in, with their relative addresses made absolute.
  for (const l of Array.from(doc.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')).slice(0, 15)) {
    const href = new URL(l.getAttribute('href') ?? '', url).href;
    try {
      const css = (await getText(href)).replace(/url\(\s*['"]?(?!data:)([^'")]+)['"]?\s*\)/g, (_m, u) => `url("${new URL(u, href).href}")`);
      const st = doc.createElement('style');
      st.textContent = css;
      l.replaceWith(st);
    } catch { l.setAttribute('href', href); }
  }
  // Pictures: stored inside the copy (the first 40), lazy-loading turned into real images.
  let n = 0;
  for (const img of Array.from(doc.querySelectorAll<HTMLImageElement>('img'))) {
    const src = img.getAttribute('data-src') || img.getAttribute('data-lazy-src') || img.getAttribute('src');
    img.removeAttribute('srcset'); img.removeAttribute('loading');
    if (!src) continue;
    const abs = new URL(src, url).href;
    const data = n < 40 && !abs.startsWith('data:') ? await getDataUrl(abs) : null;
    if (data) n++;
    img.setAttribute('src', data ?? abs);
  }
  const title = doc.title?.trim() || new URL(url).hostname;
  const file = await addFile(new Blob(['<!doctype html>' + doc.documentElement.outerHTML], { type: 'text/html' }), 'text/html');
  return { id: uid(), type: 'web', url, title, file, savedAt: Date.now() };
}

export default function WebSnapshot({ block, noteId, onRemove }: { block: WebBlock; noteId: string; onRemove: () => void }) {
  const [html, setHtml] = useState('');
  const [big, setBig] = useState(false);
  const [busy, setBusy] = useState('');
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => { getFile(block.file).then((b) => b?.text()).then((t) => setHtml(t ?? `<p>${$t("Copia della pagina non disponibile su questo dispositivo.")}</p>`)); }, [block.file]);

  /** Turn the saved page into handwriting pages (one picture per page) to write on. */
  const toPages = async () => {
    const d = frame.current?.contentDocument;
    if (!d) return;
    setBusy($t("Preparo le pagine…"));
    try {
      const { toCanvas } = await import('html-to-image');
      const W = 1000;
      d.body.style.width = W + 'px';
      const canvas = await toCanvas(d.body, { width: W, pixelRatio: 1.5, skipFonts: true, cacheBust: false, backgroundColor: '#ffffff' });
      const ph = Math.round((canvas.width * 1131) / 800);
      const block2 = newInkBlock({ kind: 'blank', spacing: 5, bg: '#ffffff', line: 'auto', margin: false }, 'A4', false);
      block2.pages = [];
      for (let y = 0; y < canvas.height; y += ph) {
        const c = document.createElement('canvas');
        c.width = canvas.width; c.height = Math.min(ph, canvas.height - y);
        c.getContext('2d')!.drawImage(canvas, 0, -y);
        const png = await new Promise<Blob>((res) => c.toBlob((b) => res(b!), 'image/png'));
        const hash = await addFile(png, 'image/png');
        block2.pages.push({ id: uid(), strokes: [], items: [{ id: uid(), type: 'image', file: hash, x: 0, y: 0, w: 800, h: (800 * c.height) / c.width }] });
      }
      const raw = await db.notes.get(noteId);
      if (raw) {
        const note = await openNote(raw);
        await saveNote({ ...note, blocks: [...note.blocks, block2] });
        dispatchEvent(new CustomEvent('note-updated', { detail: noteId }));
      }
      setBusy($t("{0|Aggiunta|Aggiunte} {0} {0|pagina|pagine} da annotare in fondo alla nota.", [block2.pages.length]));
    } catch (e) { setBusy($t("Non riesco a convertire questa pagina: ") + (e instanceof Error ? e.message : String(e))); }
  };

  return (
    <div className="block web-block">
      <div className="web-head">
        <div className="web-title"><b>{block.title}</b><span className="muted small">{$t("{0} · salvata il {1}", [new URL(block.url).hostname, new Date(block.savedAt).toLocaleDateString(locale())])}</span></div>
        <button className="icon small" onClick={() => openExternal(block.url)} title={$t("Apri il sito")} aria-label={$t("Apri il sito")}><ExternalLink size={16} /></button>
        <button className="icon small" onClick={() => setBig(!big)} title={big ? $t("Riduci") : $t("Ingrandisci")} aria-label={$t("Ingrandisci")}>{big ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>
        <button className="icon small" onClick={toPages} title={$t("Scrivici sopra")} aria-label={$t("Scrivici sopra")}><PenLine size={16} /></button>
        <button className="icon small" onClick={async () => (await confirmAsk($t("Togliere la pagina web dalla nota?"))) && onRemove()} aria-label={$t("Elimina")}><Trash2 size={16} /></button>
      </div>
      {busy && <p className="muted small" style={{ padding: '0 10px' }}>{busy}</p>}
      {/* No scripts run in the saved copy. */}
      <iframe ref={frame} className="web-frame" style={{ height: big ? '85vh' : 420 }} sandbox="allow-same-origin" srcDoc={html} title={block.title} />
    </div>
  );
}

/** Title, short summary and a small picture of a page, for link preview cards (like Wikipedia's). */
export async function linkPreview(url: string): Promise<{ title: string; desc: string; thumb?: string }> {
  const small = async (src?: string) => {
    if (!src) return undefined;
    const d = await getDataUrl(src);
    if (!d) return undefined;
    // Keep it small: the card shows it at about 80 px.
    const img = new Image(); img.src = d;
    try { await img.decode(); } catch { return undefined; }
    const k = Math.min(1, 220 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.8);
  };
  const wiki = /^https?:\/\/([a-z]+)(?:\.m)?\.wikipedia\.org\/wiki\/([^?#]+)/.exec(url);
  if (wiki) {
    const r = JSON.parse(await getText(`https://${wiki[1]}.wikipedia.org/api/rest_v1/page/summary/${wiki[2]}`));
    return { title: r.title ?? decodeURIComponent(wiki[2]).replace(/_/g, ' '), desc: (r.extract ?? '').slice(0, 280), thumb: await small(r.thumbnail?.source) };
  }
  const html = await getText(url);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const meta = (k: string) => doc.querySelector(`meta[property="${k}"], meta[name="${k}"]`)?.getAttribute('content')?.trim() ?? '';
  const title = meta('og:title') || doc.title || url;
  const desc = (meta('og:description') || meta('description')).slice(0, 280);
  let img = meta('og:image') || meta('twitter:image');
  if (img) try { img = new URL(img, url).href; } catch { img = ''; }
  return { title, desc, thumb: await small(img) };
}
