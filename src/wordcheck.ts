// Words written in a hurry: the handwriting reader is unsure (its readings disagree), so the app suggests the
// word you probably meant. With a recording, what was being said when you wrote it decides; without one,
// the AI on the device (Gemma) picks the likeliest word from the rest of the sentence.
// Each suggestion becomes a small mark next to the word: tap it to correct the word or to ignore it.
import { strokeBox, type Stroke } from './ink';
import { groupLines, recognizeLines } from './textrec';
import type { Segment } from './transcribe';

export interface WordSuggestion { box: [number, number, number, number]; written: string; suggested: string; source: 'audio' | 'ia' }

/** Recordings of the open note with their text (set by the editor): recording id → sentences. */
let noteTexts: Record<string, Segment[]> = {};
export const setNoteTranscripts = (t: Record<string, Segment[]>) => { noteTexts = t; };
export const noteTranscripts = () => noteTexts;

export const getWordCheck = () => { try { return localStorage.getItem('wordCheck') === '1'; } catch { return false; } };
export const setWordCheck = (on: boolean) => { try { localStorage.setItem('wordCheck', on ? '1' : '0'); } catch { /* ignore */ } };

const norm = (w: string) => w.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]/gu, '');
/** Edit distance between two words (letters only, no accents), 0 = same. */
export function distance(a: string, b: string) {
  a = norm(a); b = norm(b);
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const similar = (a: string, b: string) => { const n = Math.max(norm(a).length, norm(b).length); return n > 0 && distance(a, b) / n <= 0.45; };

/** The strokes of a line split into words, by the wider gaps between them. */
function splitWords(line: Stroke[]): Stroke[][] {
  const items = line.map((s) => ({ s, b: strokeBox(s) })).sort((a, b) => a.b[0] - b.b[0]);
  const hs = items.map((i) => i.b[3] - i.b[1]).sort((a, b) => a - b);
  const xh = Math.max(4, (hs[hs.length >> 1] ?? 10) * 0.75);
  const words: Stroke[][] = [];
  let right = -Infinity;
  for (const it of items) {
    if (!words.length || it.b[0] - right > xh * 0.55) words.push([it.s]); else words[words.length - 1].push(it.s);
    right = Math.max(right, it.b[2]);
  }
  return words;
}

/** What was said around a moment of a recording (ms), as words. */
function wordsAround(segs: Segment[], t: number, before = 20000, after = 6000) {
  return segs.filter((s) => s.t1 >= t - before && s.t0 <= t + after).flatMap((s) => s.text.split(/\s+/)).filter((w) => norm(w).length > 1);
}

/**
 * Suggestions for the unsure words among these strokes. `transcripts`: recording id → its text with times.
 * `ask`: the AI (Gemma), given the sentence and the unsure readings, answers with the word meant (or '').
 */
export async function checkWords(strokes: Stroke[], transcripts: Record<string, Segment[]>, ask?: (sentence: string, options: string[]) => Promise<string>): Promise<WordSuggestion[]> {
  const out: WordSuggestion[] = [];
  const lines = groupLines(strokes);
  for (const line of lines) {
    let cands: string[];
    try { cands = (await recognizeLines(line))[0] ?? []; } catch { continue; }
    if (!cands.length) continue;
    const words = splitWords(line);
    const top = cands[0].split(/\s+/).filter(Boolean);
    if (top.length !== words.length) continue; // words and strokes do not match up: better say nothing
    const alts = cands.slice(1).map((c) => c.split(/\s+/).filter(Boolean)).filter((a) => a.length === top.length);
    for (let i = 0; i < top.length; i++) {
      const w = top[i];
      if (norm(w).length < 3 || /\d/.test(w)) continue;
      const options = [...new Set([w, ...alts.map((a) => a[i])])];
      if (options.length < 2) continue; // the reader is sure of this word
      const ws = words[i];
      const b = ws.map(strokeBox);
      const box: [number, number, number, number] = [Math.min(...b.map((x) => x[0])), Math.min(...b.map((x) => x[1])), Math.max(...b.map((x) => x[2])), Math.max(...b.map((x) => x[3]))];
      let suggested = '', source: WordSuggestion['source'] = 'ia';
      // 1) Written during a recording: the word said at that moment.
      const timed = ws.find((s) => s.rec && s.t !== undefined && transcripts[s.rec]);
      if (timed) {
        const said = wordsAround(transcripts[timed.rec!], timed.t!);
        let best = '', bestD = Infinity;
        for (const sw of said) for (const o of options) { if (!similar(sw, o)) continue; const d = distance(sw, o); if (d < bestD) { bestD = d; best = sw.replace(/[^\p{L}\p{N}'-]/gu, ''); } }
        if (best) { suggested = best; source = 'audio'; }
      }
      // 2) Otherwise the AI, from the sentence.
      if (!suggested && ask) {
        try { suggested = (await ask(top.join(' '), options)).trim().split(/\s+/)[0] ?? ''; } catch { suggested = ''; }
      }
      if (suggested && norm(suggested) !== norm(w)) out.push({ box, written: w, suggested, source });
    }
  }
  return out;
}

/** The AI question for one unsure word (Gemma on the device). */
export const wordPrompt = (sentence: string, options: string[]) =>
  `In questa frase scritta a mano una parola è stata letta in modi diversi.\nFrase letta: "${sentence}"\nLetture possibili della parola: ${options.map((o) => `"${o}"`).join(', ')}.\n` +
  'Rispondi solo con la parola che la persona voleva scrivere, corretta (anche diversa dalle letture se è evidente), senza altro testo.';
