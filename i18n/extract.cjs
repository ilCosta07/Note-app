// Finds the user-visible Italian strings of the app (TypeScript compiler API).
// node i18n/extract.cjs [--apply]  → lists candidates, or wraps them in t() and writes i18n/catalog.json
const ts = require('typescript');
const fs = require('fs');
const path = require('path');
const APPLY = process.argv.includes('--apply');
const ROOT = path.join(__dirname, '..', 'src');
const SKIP_FILES = new Set(['i18n.ts', 'vite-env.d.ts', 'config.ts']);
const files = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (/\.(tsx?|)$/.test(f) && /\.tsx?$/.test(f) && !SKIP_FILES.has(f)) files.push(p); } })(ROOT);

const NON_UI_ATTR = /^(className|key|id|type|href|src|style|role|inputMode|autoComplete|accept|rel|target|name|htmlFor|viewBox|d|fill|stroke|strokeWidth|strokeLinecap|transform|data-.*|sandbox|allow|referrerPolicy|lang|dir|method|pattern|value|defaultValue|min|max|step|width|height|x|y|cx|cy|r|rx|points|fontFamily|textAnchor|preserveAspectRatio|xmlns|aria-hidden|autoCapitalize|autoCorrect|spellCheck|tabIndex|loading|draggable|enterKeyHint|capture|download|form|wrap|color|size)$/;
const UI_ATTR = /^(title|aria-label|placeholder|alt|label|hint|aria-description)$/;
const NON_UI_PROP = /^(id|kind|type|tool|mode|cls|icon|url|href|lang|font|css|pkg|file|key|sel|action|spen|value|color|bg|line|cursor|pos|group|fill|stroke|tag|mime|ext|format|paper|style|className|layer|target|test|ref|path|card|section|scheme|sticker|src|events|keys)$/;
const NON_UI_CALL = /^(localStorage\..*|sessionStorage\..*|.*querySelector(All)?|.*addEventListener|.*removeEventListener|dispatchEvent|.*getElementById|.*getElementsByTagName(NS)?|.*closest|.*matches|.*setAttribute|.*getAttribute|.*removeAttribute|.*hasAttribute|.*classList\..*|.*execCommand|.*queryCommandState|fetch|import|registerPlugin|.*createElement(NS)?|.*getContext|.*parseFromString|.*setItem|.*getItem|.*removeItem|.*startsWith|.*endsWith|.*split|.*replace|.*replaceAll|.*test|.*exec|.*match|.*indexOf|.*includes|.*padStart|.*toLocale.*|.*getPropertyValue|.*setProperty|console\..*|.*postMessage|.*from|.*file|.*storage\..*|.*download|.*upload|.*send|.*hljs\..*|.*registerLanguage|.*highlight|.*encodeURIComponent|.*btoa|.*atob|.*toBlob|.*toDataURL|.*decode|.*encode|.*where|.*equals|.*get|.*has|.*delete|.*set|.*table|.*on|.*Http\..*|.*getFile|.*addFile|.*embedFont|.*registerFontkit|.*drawSvgPath|.*join|.*shareFile|.*fileName|.*new URL|.*RegExp|.*Intl\..*|.*vibrate|.*json|.*text|.*Segmenter)$/;
const IT_WORDS = /\b(il|la|le|lo|gli|un|una|di|da|in|con|per|su|tra|non|che|e|è|o|del|della|dei|delle|al|alla|nel|nella|sul|sulla|tocca|scegli|nota|note|pagina|pagine|penna|foglio|cartella|testo|elimina|annulla|apri|chiudi|salva|cerca|nuova|nuovo|tutte|tutti|altre|altro)\b/i;

function textOf(n) { return n.text; }
const NEVER = new Set(['Calibri', 'Verdana', 'Trebuchet MS', 'Georgia', 'Palatino Linotype', 'Segoe Print', 'Courier New', 'PBKDF2', 'AES-GCM', 'Handwriting', 'ShareIn', 'span', 'url, pack', 'note-app:', 'file://', 'SHA-256', 'Inter', 'Lora']);
function looksUI(s, ctxUI, jsx = false) {
  if (!/[A-Za-zÀ-ÿ]/.test(s) || NEVER.has(s.trim())) return false;
  if (/^[a-z][a-z0-9]*$/.test(s) && !jsx) return false; // a lowercase single word in code is an identifier
  if (/_/.test(s) || (/^[a-z][\w.{}-]*:[\w{}.-]*$/.test(s) && !jsx) || /^\d{4}-\d\d/.test(s) || /^[\w-]+(,\s*[\w-]+)+$/.test(s)) return false; // keys, dates, column lists
  if (/[<>]/.test(s) || /(gradient|translate|scale|rotate|rgba?|var|url|calc)\(/.test(s) || /^\s*[\d.%{}\s-]*(px|mm)\b/.test(s) || /\b(sans-)?serif\b|solid /.test(s)) return false; // markup, CSS
  if (/(\d|\})(px|mm|%|deg|em|vh|vw)\b/.test(s) && !/[a-zà-ù]{3,}\s[a-zà-ù]{3,}/i.test(s.replace(/(px|mm|deg|em|vh|vw)/g, ''))) return false; // CSS values
  if (/^(https?:|data:|blob:|#|\.|\/|[a-z-]+:[a-z]|[\w-]+\.(js|css|png|svg|json|woff2?|pdf)$)/.test(s)) return false;
  if (/^[a-z][a-zA-Z0-9]*$/.test(s) && !ctxUI) return false; // identifiers
  if (/^[a-z0-9_-]+$/.test(s) && !ctxUI) return false;
  if (/^[\w-]+(\s[\w-]+)*$/.test(s) && /^[a-z]/.test(s) && !IT_WORDS.test(s) && !ctxUI) return false; // class lists
  if (/^(M|L|C|Q|Z|H|V)[\d .,-]/.test(s)) return false; // svg paths
  if (/^[\d\s.,%:()+\-*/×x]+$/.test(s)) return false;
  if (ctxUI) return true;
  return /[\sàèéìòùÀÈÉÌÒÙ’…?!:]/.test(s) || /^[A-ZÀ-Ú][a-zà-ù]+$/.test(s);
}

function calleeName(call) {
  const e = call.expression;
  return e.getText ? e.getText().replace(/\s+/g, '') : '';
}

const results = []; let catalog = {};
for (const file of files) {
  const src = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const edits = [];
  const visit = (node) => {
    let lit = null;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) lit = node;
    if (ts.isTemplateExpression(node)) lit = node;
    if (ts.isJsxText(node)) {
      const raw = node.getText();
      const t = raw.replace(/\s+/g, ' ').trim();
      if (t && /[A-Za-zÀ-ÿ]/.test(t) && looksUI(t, true, true)) {
        const lead = raw.match(/^\s*/)[0], tail = raw.match(/\s*$/)[0];
        const keepL = /\S/.test(raw) && /^\s*\n/.test(raw) ? '' : (lead ? ' ' : ''), keepR = /\n\s*$/.test(raw) ? '' : (tail ? ' ' : '');
        edits.push({ start: node.getStart(), end: node.getEnd(), text: `${keepL}{$t(${JSON.stringify(t)})}${keepR}`, key: t, file, kind: 'jsx' });
      }
      return;
    }
    if (lit) {
      const p = node.parent;
      // contexts that are never shown
      if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isExternalModuleReference(p) || ts.isLiteralTypeNode(p) || ts.isImportTypeNode?.(p)) return;
      if (ts.isPropertyAssignment(p) && p.name === node) return;
      if (ts.isElementAccessExpression(p) && p.argumentExpression === node) return;
      if (ts.isCaseClause(p)) return;
      if (ts.isBinaryExpression(p) && /^(===|!==|==|!=|in|instanceof)$/.test(p.operatorToken.getText())) return;
      if (ts.isTaggedTemplateExpression(p)) return;
      if (ts.isCallExpression(p) && calleeName(p) === '$t') return;
      let ctxUI = false;
      // JSX attribute
      if (ts.isJsxAttribute(p)) { const n = p.name.getText(); if (NON_UI_ATTR.test(n)) return; ctxUI = UI_ATTR.test(n); }
      if (ts.isJsxExpression(p) && ts.isJsxAttribute(p.parent)) { const n = p.parent.name.getText(); if (NON_UI_ATTR.test(n)) return; ctxUI = UI_ATTR.test(n); }
      if (ts.isPropertyAssignment(p)) { const n = p.name.getText().replace(/['"]/g, ''); if (NON_UI_PROP.test(n)) return; if (/^(label|title|hint|short|text|message|d|t|name|desc|description|placeholder|ok|cancel|tip|author)$/.test(n)) ctxUI = true; }
      // call arguments
      // Inside a call: shown (toast, dialogs, messages) or not (storage keys, selectors, events, crypto…).
      for (let a = p, depth = 0; a && depth < 4 && !ts.isStatement(a); a = a.parent, depth++) {
        if (!(ts.isCallExpression(a) || ts.isNewExpression(a))) continue;
        const c = (a.expression.getText() || '').replace(/\s+/g, '').replace(/<.*>$/s, '');
        if (/^(toast|notify|confirmAsk|ask|alert|setMsg|setBusy|setErr|setTest|setExporting|Error|setStatus|progress|setTextRes)$/.test(c.split('.').pop())) { ctxUI = true; break; }
        if (NON_UI_CALL.test(c) || /^(new)?(Event|CustomEvent|URL|RegExp|Blob|Date|Intl|Worker|FontFace|TextEncoder)$/.test(c) || /registerPlugin|digest|stores/.test(c)) return;
      }
      if (ts.isNewExpression(p) && /Error/.test(p.expression.getText())) ctxUI = true;
      if (ts.isThrowStatement(p)) ctxUI = true;
      // regex / keys in arrays of identifiers: [ 'a', 'b' ]
      const s = ts.isTemplateExpression(node) ? node.getText().slice(1, -1) : node.text;
      if (!file.endsWith('x') && !ctxUI) {
        const raw = ts.isTemplateExpression(node) ? node.getText() : s;
        if (!(/[àèéìòùÀÈÉÌÒÙ’…]/.test(raw) || (IT_WORDS.test(raw) && /\s/.test(raw)) || /^[A-ZÀ-Ú][a-zà-ù]+$/.test(raw) || /quotes\.ts$|guide\.ts$/.test(file))) return;
      }
      if (!looksUI(ts.isTemplateExpression(node) ? node.head.text + node.templateSpans.map((x, i) => '{' + i + '}' + x.literal.text).join('') : s, ctxUI)) return;
      if (ts.isTemplateExpression(node)) {
        // `Pagina ${n} di ${m}` → t('Pagina {0} di {1}', { 0: n, 1: m })
        let key = node.head.text; const args = [];
        node.templateSpans.forEach((sp, i) => { key += `{${i}}` + sp.literal.text; args.push(sp.expression.getText()); });
        if (!/[A-Za-zÀ-ÿ]{2}/.test(key.replace(/\{\d\}/g, ''))) return;
        edits.push({ start: node.getStart(), end: node.getEnd(), text: `$t(${JSON.stringify(key)}, [${args.join(', ')}])`, key, file, kind: 'tpl', ctxJsx: ts.isJsxAttribute(p) });
      } else {
        edits.push({ start: node.getStart(), end: node.getEnd(), text: `$t(${JSON.stringify(s)})`, key: s, file, kind: 'str', ctxJsx: ts.isJsxAttribute(p) });
      }
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  if (!edits.length) continue;
  for (const e of edits) { results.push(e); catalog[e.key] = (catalog[e.key] ?? 0) + 1; }
  if (APPLY) {
    let out = src;
    for (const e of edits.sort((a, b) => b.start - a.start)) {
      const repl = e.ctxJsx ? `{${e.text}}` : e.text;
      out = out.slice(0, e.start) + repl + out.slice(e.end);
    }
    if (!/import \{ \$t[ ,}]/.test(out)) {
      const rel = path.relative(path.dirname(file), path.join(ROOT, 'i18n')).replace(/\\/g, '/');
      const imp = `import { $t } from '${rel.startsWith('.') ? rel : './' + rel}';\n`;
      // after the first comment block / at top, after other imports
      const lastImp = [...out.matchAll(/^import [^;]+;\n/gm)].pop();
      out = lastImp ? out.slice(0, lastImp.index + lastImp[0].length) + imp + out.slice(lastImp.index + lastImp[0].length) : imp + out;
    }
    fs.writeFileSync(file, out);
  }
}
const keys = Object.keys(catalog);
fs.writeFileSync(path.join(__dirname, APPLY ? 'catalog.json' : 'candidates.json'), JSON.stringify(results.map((r) => ({ f: path.relative(ROOT, r.file), k: r.key, kind: r.kind })), null, 1));
console.log('files', new Set(results.map((r) => r.file)).size, 'occurrences', results.length, 'unique', keys.length, 'chars', keys.join('').length);
