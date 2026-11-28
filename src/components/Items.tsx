import { useEffect, useState } from 'react';
import type { PageItem } from '../db';
import { getFile } from '../files';
import { stickerSrc } from '../stickers';
import { LinkChip } from './LinkChip';

const urls = new Map<string, string>();
/** Object URL of a stored file (images placed on pages). */
export function useFileUrl(hash?: string) {
  const [url, setUrl] = useState(hash ? urls.get(hash) ?? '' : '');
  useEffect(() => {
    if (!hash || urls.has(hash)) { if (hash) setUrl(urls.get(hash)!); return; }
    let alive = true;
    getFile(hash).then((b) => { if (b && alive) { const u = URL.createObjectURL(b); urls.set(hash, u); setUrl(u); } });
    return () => { alive = false; };
  }, [hash]);
  return url;
}

export const STICKY_COLORS = ['#fff3a3', '#ffd6e0', '#cdeffd', '#d4f5d0', '#ffe2c2', '#e6dcff'];

/** Sticky notes, images and stickers on a page. Ink is drawn above them, so they can be annotated. */
export default function Items({ items, scale }: { items: PageItem[]; scale: number }) {
  return (
    <div className="page-items">
      {items.map((it) => <Item key={it.id} it={it} scale={scale} />)}
    </div>
  );
}

function Item({ it, scale }: { it: PageItem; scale: number }) {
  const url = useFileUrl(it.type === 'image' ? it.file : undefined);
  const style: React.CSSProperties = {
    left: it.x * scale, top: it.y * scale, width: it.w * scale, height: it.h * scale,
    transform: it.rot ? `rotate(${it.rot}deg)` : undefined,
  };
  if (it.type === 'link') {
    return <div className="item link-item" style={{ ...style, height: 'auto', fontSize: Math.max(11, 13 * scale) }}><LinkChip compact label={it.text ?? 'Collegamento'} url={it.url} target={it.target} /></div>;
  }
  if (it.type === 'sticky') {
    return (
      <div className="item sticky" style={{ ...style, background: it.color ?? STICKY_COLORS[0], fontSize: 13 * scale }}>
        {it.text || <span className="sticky-empty">Post-it</span>}
      </div>
    );
  }
  const src = it.type === 'sticker' ? stickerSrc(it.sticker) : url;
  return src ? <img className="item" style={style} src={src} alt="" draggable={false} /> : <div className="item loading" style={style} />;
}
