// All texts to translate: the first argument of every $t("…") in the source, plus the language and region names.
// node i18n/keys.cjs → i18n/keys.json  (ordered list; translations are matched by text)
const ts = require('typescript');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', 'src');
const keys = new Map();
const add = (k, f) => { if (!keys.has(k)) keys.set(k, f); };
(function walk(d) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) { if (f !== 'lang') walk(p); continue; }
    if (!/\.tsx?$/.test(f)) continue;
    const sf = ts.createSourceFile(p, fs.readFileSync(p, 'utf8'), ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const visit = (n) => {
      if (ts.isCallExpression(n) && ['$t', '$tx'].includes(n.expression.getText()) && n.arguments[0] && (ts.isStringLiteral(n.arguments[0]) || ts.isNoSubstitutionTemplateLiteral(n.arguments[0]))) add(n.arguments[0].text, path.relative(ROOT, p));
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
})(ROOT);
// Language names (shown in the current language) and regions, from src/i18n.ts
const src = fs.readFileSync(path.join(ROOT, 'i18n.ts'), 'utf8');
for (const m of src.matchAll(/it: '([^']+)'/g)) add(m[1], 'i18n.ts');
for (const r of ['Europa', 'Asia e Medio Oriente', 'Americhe']) add(r, 'i18n.ts');
const list = [...keys.entries()].map(([k, f]) => ({ k, f }));
fs.writeFileSync(path.join(__dirname, 'keys.json'), JSON.stringify(list, null, 1));
console.log('keys', list.length, 'chars', list.reduce((a, x) => a + x.k.length, 0));
