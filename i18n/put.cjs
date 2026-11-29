// Writes translations given on stdin into i18n/tr/<code>/cNN.txt.
//   node i18n/put.cjs <code> < text      (text: a line "@@cNN" before the lines "index<TAB>translation" of each block)
const fs = require('fs'), path = require('path');
const code = process.argv[2];
const dir = path.join(__dirname, 'tr', code);
fs.mkdirSync(dir, { recursive: true });
let cur = null; const out = {};
for (const line of fs.readFileSync(0, 'utf8').split('\n')) {
  const h = /^@@(c\d\d)\s*$/.exec(line);
  if (h) { cur = h[1]; out[cur] = []; continue; }
  if (cur && line.trim()) out[cur].push(line);
}
for (const [b, lines] of Object.entries(out)) { fs.writeFileSync(path.join(dir, `${b}.txt`), lines.join('\n') + '\n'); console.log(code, b, lines.length); }
