// 1.9.08: typed blocks (text, checklist, table, code…) between the pages of a handwritten note or of a PDF.
//
// The block stays in the note's list like every other block, and only remembers after which page it goes (`at`).
// So search, backup, sync and the older versions of the app keep finding it: at worst they show it under the pages.
import type { Block, InkBlock } from './db';

/** Where a block sits: the handwritten block and the page it comes after ('' = before the first page). */
export interface Between { ink: string; page: string }

const inkOf = (blocks: Block[], id: string) => blocks.find((b): b is InkBlock => b.type === 'ink' && b.id === id);
/** The block's place, if its page is still there; null = it is drawn in the note's own order. */
export function placeBetween(blocks: Block[], b: Block): Between | null {
  if (!b.at || b.type === 'ink') return null;
  const ink = inkOf(blocks, b.at.ink);
  return ink?.pages?.length && (b.at.page === '' || ink.pages.some((p) => p.id === b.at!.page)) ? b.at : null;
}
/** The blocks to draw after a page ('' = before the first), in order. */
export const blocksAt = (blocks: Block[], ink: string, page: string) =>
  blocks.filter((b) => { const p = placeBetween(blocks, b); return !!p && p.ink === ink && p.page === page; });

/** After a change of the pages: blocks whose page was deleted go after the page that came before it. */
export function keepPlaces(old: Block[], now: Block[]): Block[] {
  if (old === now || !now.some((b) => b.at)) return now;
  let changed = false;
  const out = now.map((b) => {
    if (!b.at || placeBetween(now, b)) return b;
    const was = inkOf(old, b.at.ink), is = inkOf(now, b.at.ink);
    if (!was || !is) return b;
    let i = was.pages.findIndex((p) => p.id === b.at!.page);
    if (i < 0) return b;
    while (i >= 0 && !is.pages.some((p) => p.id === was.pages[i].id)) i--;
    changed = true;
    return { ...b, at: { ink: is.id, page: i < 0 ? '' : was.pages[i].id } };
  });
  return changed ? out : now;
}

const strip = (b: Block): Block => { const { at: _at, ...rest } = b; return rest as Block; };
/** Puts a block in the gap after a page, as the last (or the first) of the blocks already there; null = under the pages. */
export function putAt(blocks: Block[], id: string, at: Between | null, first = false): Block[] {
  const b = blocks.find((x) => x.id === id);
  if (!b || b.type === 'ink') return blocks;
  const rest = blocks.filter((x) => x.id !== id);
  if (!at) return [...rest, strip(b)];
  const nb = { ...b, at };
  const there = blocksAt(rest, at.ink, at.page);
  if (!there.length) return [...rest, nb];
  const i = rest.indexOf(first ? there[0] : there[there.length - 1]) + (first ? 0 : 1);
  return [...rest.slice(0, i), nb, ...rest.slice(i)];
}

/** Where a block goes when moved up (-1) or down (1): past its neighbour in the same gap, or to the next gap.
 *  From under the pages it enters above the last page. Null: it cannot go further. */
export function step(blocks: Block[], id: string, dir: -1 | 1): Block[] | null {
  const b = blocks.find((x) => x.id === id);
  if (!b) return null;
  const at = placeBetween(blocks, b);
  if (!at) {
    if (dir > 0) return null;
    // The handwritten block above it.
    const ink = blocks.slice(0, blocks.indexOf(b)).reverse().find((x): x is InkBlock => x.type === 'ink');
    if (!ink?.pages?.length) return null;
    return putAt(blocks, id, { ink: ink.id, page: ink.pages[ink.pages.length - 2]?.id ?? '' });
  }
  const same = blocksAt(blocks, at.ink, at.page), i = same.indexOf(b), other = same[i + dir];
  if (other) return blocks.map((x) => (x === b ? other : x === other ? b : x));
  const gaps = ['', ...inkOf(blocks, at.ink)!.pages.map((p) => p.id)], g = gaps[gaps.indexOf(at.page) + dir];
  return g === undefined ? null : putAt(blocks, id, { ink: at.ink, page: g }, dir > 0);
}

/** The note in reading order for the exports: a handwritten block is cut where typed blocks come between its pages.
 *  `from` = how many pages of that block come before the piece. */
export function readingOrder(blocks: Block[]): { b: Block; from: number }[] {
  const out: { b: Block; from: number }[] = [];
  for (const b of blocks) {
    if (placeBetween(blocks, b)) continue;
    if (b.type !== 'ink' || !blocks.some((x) => x.at?.ink === b.id)) { out.push({ b, from: 0 }); continue; }
    const add = (page: string) => { for (const x of blocksAt(blocks, b.id, page)) out.push({ b: x, from: 0 }); };
    add('');
    let start = 0;
    b.pages.forEach((p, i) => {
      if (i < b.pages.length - 1 && !blocksAt(blocks, b.id, p.id).length) return;
      // (The recordings go with the first piece only.)
      out.push({ b: { ...b, pages: b.pages.slice(start, i + 1), ...(start ? { audio: undefined } : {}) }, from: start });
      start = i + 1;
      add(p.id);
    });
  }
  return out;
}
