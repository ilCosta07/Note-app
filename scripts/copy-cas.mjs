// Copies the Python runtime (Pyodide) next to the app, so the math engine works offline.
// The precompiled SymPy archive (public/cas/sympy-pyc.zip) is made by scripts/build-cas.mjs.
import fs from 'fs';
import path from 'path';
const src = path.resolve('node_modules/pyodide');
const out = path.resolve('public/cas/py');
fs.mkdirSync(out, { recursive: true });
for (const f of ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']) fs.copyFileSync(path.join(src, f), path.join(out, f));
console.log('Pyodide copied to public/cas/py');
