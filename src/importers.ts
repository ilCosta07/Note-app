// Turning files and shared content into notes (used by the + menu, "Condividi → Note" and the widget).
import { Capacitor } from '@capacitor/core';
import { newInkBlock, newNote, uid, type Note, type NoteKind } from './db';
import { normalizeUrl } from './links';
import { $t } from './i18n';

const WHITE = { kind: 'blank' as const, spacing: 5, bg: '#ffffff', line: 'auto', margin: false };

/** A PDF becomes a note whose pages show the PDF, ready to write on; its text is kept for searching. */
export async function pdfNote(file: Blob, name: string, progress: (s: string) => void = () => {}): Promise<Note> {
  const { addFile, getPdf, pdfPageSizes } = await import('./files');
  const hash = await addFile(file, 'application/pdf');
  const doc = await getPdf(hash);
  if (!doc) throw new Error($t("il file non sembra un PDF valido"));
  const sizes = await pdfPageSizes(doc);
  const ptPerUnit = (210 / 800) * (72 / 25.4);
  const blk = newInkBlock(WHITE, 'custom', false, { w: Math.round((sizes[0].w / 72) * 25.4), h: Math.round((sizes[0].h / 72) * 25.4) });
  blk.pages = sizes.map((sz, i) => ({ id: uid(), strokes: [], bg: { file: hash, page: i + 1 }, w: sz.w / ptPerUnit, h: sz.h / ptPerUnit }));
  const { pdfText } = await import('./textrec');
  for (let i = 0; i < blk.pages.length; i++) { progress($t("Leggo il testo… {0}/{1}", [i + 1, blk.pages.length])); blk.pages[i].text = (await pdfText(hash, i + 1, blk.pages[i].w!).catch(() => '')).slice(0, 20000); }
  return { ...newNote(), title: name.replace(/\.pdf$/i, ''), blocks: [blk] };
}

/** A picture becomes a handwriting page with the picture on it. */
export async function imageNote(file: Blob, name: string): Promise<Note> {
  const { addFile } = await import('./files');
  const hash = await addFile(file, file.type || 'image/jpeg');
  const img = new Image(); img.src = URL.createObjectURL(file);
  // A damaged picture is not imported as a broken image.
  try { await img.decode(); } catch { throw new Error($t("L’immagine è danneggiata o in un formato che l’app non sa leggere.")); }
  const w = 720, h = img.naturalWidth ? (w * img.naturalHeight) / img.naturalWidth : 500;
  const blk = newInkBlock(WHITE, 'A4', false);
  blk.pages[0].items = [{ id: uid(), type: 'image', file: hash, x: 40, y: 40, w, h }];
  return { ...newNote(), title: name.replace(/\.[a-z0-9]+$/i, ''), blocks: [blk] };
}

/** Shared text: a web address becomes a link, anything else a text note. */
export function textNote(text: string, subject?: string): Note {
  const t = text.trim();
  const url = /^(https?:\/\/|www\.)\S+$/i.test(t) ? normalizeUrl(t) : null;
  const n = newNote();
  if (url) return { ...n, title: subject || new URL(url).hostname, blocks: [{ id: uid(), type: 'link', url, label: subject || url.replace(/^https?:\/\//, '') }] };
  return { ...n, title: subject ?? '', blocks: [{ id: uid(), type: 'text', text: t }] };
}

// ---- Android: shared to the app / widget buttons ----
import { ShareIn } from './sharein';

/** What a widget button asks for besides a new note: open a note, record at once, study, or just the app. */
export type WidgetAsk = { open: string } | { record: true } | { study: true } | { home: true };
let lastAsk: WidgetAsk | null = null;
/** The widget request that came with the last takeShared() (taken once). */
export const takeWidgetAsk = () => { const a = lastAsk; lastAsk = null; return a; };

/** A document opened with the app (PDF, e-book, Word, PowerPoint) as a new note; null for other files. */
export async function importFileNote(file: File): Promise<Note | null> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf') || file.type === 'application/pdf') return pdfNote(file, file.name);
  if (/\.(epub|mobi|azw3?|prc|fb2)$/.test(lower)) { const { ebookNote } = await import('./ebook'); return ebookNote(file, () => {}); }
  if (/\.(docx|pptx)$/.test(lower)) { const { importOffice } = await import('./officeimport'); return importOffice(file, () => {}); }
  return null;
}

let sharedFileName: string | null = null;
/** The file name when the last takeShared() was a file opened or shared (taken once), else null. */
export const takeSharedFile = () => { const f = sharedFileName; sharedFileName = null; return f; };

export async function takeShared(): Promise<Note | null> {
  sharedFileName = null;
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable('ShareIn')) return null;
  const { data } = await ShareIn.take();
  if (!data) return null;
  if (data.action === 'open' && data.id) { lastAsk = { open: data.id }; return null; }
  if (data.action === 'study') { lastAsk = { study: true }; return null; }
  if (data.action === 'home') { lastAsk = { home: true }; return null; }
  // "Registra": a new handwritten note, and the recording starts in it.
  if (data.action === 'record') { lastAsk = { record: true }; return newNote('ink'); }
  if (data.action) return newNote((data.action === 'ink' ? 'ink' : data.action === 'checklist' ? 'checklist' : 'text') as NoteKind);
  if (data.path) {
    const blob = await (await fetch(Capacitor.convertFileSrc('file://' + data.path))).blob();
    const name = data.name ?? 'condiviso';
    sharedFileName = name;
    if (data.mime === 'application/pdf' || /\.pdf$/i.test(name)) return pdfNote(blob, name);
    if (data.mime?.startsWith('image/')) return imageNote(blob, name);
    // Opened with "Apri con": e-books, Word and PowerPoint become notes like from "Importa file".
    const lower = name.toLowerCase();
    const ext = /\.[a-z0-9]+$/.test(lower) ? '' : data.mime === 'application/epub+zip' ? '.epub' : /presentation/.test(data.mime ?? '') ? '.pptx' : /wordprocessing/.test(data.mime ?? '') ? '.docx' : '';
    const n = await importFileNote(new File([blob], name + ext, { type: data.mime || blob.type })).catch(() => null);
    if (n) return n;
  }
  if (data.text) return textNote(data.text, data.subject);
  return null;
}
