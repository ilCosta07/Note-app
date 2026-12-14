// 1.9.05: the AI's answers written as Markdown (**grassetto**, "* punto", "## Titolo") shown formatted, without the
// asterisks and hashes: as safe HTML for the panels and the note, and as plain text for copying and reading aloud.

import { plainMath } from './plainmath';

type Line = { kind: 'h' | 'li' | 'ol' | 'p' | 'gap'; text: string; n?: string; depth?: number };

function lines(md: string): Line[] {
  // 1.9.07: «Ecco il riassunto:» before the real title is left out (the title came out twice).
  return plainMath(md).replace(/^\s*(ecco (qui )?(il|un|la) (riassunto|spiegazione|sintesi)[^\n]{0,60}:)\s*\n/i, '').replace(/\r/g, '').split('\n').map((raw): Line => {
    const l = raw.replace(/\s+$/, '');
    if (!l.trim()) return { kind: 'gap', text: '' };
    if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(l)) return { kind: 'gap', text: '' }; // --- or *** (a line between parts)
    let m = /^\s*#{1,6}\s+(.*)$/.exec(l);
    if (m) return { kind: 'h', text: m[1].replace(/\s*#+$/, '') };
    m = /^(\s*)[-*•+]\s+(.*)$/.exec(l);
    if (m) return { kind: 'li', text: m[2], depth: m[1].length >= 2 ? 1 : 0 };
    m = /^(\s*)(\d{1,3})[.)]\s+(.*)$/.exec(l);
    if (m) return { kind: 'ol', text: m[3], n: m[2], depth: m[1].length >= 2 ? 1 : 0 };
    // A whole line in bold ("**Punti principali:**") is a little title.
    m = /^\s*\*\*([^*]+?)\*\*:?\s*$/.exec(l);
    if (m) return { kind: 'h', text: m[1].replace(/:$/, '') };
    return { kind: 'p', text: l.trim() };
  });
}

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Bold, italic and `code` inside a line; asterisks left alone (e.g. "a * b") stay as they are. */
function inline(t: string, cite?: (n: number) => string | null) {
  let s = esc(t)
    .replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, '<b>$1</b>')
    .replace(/__(?=\S)(.+?)(?<=\S)__/g, '<b>$1</b>')
    .replace(/(^|[^*\w])\*(?=\S)([^*\n]+?)(?<=\S)\*(?![*\w])/g, '$1<i>$2</i>')
    .replace(/`([^`\n]+)`/g, '<code>$1</code>');
  // Bold left open by an answer cut short.
  s = s.replace(/\*\*(?=\S)([^*]+)$/, '<b>$1</b>');
  if (cite) s = s.replace(/\[(\d+)\]/g, (all, n) => cite(+n) ?? all);
  return s;
}

/** The answer as HTML (only b, i, code, h4, ul/ol/li, p and the given citation buttons): nothing from the text runs. */
export function aiHtml(md: string, cite?: (n: number) => string | null): string {
  const out: string[] = [];
  let list: 'ul' | 'ol' | null = null;
  const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const l of lines(md)) {
    if (l.kind === 'li' || l.kind === 'ol') {
      const want = l.kind === 'li' ? 'ul' : 'ol';
      if (list !== want) { close(); out.push(want === 'ol' && l.n && l.n !== '1' ? `<ol start="${+l.n}">` : `<${want}>`); list = want; }
      out.push(`<li${l.depth ? ' class="sub"' : ''}>${inline(l.text, cite)}</li>`);
      continue;
    }
    if (l.kind === 'gap') { close(); continue; }
    close();
    out.push(l.kind === 'h' ? `<h4>${inline(l.text, cite)}</h4>` : `<p>${inline(l.text, cite)}</p>`);
  }
  close();
  return out.join('');
}

/** The answer as plain text: "• " for points, titles on their own line, no asterisks or hashes. */
export function aiPlain(md: string): string {
  const strip = (t: string) => t.replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1').replace(/(^|[^*\w])\*(?=\S)([^*\n]+?)(?<=\S)\*(?![*\w])/g, '$1$2').replace(/`([^`\n]+)`/g, '$1').replace(/\*\*/g, '');
  const out: string[] = [];
  for (const l of lines(md)) {
    if (l.kind === 'gap') { if (out.length && out[out.length - 1] !== '') out.push(''); continue; }
    if (l.kind === 'h') { if (out.length && out[out.length - 1] !== '') out.push(''); out.push(strip(l.text)); continue; }
    if (l.kind === 'li') { out.push(`${l.depth ? '    ' : ''}• ${strip(l.text)}`); continue; }
    if (l.kind === 'ol') { out.push(`${l.depth ? '    ' : ''}${l.n}. ${strip(l.text)}`); continue; }
    out.push(strip(l.text));
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** For a text block of the note: the same formatting (bold, lists, titles) the note's editor keeps. */
export function aiNoteHtml(md: string): string {
  return aiHtml(md).replace(/<h4>(.*?)<\/h4>/g, '<p><b>$1</b></p>').replace(/<li class="sub">/g, '<li>').replace(/<code>(.*?)<\/code>/g, '$1').replace(/<ol start="\d+">/g, '<ol>');
}
