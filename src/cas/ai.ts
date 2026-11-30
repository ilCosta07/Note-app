// Gemma's part of the solver: read an exercise (picture or words) into something the math engine
// understands, and explain the engine's exact result step by step. Gemma never does the arithmetic:
// the result always comes from SymPy, so it cannot be wrong because of the language model.
import { askGemma } from '../gemma';
import { currentLang } from '../i18n';
import type { CasRequest, CasResult } from '.';

const OPS = ['auto', 'simplify', 'factor', 'expand', 'diff', 'integrate', 'limit', 'series', 'study', 'plot', 'matrix', 'balance'] as const;

const SCHEMA = `Reply with one JSON object only, no other text:
{"op": "...", "input": "...", "text": "...", "var": "...", "a": "...", "b": "...", "point": "...", "order": 1, "what": "..."}
- "op": "auto" (solve an equation, inequality or system, or compute an expression), "simplify", "factor", "expand", "diff" (derivative), "integrate", "limit", "series" (Taylor series), "study" (analyse a function), "plot" (graph), "matrix", "balance" (chemical equation).
- "input": the math in plain calculator syntax: ^ for powers, implicit products allowed (2x), sqrt(x), |x| or abs(x), sin cos tan, ln for natural logarithm, log10, log_2(x), pi, e, oo for infinity; several equations or functions separated by ";"; a matrix as [[1, 2], [3, 4]]; a chemical equation as H2 + O2 -> H2O. Write only the mathematical object, without words like "solve" or "derive".
- "text": the exercise in one line, as it is written.
- Only when they apply: "var" (the variable), "a" and "b" (integral bounds), "point" (where the limit is taken, e.g. "0" or "oo"), "order" (order of the derivative or number of Taylor terms), "what" (for a matrix: "det", "inv", "rref" or "eig").`;

export interface ReadResult { op: CasRequest['op']; input: string; text?: string; var?: string; a?: string; b?: string; point?: string; order?: number; what?: string; setup?: string }

function parseJson(t: string): ReadResult | null {
  const m = t.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const o = JSON.parse(m[0]);
    if (typeof o.input !== 'string' || !o.input.trim()) return null;
    if (!OPS.includes(o.op)) o.op = 'auto';
    for (const k of ['var', 'a', 'b', 'point', 'what', 'text', 'setup']) if (o[k] != null) o[k] = String(o[k]);
    return o as ReadResult;
  } catch { return null; }
}

/** The exercise in a picture (base64 PNG) → what to compute. */
export async function readExercise(image: string): Promise<ReadResult | null> {
  const out = await askGemma({
    system: 'You read math, physics and chemistry exercises from pictures of handwritten or printed notes and rewrite them exactly for a computer algebra system.',
    prompt: `Read the exercise in the picture carefully, symbol by symbol (exponents, signs, fractions, brackets).\n${SCHEMA}`,
    image, temperature: 0, maxTokens: 400,
  });
  return parseJson(out);
}

/** A problem in words (any language) → the equations to solve, with a one-line set-up. */
export async function readWordProblem(text: string): Promise<ReadResult | null> {
  const out = await askGemma({
    system: 'You turn word problems (math, physics, chemistry) into equations for a computer algebra system. You do not solve them.',
    prompt: `Problem:\n${text}\n\nChoose letters for the unknowns and write the equations that model the problem.\n${SCHEMA}\nAlso add "setup": one short sentence in the language of the problem that says what each letter means.`,
    temperature: 0, maxTokens: 500,
  });
  return parseJson(out);
}

const langName = () => { try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(currentLang()) ?? 'Italian'; } catch { return 'Italian'; } };

/** Steps from the exercise to the engine's (correct) result, written while they are generated. */
export async function explain(req: CasRequest, res: CasResult, text: string | undefined, onText: (t: string) => void): Promise<string> {
  const lines = (res.lines ?? []).map((l) => (l.startsWith('@') ? l.replace(/^@(\w+)\|?/, '$1: ') : l)).join('\n');
  const steps = (res.steps ?? []).map(([k, t]) => `${k}: ${t}`).join('\n');
  const extra = [req.var && `variable ${req.var}`, req.a && req.b && `from ${req.a} to ${req.b}`, req.point && `at ${req.point}`, req.order && `order ${req.order}`].filter(Boolean).join(', ');
  return askGemma({
    system: `You are a patient teacher. Write in ${langName()}. The final result given to you was computed exactly by a computer algebra system and is correct: never change it or contradict it, and do not invent different numbers. Explain how to get there with short numbered steps, the way a good student writes them in a notebook. Write formulas in LaTeX between $...$, or $$...$$ on their own line. No introduction and no closing remarks.`,
    prompt: `Exercise: ${text || req.input}\nOperation: ${req.op}${extra ? ` (${extra})` : ''}\nInput: ${req.input}\nExact result (LaTeX):\n${lines}${steps ? `\nIntermediate results from the system:\n${steps}` : ''}\n\nExplain the steps that lead to this result.`,
    temperature: 0.2, maxTokens: 1200, onText,
  });
}
