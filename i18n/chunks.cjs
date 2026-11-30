// Splits the texts into numbered blocks (i18n/chunks/cNN.json) and builds the language files from the translations.
//   node i18n/chunks.cjs split   → new keys (not in any block yet) go into new blocks
//   node i18n/chunks.cjs show N  → prints block N as "index<TAB>text" (newlines shown as ⏎)
//   node i18n/chunks.cjs build   → src/lang/<code>.json from i18n/tr/<code>/cNN.txt ("index<TAB>translation");
//                                  run node i18n/keys.cjs first, so the order matches the texts in the code
//   node i18n/chunks.cjs status  → which blocks each language has
const fs = require('fs'), path = require('path');
const DIR = path.join(__dirname, 'chunks'), TR = path.join(__dirname, 'tr');
fs.mkdirSync(DIR, { recursive: true }); fs.mkdirSync(TR, { recursive: true });
const SIZE = 140;
const blocks = () => fs.readdirSync(DIR).filter((f) => /^c\d+\.json$/.test(f)).sort().map((f) => ({ id: f.slice(0, -5), keys: JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')) }));
const [cmd, arg] = process.argv.slice(2);
if (cmd === 'split') {
  const all = JSON.parse(fs.readFileSync(path.join(__dirname, 'keys.json'), 'utf8')).map((x) => x.k);
  const have = new Set(blocks().flatMap((b) => b.keys));
  const fresh = all.filter((k) => !have.has(k));
  let n = blocks().length;
  for (let i = 0; i < fresh.length; i += SIZE) fs.writeFileSync(path.join(DIR, `c${String(++n).padStart(2, '0')}.json`), JSON.stringify(fresh.slice(i, i + SIZE), null, 1));
  console.log('new keys', fresh.length, 'blocks', n);
} else if (cmd === 'show') {
  const b = blocks().find((x) => x.id === `c${String(arg).padStart(2, '0')}`);
  b.keys.forEach((k, i) => console.log(`${i}\t${k.replace(/\n/g, '⏎')}`));
} else if (cmd === 'build') {
  const bs = blocks();
  // Texts used by the app now (node i18n/keys.cjs); the language files follow this order.
  const ORDER = JSON.parse(fs.readFileSync(path.join(__dirname, 'keys.json'), 'utf8')).map((x) => x.k);
  fs.writeFileSync(path.join(__dirname, '..', 'src', 'lang-keys.json'), JSON.stringify(ORDER));
  for (const code of fs.readdirSync(TR)) {
    const out = {}; let n = 0, bad = [];
    for (const b of bs) {
      const f = path.join(TR, code, `${b.id}.txt`);
      if (!fs.existsSync(f)) continue;
      for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
        const m = /^(\d+)\t(.*)$/.exec(line);
        if (!m) { if (line.trim()) bad.push(`${b.id}: ${line.slice(0, 40)}`); continue; }
        const key = b.keys[+m[1]];
        if (key === undefined) { bad.push(`${b.id}: index ${m[1]}`); continue; }
        // Spaces at the start / end are taken from the Italian text (they join pieces of sentences).
        out[key] = key.match(/^\s*/)[0] + m[2].replace(/⏎/g, '\n').trim() + key.match(/\s*$/)[0]; n++;
      }
    }
    // Compact file: only the translations, in the order of src/lang-keys.json (the Italian texts are stored once there).
    fs.writeFileSync(path.join(__dirname, '..', 'src', 'lang', `${code}.json`), JSON.stringify(ORDER.map((k) => out[k] ?? 0)));
    console.log(code, n, bad.length ? 'BAD ' + bad.slice(0, 5).join(' | ') : '');
  }
} else if (cmd === 'status') {
  const bs = blocks();
  for (const code of fs.readdirSync(TR).sort()) console.log(code.padEnd(8), bs.map((b) => (fs.existsSync(path.join(TR, code, `${b.id}.txt`)) ? '█' : '·')).join(''));
}
