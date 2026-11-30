// Summary of a transcribed lesson with Gemma on the device (Android app). The method and the prompts
// come from Registratore Lezioni's Summarizer (github.com/basoxxx/registratore-ai, used with the
// author's permission): notes for each part of the lesson, condensed if too many, then the final summary.
import { askGemma } from './gemma';
import { fmtTime } from './recorder';
import type { Segment } from './transcribe';

const SYSTEM = "Sei un assistente che prepara appunti universitari chiari, ordinati e fedeli, scritti interamente in italiano. " +
  "Riporti solo ciò che è effettivamente detto nel testo: se un'informazione non c'è, non la aggiungi e non la deduci.";
/** About 1700 tokens of transcript per part (Gemma's window is 4096). */
const PART_CHARS = 6000;
const REDUCE_CHARS = 8500;

interface Part { t0: number; t1: number; text: string }

function split(segs: Segment[]): Part[] {
  const parts: Part[] = [];
  let cur: Part | null = null;
  for (const s of segs) {
    if (cur && cur.text.length + s.text.length > PART_CHARS) { cur.t1 = s.t0; parts.push(cur); cur = null; }
    if (!cur) cur = { t0: s.t0, t1: s.t1, text: '' };
    cur.text += (cur.text ? ' ' : '') + s.text;
    cur.t1 = s.t1;
  }
  if (cur) parts.push(cur);
  return parts;
}

/** Sections with nothing in them ("Da fare: non ci sono esercizi…") go away. */
function cleanSections(md: string) {
  const secs = md.split(/^## /m).slice(1).map((x) => ('## ' + x).trim());
  if (!secs.length) return md.trim();
  const empty = /^[\s\-*•]*(non ci sono|non sono (stati )?(citat|menzionat|indicat)|nessun|non vengono|n\/?a\b)/i;
  return secs.filter((sec) => { const body = sec.split('\n').slice(1).join('\n').trim(); return body && !empty.test(body); }).join('\n\n');
}

export async function summarizeLesson(segs: Segment[], topic: string, onProgress?: (p: number) => void): Promise<string> {
  const parts = split(segs);
  if (!parts.length) throw new Error('empty');
  const steps = parts.length + 1;
  let done = 0;
  const ask = (prompt: string, maxTokens: number) => askGemma({ system: SYSTEM, prompt, maxTokens, temperature: 0.3 });
  const about = topic.trim() ? ` (${topic.trim()})` : '';
  const notes: { part: Part; title: string; body: string }[] = [];
  for (const [i, part] of parts.entries()) {
    const out = await ask(
      `Questa è una parte della trascrizione automatica di una lezione${about}. La trascrizione può contenere errori di riconoscimento: correggili solo se il significato è evidente.\n` +
      'Scrivi:\n- una prima riga nel formato TITOLO: <argomento di questa parte, massimo 8 parole>\n' +
      '- poi da 3 a 7 punti elenco (che iniziano con "- ") con concetti, definizioni, teoremi ed esempi spiegati.\n' +
      `Usa solo ciò che è detto nel testo.\n\nTRASCRIZIONE:\n${part.text}`, 380);
    onProgress?.(++done / steps);
    const title = /^\s*\**TITOLO\**\s*:\s*(.+)$/im.exec(out)?.[1]?.replace(/[*\s]+$/g, '').replace(/^[*\s]+/, '') || `Parte ${i + 1}`;
    const body = out.split('\n').filter((l) => !/^\s*\**TITOLO/i.test(l)).join('\n').trim();
    notes.push({ part, title, body });
  }
  let material = notes.map((n) => `### ${n.title}\n${n.body}`);
  while (material.length > 1 && material.join('\n\n').length > REDUCE_CHARS) {
    const next: string[] = [];
    for (let i = 0; i < material.length; i += 3) {
      const g = material.slice(i, i + 3);
      next.push(g.length === 1 ? g[0] : await ask(`Unisci questi appunti di una lezione in un elenco unico e più breve (al massimo 8 punti elenco), senza perdere definizioni e risultati importanti.\n\n${g.join('\n\n')}`, 380));
    }
    material = next;
  }
  const final = await ask(
    `Ecco gli appunti di una lezione${about}.\nScrivi il riassunto in Markdown con esattamente queste sezioni:\n` +
    '## In breve\n(3-5 frasi che spiegano di cosa tratta la lezione)\n' +
    '## Punti chiave\n(da 5 a 10 punti elenco)\n' +
    '## Concetti e definizioni\n(solo termini davvero definiti nella lezione, nel formato **termine**: spiegazione)\n' +
    '## Da fare\n(SOLO se il docente cita esplicitamente esercizi, compiti, scadenze o avvisi; altrimenti ometti del tutto questa sezione)\n' +
    `Usa solo informazioni presenti negli appunti. Scrivi tutto in italiano. Non aggiungere altro testo prima o dopo.\n\nAPPUNTI:\n${material.join('\n\n')}`, 900);
  onProgress?.(1);
  const outline = notes.map((n) => `- **${fmtTime(n.part.t0)}–${fmtTime(n.part.t1)}** · ${n.title}`).join('\n');
  return `${cleanSections(final)}\n\n## Scaletta della lezione\n${outline}\n`;
}
