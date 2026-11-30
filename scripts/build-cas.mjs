// Builds public/cas/sympy-pyc.zip: SymPy + mpmath compiled for the bundled Pyodide (much faster start).
// Usage: pip download --no-deps --only-binary=:all: sympy mpmath -d /tmp/wheels && node scripts/build-cas.mjs /tmp/wheels
// Run it again after changing the pyodide version in package.json (the compiled files depend on its Python).
import { loadPyodide } from 'pyodide';
import fs from 'fs';
import path from 'path';
const wheels = process.argv[2];
if (!wheels) { console.error('usage: node scripts/build-cas.mjs <folder with sympy and mpmath wheels>'); process.exit(1); }
const py = await loadPyodide({ indexURL: path.resolve('node_modules/pyodide') + '/' });
for (const w of fs.readdirSync(wheels).filter((f) => f.endsWith('.whl'))) py.unpackArchive(new Uint8Array(fs.readFileSync(path.join(wheels, w))), 'wheel');
py.runPython(`
import sys, compileall, os, shutil, zipfile, io, importlib.util
sp = os.path.dirname(os.path.dirname(importlib.util.find_spec('sympy').origin))
for pkg in ('sympy', 'mpmath'):
    compileall.compile_dir(os.path.join(sp, pkg), legacy=True, quiet=1, optimize=2)
    for root, dirs, files in os.walk(os.path.join(sp, pkg)):
        for f in files:
            if f.endswith('.py'): os.remove(os.path.join(root, f))
        for d in list(dirs):
            if d in ('__pycache__', 'tests'): shutil.rmtree(os.path.join(root, d)); dirs.remove(d)
# Parts of SymPy the calculator never uses (about 1 MB less). Physics, vector, categories and codegen stay:
# SymPy's own solvers and printers import pieces of them.
for d in ('stats', 'crypto', 'diffgeom', 'liealgebras', 'unify', 'sandbox', 'benchmarks', 'parsing/latex', 'parsing/autolev',
          'parsing/fortran', 'parsing/c', 'physics/quantum', 'physics/mechanics', 'physics/biomechanics',
          'physics/continuum_mechanics', 'physics/control', 'physics/optics', 'physics/hep', 'physics/vector'):
    shutil.rmtree(os.path.join(sp, 'sympy', d), ignore_errors=True)
for f in ('parsing/maxima.pyc', 'parsing/mathematica.pyc', 'parsing/sym_expr.pyc'):
    if os.path.exists(os.path.join(sp, 'sympy', f)): os.remove(os.path.join(sp, 'sympy', f))
buf = io.BytesIO()
with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for pkg in ('sympy', 'mpmath'):
        for root, dirs, files in os.walk(os.path.join(sp, pkg)):
            for f in files:
                full = os.path.join(root, f); z.write(full, os.path.relpath(full, sp))
open('/tmp/cas.zip', 'wb').write(buf.getvalue())
`);
fs.writeFileSync('public/cas/sympy-pyc.zip', py.FS.readFile('/tmp/cas.zip'));
console.log('public/cas/sympy-pyc.zip written');
