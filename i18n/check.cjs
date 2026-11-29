// Automatic checks on the translations (i18n/tr/<code>/cNN.txt against i18n/chunks/cNN.json).
//   node i18n/check.cjs            → all languages
//   node i18n/check.cjs de fr      → only these
// Checks: missing / unknown lines, {n} placeholders, plural forms valid for the language,
// ⏎ line breaks, “⋯” and arrows kept, text left in Italian, wrong alphabet, very long texts.
const fs = require('fs'), path = require('path');
const DIR = path.join(__dirname, 'chunks'), TR = path.join(__dirname, 'tr');
// Keys that are no longer used in the code (sentence pieces replaced by whole sentences).
const OBSOLETE = { c02: [13, 14, 15, 16, 18, 36, 46, 112, 113, 114, 116, 117, 132], c03: [35, 44, 47, 48, 49, 51, 100], c06: [48, 49, 50, 51, 52, 53, 54, 55, 124], c07: [44, 50, 62, 76, 77], c10: [1, 5, 7, 9, 10] };
// Findings checked by hand and correct as they are (language:block#index).
const OK = new Set(['es:c03#116', 'es:c03#117', 'es-419:c03#116', 'es-419:c03#117', 'mt:c03#135', 'be:c06#41', 'uk:c06#41', 'es:c09#57', 'es-419:c09#57', 'pt:c09#57', 'pt-BR:c09#57', 'pl:c09#57']);
const RTL = ['ar', 'fa', 'he', 'ur'];
// Alphabet expected for the letters of each language (Latin words such as PDF, Word, S Pen are allowed anyway).
const SCRIPT = {
  ru: /\p{Script=Cyrillic}/u, uk: /\p{Script=Cyrillic}/u, be: /\p{Script=Cyrillic}/u, bg: /\p{Script=Cyrillic}/u, mk: /\p{Script=Cyrillic}/u, sr: /\p{Script=Cyrillic}/u,
  el: /\p{Script=Greek}/u, ar: /\p{Script=Arabic}/u, fa: /\p{Script=Arabic}/u, ur: /\p{Script=Arabic}/u, he: /\p{Script=Hebrew}/u,
  hi: /\p{Script=Devanagari}/u, bn: /\p{Script=Bengali}/u, ta: /\p{Script=Tamil}/u, th: /\p{Script=Thai}/u,
  ja: /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u, ko: /\p{Script=Hangul}/u, 'zh-Hans': /\p{Script=Han}/u, 'zh-Hant': /\p{Script=Han}/u,
};
// Latin words that may stay as they are in any language.
const KEEP = new Set(('PDF Word PowerPoint EPUB Kindle MOBI AZW AZW3 PRC FB2 HTML Markdown S Pen Android Windows iOS PC Note Supabase SQL Editor Run Project Settings API publishable ' +
  'YouTube Vimeo Dailymotion Wikipedia McKinsey Cornell Letter Legal Executive Tabloid A6 A5 A4 A3 B5 B4 Enter Backspace Invio Cancella OK PIN URL QR ID JSON ZIP CSV DRM MB KB GB ' +
  'Pomodoro Google Microsoft Apple Chrome Edge Firefox Safari Gmail Dropbox OneDrive GitHub www http https mm cm px pt x y DOCX PPTX TXT PNG JPG JPEG SVG WebP GIF ' +
  'extra docx email Samsung Air command Publishable publishable supabase.com xxxx.supabase.co bhasha jezik mozhi phasa zaban e-book Pen Lorem ipsum OpenDyslexic Atkinson Hyperlegible Noto Sans Serif Mono Inter Roboto Courier Times Arial Georgia Helvetica Comic').split(/\s+/));
const blocks = fs.readdirSync(DIR).filter((f) => /^c\d+\.json$/.test(f)).sort().map((f) => ({ id: f.slice(0, -5), keys: JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')) }));
const ph = (s) => (s.match(/\{\d\}/g) || []).sort().join('');
const isPlural = (s) => /^(zero|one|two|few|many|other):/.test(s) && s.includes('|');
const parts = (s) => Object.fromEntries(s.split('|').map((p) => { const m = /^(zero|one|two|few|many|other):([\s\S]*)$/.exec(p); return m ? [m[1], m[2]] : ['?', p]; }));
const langs = process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync(TR).sort();
let total = 0;
for (const code of langs) {
  const out = [];
  const cats = new Intl.PluralRules(code === 'fil' ? 'fil' : code).resolvedOptions().pluralCategories;
  for (const b of blocks) {
    const f = path.join(TR, code, `${b.id}.txt`);
    if (!fs.existsSync(f)) { out.push(`${b.id}: missing block`); continue; }
    const seen = new Map();
    for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      const m = /^(\d+)\t(.*)$/.exec(line);
      if (!m) { out.push(`${b.id}: bad line “${line.slice(0, 40)}”`); continue; }
      if (seen.has(+m[1])) out.push(`${b.id}#${m[1]}: twice`);
      seen.set(+m[1], m[2]);
    }
    const obs = OBSOLETE[b.id] || [];
    b.keys.forEach((key, i) => {
      if (obs.includes(i)) return;
      const tr = seen.get(i);
      const at = `${b.id}#${i}`;
      if (OK.has(`${code}:${at}`)) return;
      if (tr === undefined) { out.push(`${at}: missing`); return; }
      const t = tr.trim(), k = key.replace(/\n/g, '⏎').trim();
      if (!t) { out.push(`${at}: empty`); return; }
      // Plural forms
      if (isPlural(k)) {
        if (!isPlural(t)) { if (ph(k) && !ph(t)) out.push(`${at}: plural without {0}`); }
        else {
          const p = parts(t);
          if (!('other' in p)) out.push(`${at}: plural without “other”`);
          for (const c of Object.keys(p)) if (c === '?' || !cats.includes(c)) out.push(`${at}: plural form “${c}” not used in ${code}`);
          for (const [c, v] of Object.entries(p)) if (c !== 'one' && c !== 'zero' && c !== 'two' && ph(k) && !v.includes('{0}')) out.push(`${at}: “${c}” without {0}`);
        }
      } else if (isPlural(t)) {
        for (const c of Object.keys(parts(t))) if (!cats.includes(c)) out.push(`${at}: plural form “${c}” not used in ${code}`);
      } else if (ph(k) !== ph(t)) out.push(`${at}: placeholders ${ph(k) || '-'} → ${ph(t) || '-'}`);
      if (isPlural(t) && !isPlural(k)) {
        const p = parts(t);
        if (!('other' in p)) out.push(`${at}: plural without “other”`);
        for (const v of Object.values(p)) for (const x of ph(k).match(/\{\d\}/g) || []) if (x !== '{0}' && !v.includes(x)) out.push(`${at}: plural part without ${x}`);
      }
      // Line breaks and symbols
      if ((k.match(/⏎/g) || []).length !== (t.match(/⏎/g) || []).length) out.push(`${at}: line breaks ⏎ differ`);
      if (k.includes('⋯') && !t.includes('⋯')) out.push(`${at}: “⋯” lost`);
      const arrows = (s) => (s.match(/[→←]/g) || []).length;
      if (arrows(k) !== arrows(t)) out.push(`${at}: arrows ${arrows(k)} → ${arrows(t)}`);
      if (RTL.includes(code) && t.includes('→')) out.push(`${at}: “→” in a right-to-left language (use “←”)`);
      if (!RTL.includes(code) && t.includes('←') && !k.includes('←')) out.push(`${at}: “←” in a left-to-right language`);
      // Left in Italian
      const words = (s) => s.replace(/\{\d\}/g, ' ').match(/\p{L}{3,}/gu) || [];
      const kw = words(k);
      const names = kw.every((w) => KEEP.has(w) || /^\p{Lu}/u.test(w)); // proper names (Python, Visual Basic…) stay as they are
      if (code !== 'it' && kw.length >= 2 && t === k && !names) out.push(`${at}: same as Italian`);
      // Alphabet
      const re = SCRIPT[code];
      if (re) {
        const latin = (t.replace(/\{\d\}/g, '').replace(/(^|\|)(zero|one|two|few|many|other):/g, '$1').match(/[A-Za-zÀ-ɏ][A-Za-zÀ-ɏ'’.-]*/g) || []).filter((w) => !KEEP.has(w.replace(/[.’'-]+$/, '')) && !KEEP.has(w.replace(/-.*$/, '')) && !k.includes(w) && !/^[A-Z0-9.-]+$/.test(w));
        if (latin.length) out.push(`${at}: Latin letters “${latin.slice(0, 4).join(' ')}”`);
        if (/\p{L}/u.test(t) && !re.test(t) && kw.length && !names) out.push(`${at}: no ${code} letters`);
      }
      if (['ru', 'uk', 'be', 'bg', 'mk', 'sr'].includes(code) && /[a-z][а-яё]|[а-яё][a-z]/i.test(t)) out.push(`${at}: Latin and Cyrillic mixed in one word`);
      // Much longer than the Italian (risk of overflowing short buttons / labels)
      if (k.length <= 20 && !isPlural(t) && t.length > k.length * 2.6 + 6 && !['ja', 'ko', 'zh-Hans', 'zh-Hant'].includes(code)) out.push(`${at}: long (${k.length} → ${t.length}) “${t}”`);
      // Spaces before punctuation / doubled
      if (/ {2,}/.test(t)) out.push(`${at}: double space`);
      if (code !== 'fr' && / [,.;:!?](\s|$)/.test(t.replace(/ [:?!](?=\s|$)/g, (x) => (k.includes(x) ? '' : x)))) out.push(`${at}: space before punctuation`);
    });
    for (const i of seen.keys()) if (i >= b.keys.length) out.push(`${b.id}#${i}: index outside the block`);
  }
  if (out.length) { console.log(`\n== ${code} (${out.length})`); out.forEach((x) => console.log('  ' + x)); }
  total += out.length;
}
console.log(`\n${total} findings`);
