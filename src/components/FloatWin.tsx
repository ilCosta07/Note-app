import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BookOpenText, ExternalLink, Globe, Maximize2, Minimize2, MoveDiagonal2, PlayCircle, X } from 'lucide-react';
import { getFloat, setFloat, useFloat } from '../floatwin';
import { openExternal } from '../links';
import { $t } from '../i18n';

/** A simple readable copy of an article: headings, paragraphs, lists, quotes and pictures, nothing that runs. */
async function readerHtml(url: string): Promise<{ title: string; html: string }> {
  const { getText } = await import('./WebSnapshot');
  const doc = new DOMParser().parseFromString(await getText(url), 'text/html');
  const title = doc.querySelector('meta[property="og:title"]')?.getAttribute('content') || doc.title || url;
  doc.querySelectorAll('script, style, noscript, iframe, nav, header, footer, aside, form, button, svg, [role=navigation], [aria-hidden=true], .ad, .ads, .advert, .cookie, .newsletter').forEach((e) => e.remove());
  // The part of the page with the most text in paragraphs is the article.
  const cands = Array.from(doc.querySelectorAll('article, main, [role=main], .post, .article, .content, #content, body'));
  const score = (e: Element) => Array.from(e.querySelectorAll('p')).reduce((a, p) => a + (p.textContent?.trim().length ?? 0), 0);
  const root = cands.sort((a, b) => score(b) - score(a))[0] ?? doc.body;
  const OK = new Set(['H1', 'H2', 'H3', 'H4', 'P', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'CODE', 'B', 'STRONG', 'I', 'EM', 'A', 'IMG', 'FIGURE', 'FIGCAPTION', 'TABLE', 'TR', 'TD', 'TH', 'TBODY', 'THEAD', 'BR', 'SUB', 'SUP']);
  const clean = (el: Element) => {
    for (const c of Array.from(el.children)) {
      clean(c);
      if (!OK.has(c.tagName)) { c.replaceWith(...Array.from(c.childNodes)); continue; }
      for (const a of Array.from(c.attributes)) {
        if (c.tagName === 'A' && a.name === 'href') { try { c.setAttribute('href', new URL(a.value, url).href); } catch { c.removeAttribute('href'); } continue; }
        if (c.tagName === 'IMG' && (a.name === 'src' || a.name === 'data-src')) { try { c.setAttribute('src', new URL(c.getAttribute('data-src') || a.value, url).href); } catch { c.remove(); } continue; }
        if (c.tagName === 'IMG' && a.name === 'alt') continue;
        c.removeAttribute(a.name);
      }
      if (c.tagName === 'A') { c.setAttribute('target', '_blank'); c.setAttribute('rel', 'noopener'); }
      if (c.tagName === 'IMG') c.setAttribute('loading', 'lazy');
    }
  };
  clean(root);
  return { title, html: root.innerHTML };
}

/** The floating window over the app: drag it by its bar, resize it from the corner, shrink it to a small bar. */
export default function FloatWin() {
  const f = useFloat();
  const box = useRef<HTMLDivElement>(null);
  const [reader, setReader] = useState<{ busy: boolean; title?: string; html?: string; err?: string } | null>(null);
  const [blank, setBlank] = useState(false);
  const src = f.src;
  useEffect(() => { setReader(null); setBlank(false); }, [src?.url]);
  // Web pages that do not let other apps show them stay blank: after a moment, offer the readable copy.
  useEffect(() => { if (src?.kind !== 'web') return; const t = setTimeout(() => setBlank(true), 3500); return () => clearTimeout(t); }, [src?.url, src?.kind]);
  const openReader = async () => {
    if (!src) return;
    setReader({ busy: true });
    try { const r = await readerHtml(src.url); setReader({ busy: false, ...r }); } catch (e) { setReader({ busy: false, err: e instanceof Error ? e.message : String(e) }); }
  };

  // Keep it on screen.
  /** Horizontal limits: the whole window (or the whole shrunk bar) stays on screen. */
  const xRange = (s: { w: number; min: boolean }) => { const shown = s.min ? Math.min(s.w, 280) : s.w; return [4, Math.max(4, innerWidth - shown - 4)] as const; };
  const clamp = () => {
    const s = getFloat();
    const w = Math.min(s.w, innerWidth - 8), h = Math.min(s.h, innerHeight - 60);
    const [lo, hi] = xRange({ w, min: s.min });
    const x = s.x < 0 && s.x === -1 ? hi - 8 : Math.min(Math.max(lo, s.x), hi);
    const y = Math.min(Math.max(4, s.y), innerHeight - 44);
    if (x !== s.x || y !== s.y || w !== s.w || h !== s.h) setFloat({ x, y, w, h });
  };
  useLayoutEffect(() => { if (src) clamp(); }, [src?.url, f.min]);
  useEffect(() => { addEventListener('resize', clamp); return () => removeEventListener('resize', clamp); }, []);

  const drag = useRef<{ mode: 'move' | 'size'; sx: number; sy: number; x: number; y: number; w: number; h: number } | null>(null);
  const start = (mode: 'move' | 'size') => (e: React.PointerEvent) => {
    if ((e.target as Element).closest('button') && mode === 'move') return;
    e.preventDefault(); e.stopPropagation();
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    const s = getFloat();
    drag.current = { mode, sx: e.clientX, sy: e.clientY, x: s.x, y: s.y, w: s.w, h: s.h };
    box.current?.classList.add('dragging');
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
    if (d.mode === 'move') { const [lo, hi] = xRange({ w: d.w, min: getFloat().min }); setFloat({ x: Math.min(Math.max(lo, d.x + dx), hi), y: Math.min(Math.max(0, d.y + dy), innerHeight - 40) }); }
    else setFloat({ w: Math.max(220, Math.min(innerWidth - d.x - 4, d.w + dx)), h: Math.max(140, Math.min(innerHeight - d.y - 4, d.h + dy)) });
  };
  const end = () => { drag.current = null; box.current?.classList.remove('dragging'); };

  if (!src) return null;
  const Icon = src.kind === 'web' ? Globe : PlayCircle;
  return (
    <div ref={box} className={f.min ? 'floatwin min' : 'floatwin'} style={{ left: f.x, top: f.y, width: f.min ? Math.min(f.w, 280) : f.w, height: f.min ? undefined : f.h }}
      onPointerDown={(e) => e.stopPropagation()}>
      <div className="fw-bar" onPointerDown={start('move')} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
        <Icon size={15} className="muted" />
        <span className="fw-title" title={src.title}>{reader?.title ?? src.title}</span>
        {src.kind === 'web' && <button className={reader ? 'on' : ''} onClick={() => (reader ? setReader(null) : void openReader())} title={$t("Versione da leggere")} aria-label={$t("Versione da leggere")}><BookOpenText size={16} /></button>}
        {src.kind !== 'file' && <button onClick={() => openExternal(src.url)} title={$t("Apri nel browser")} aria-label={$t("Apri nel browser")}><ExternalLink size={16} /></button>}
        <button onClick={() => { setFloat({ min: !f.min }); clamp(); }} title={f.min ? $t("Ingrandisci") : $t("Riduci")} aria-label={f.min ? $t("Ingrandisci la finestra") : $t("Riduci la finestra")}>{f.min ? <Maximize2 size={16} /> : <Minimize2 size={16} />}</button>
        <button onClick={() => { if (src.kind === 'file' && src.url.startsWith('blob:')) URL.revokeObjectURL(src.url); setFloat({ src: null }); }} title={$t("Chiudi")} aria-label={$t("Chiudi la finestra")}><X size={17} /></button>
      </div>
      <div className="fw-body" style={f.min ? { display: 'none' } : undefined}>
        {src.kind === 'video' && <iframe src={src.embed} title={src.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />}
        {src.kind === 'file' && (src.audio ? <audio src={src.url} controls autoPlay /> : <video src={src.url} controls autoPlay playsInline />)}
        {src.kind === 'web' && !reader && (
          <>
            <iframe src={src.url} title={src.title} sandbox="allow-scripts allow-same-origin allow-popups allow-forms" referrerPolicy="no-referrer" />
            {blank && <div className="fw-hint">{$t("Pagina vuota? Alcuni siti non si lasciano mostrare dentro altre app:")} <button className="text-btn" onClick={() => void openReader()}>{$t("versione da leggere")}</button><button className="fw-hint-x" onClick={() => setBlank(false)} aria-label={$t("Chiudi avviso")}><X size={14} /></button></div>}
          </>
        )}
        {src.kind === 'web' && reader && (
          <div className="fw-reader">
            {reader.busy ? <p className="muted">{$t("Preparo la versione da leggere…")}</p>
              : reader.err ? <p className="muted">{$t("Non riesco a leggere la pagina:")} {reader.err}. <button className="text-btn" onClick={() => openExternal(src.url)}>{$t("Apri nel browser")}</button></p>
              : <><h1>{reader.title}</h1><div dangerouslySetInnerHTML={{ __html: reader.html ?? '' }} /></>}
          </div>
        )}
      </div>
      {!f.min && <span className="fw-size" onPointerDown={start('size')} onPointerMove={move} onPointerUp={end} onPointerCancel={end} aria-label={$t("Ridimensiona")} title={$t("Trascina per ridimensionare")}><MoveDiagonal2 size={14} /></span>}
    </div>
  );
}
