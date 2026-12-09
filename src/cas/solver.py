# Math engine of the notes app: exact computer algebra with SymPy, run locally in Pyodide.
# One entry point, run(request_json) -> response_json. Everything the user typed is parsed here,
# so the preview ("I understood: ...") and the result always agree.
import json, re, math
from sympy import (
    Symbol, symbols, S, E, I, pi, oo, zoo, nan, Eq, Ne, Lt, Le, Gt, Ge, Rel, Matrix, Abs, sqrt, root, exp, log,
    sin, cos, tan, cot, sec, csc, asin, acos, atan, acot, sinh, cosh, tanh, asinh, acosh, atanh, factorial, binomial,
    floor, ceiling, sign, gcd, lcm, re as re_part, im as im_part, conjugate, arg, Integral, Derivative, Limit, Sum, Product,
    latex, simplify, factor, expand, cancel, apart, together, trigsimp, nsimplify, diff, integrate, limit, series,
    solveset, linsolve, nonlinsolve, solve, reduce_inequalities, FiniteSet, Interval, Union, EmptySet, ConditionSet,
    ImageSet, Complement, Intersection, Reals, Complexes, N, Poly, degree, discriminant, roots, summation, dsolve, Function,
    lambdify, sympify, Tuple, Piecewise, Rational, Float, Add, Mul, Mod, UnevaluatedExpr,
)
from sympy.calculus.util import continuous_domain
from sympy.parsing.sympy_parser import (
    parse_expr, standard_transformations, implicit_multiplication_application, convert_xor, function_exponentiation,
)
from sympy.core.relational import Relational

TRANSFORMS = standard_transformations + (implicit_multiplication_application, convert_xor, function_exponentiation)

# Names people write (also in Italian and other languages) -> SymPy.
NAMES = {
    'sen': sin, 'sin': sin, 'cos': cos, 'tg': tan, 'tan': tan, 'cotg': cot, 'ctg': cot, 'cot': cot, 'sec': sec, 'csc': csc, 'cosec': csc,
    'arcsen': asin, 'arcsin': asin, 'asin': asin, 'arccos': acos, 'acos': acos, 'arctg': atan, 'arctan': atan, 'atan': atan,
    'arccotg': acot, 'arccot': acot, 'acot': acot, 'senh': sinh, 'sinh': sinh, 'cosh': cosh, 'tgh': tanh, 'tanh': tanh,
    'settsenh': asinh, 'asinh': asinh, 'arcsinh': asinh, 'acosh': acosh, 'arccosh': acosh, 'atanh': atanh, 'arctanh': atanh,
    'ln': log, 'log': log, 'exp': exp, 'sqrt': sqrt, 'radq': sqrt, 'root': root, 'abs': Abs, 'Abs': Abs,
    'fact': factorial, 'factorial': factorial, 'binom': binomial, 'binomial': binomial, 'floor': floor, 'ceil': ceiling, 'sgn': sign, 'sign': sign,
    'Mod': Mod, 'mcd': gcd, 'gcd': gcd, 'mcm': lcm, 'lcm': lcm, 'Re': re_part, 'Im': im_part, 'conj': conjugate, 'arg': arg,
    'pi': pi, 'e': E, 'E': E, 'I': I, 'oo': oo, 'inf': oo, 'infinito': oo, 'Matrix': Matrix,
    'log10': lambda v: log(v, 10), 'log2': lambda v: log(v, 2), 'logb': lambda b, v: log(v, b),
}
SINGLE = {k: Symbol(k) for k in 'abcdfghjklmnpqrstuvwxyzABCDFGHJKLMNOPQRSTUVWXYZ'}
SINGLE.update({'alpha': Symbol('alpha'), 'beta': Symbol('beta'), 'gamma': Symbol('gamma'), 'theta': Symbol('theta'), 'lambda_': Symbol('lambda'), 'mu': Symbol('mu'), 'omega': Symbol('omega'), 'phi': Symbol('phi')})

UNICODE = [
    ('−', '-'), ('–', '-'), ('×', '*'), ('·', '*'), ('⋅', '*'), ('÷', '/'), ('：', '/'), ('π', 'pi'), ('∞', 'oo'), ('√', 'sqrt'), ('∛', 'cbrt'),
    ('²', '^2'), ('³', '^3'), ('⁴', '^4'), ('¹', '^1'), ('⁰', '^0'), ('≤', '<='), ('≥', '>='), ('≠', '!='), ('⩽', '<='), ('⩾', '>='),
    ('θ', 'theta'), ('α', 'alpha'), ('β', 'beta'), ('γ', 'gamma'), ('λ', 'lambda_'), ('μ', 'mu'), ('ω', 'omega'), ('φ', 'phi'),
    ('，', ','), ('；', ';'), ('（', '('), ('）', ')'), ('＝', '='), ('|', '|'),
]

class UserError(Exception):
    pass

def _top_level_commas(t):
    """3,5 + 1 -> 3.5 + 1: a comma between digits outside brackets is a decimal comma (gcd(12,18) keeps its comma)."""
    out, depth = [], 0
    for i, ch in enumerate(t):
        if ch in '([{': depth += 1
        elif ch in ')]}': depth -= 1
        if ch == ',' and depth == 0 and 0 < i < len(t) - 1 and t[i - 1].isdigit() and t[i + 1].isdigit():
            ch = '.'
        out.append(ch)
    return ''.join(out)

def _too_big(t):
    """Powers of plain numbers so big (9^9^9, 9999999^9999999) that working them out would hang the engine."""
    for m in re.finditer(r'(\d+(?:\.\d+)?)((?:\s*\^\s*\(?\d+(?:\.\d+)?\)?)+)', t):
        nums = [float(m.group(1))] + [float(x) for x in re.findall(r'\d+(?:\.\d+)?', m.group(2))]
        # Digits of the result, from the top of the tower down (a^b^c = a^(b^c)).
        exp_val = nums[-1]
        for b in reversed(nums[1:-1]):
            if exp_val * math.log10(max(b, 1.0001)) > 6:
                return True
            exp_val = b ** exp_val
        if exp_val * math.log10(max(nums[0], 1.0001)) > 100000:
            return True
    return False

def _clean(t):
    for a, b in UNICODE:
        t = t.replace(a, b)
    t = t.replace('**', '^')
    t = _top_level_commas(t)
    # Degrees: sin(30°) is sin(pi/6).
    t = re.sub(r'(\d+(?:\.\d+)?)\s*°', r'(\1*pi/180)', t)
    # Percentages: "20% di 50", "50 + 10%", "5%".
    t = re.sub(r'(\d+(?:\.\d+)?)\s*%\s*(?:di|of|de|von)\s+(\d+(?:\.\d+)?)', r'(\1/100*\2)', t)
    t = re.sub(r'(\d+(?:\.\d+)?)\s*([+-])\s*(\d+(?:\.\d+)?)\s*%(?!\s*\d)', r'(\1*(1\g<2>\3/100))', t)
    t = re.sub(r'(\d+(?:\.\d+)?)\s*%(?!\s*[\d(])', r'(\1/100)', t)
    # a mod b
    t = re.sub(r'([\w.]+|\([^()]*\))\s+mod\s+([\w.]+|\([^()]*\))', r'Mod(\1, \2)', t)
    if _too_big(t):
        raise UserError('big')
    # log_2(x), log_10 x, log_(a)(x) -> logb(base, x)
    t = re.sub(r'log_\(([^()]+)\)\s*\(', r'logb(\1, ', t)
    t = re.sub(r'log_([0-9a-zA-Z.]+)\s*\(', r'logb(\1, ', t)
    # a : b (division as written in school) -> (a)/(b), only outside brackets
    if ':' in t:
        depth, parts, cur = 0, [], ''
        for ch in t:
            if ch in '([{': depth += 1
            if ch in ')]}': depth -= 1
            if ch == ':' and depth == 0:
                parts.append(cur); cur = ''
            else:
                cur += ch
        parts.append(cur)
        if len(parts) > 1 and all(p.strip() for p in parts):
            acc = f'({parts[0]})'
            for p in parts[1:]:
                acc = f'({acc})/({p})'
            t = acc
    # cube root written as cbrt(x)
    t = re.sub(r'cbrt', 'root3', t)
    # |x| -> Abs(x) (pairs, innermost first)
    for _ in range(6):
        n = re.sub(r'\|([^|]+)\|', r'Abs(\1)', t)
        if n == t:
            break
        t = n
    return t.strip()

def _expr(t):
    t = _clean(t)
    t = re.sub(r'root3\(', 'root3(', t)
    loc = dict(SINGLE)
    loc.update(NAMES)
    loc['root3'] = lambda v: root(v, 3)
    try:
        return parse_expr(t, local_dict=loc, transformations=TRANSFORMS, evaluate=True)
    except Exception as e:
        raise UserError('parse')

REL = [('<=', Le), ('>=', Ge), ('!=', Ne), ('<', Lt), ('>', Gt), ('=', Eq)]

def _relation(t):
    """One equation / inequality / expression. Chains like 1 < x < 3 become two inequalities."""
    t = _clean(t)
    parts = re.split(r'(<=|>=|!=|<|>|=)', t)
    if len(parts) == 1:
        return [_expr(t)]
    out = []
    for i in range(1, len(parts), 2):
        op = parts[i]
        a, b = parts[i - 1], parts[i + 1]
        if not a.strip() or not b.strip():
            raise UserError('parse')
        cls = dict(REL)[op]
        out.append(cls(_expr(a), _expr(b), evaluate=False))
    return out

def parse_input(text):
    """A list of items: expressions or relations, from lines or ';'."""
    pieces = [p for p in re.split(r'[;\n]+', text) if p.strip()]
    if not pieces:
        raise UserError('empty')
    items = []
    for p in pieces:
        items.extend(_relation(p))
    return items

def _free(items):
    fs = set()
    for it in items:
        fs |= it.free_symbols
    return sorted(fs, key=lambda s: (s.name not in ('x', 'y', 'z', 't'), s.name))

def _var(items, name):
    if name:
        return Symbol(name)
    fs = _free(items)
    return fs[0] if fs else Symbol('x')

def L(v):
    return latex(v, ln_notation=True, inv_trig_style='full', mul_symbol='dot' if False else None)

def _num(v):
    try:
        z = complex(N(v, 15))
    except Exception:
        return None
    if not (math.isfinite(z.real) and math.isfinite(z.imag)):
        return None
    if abs(z.imag) < 1e-12:
        r = z.real
        if r == int(r) and abs(r) < 1e15:
            return None  # an integer needs no approximation
        return f'{r:.10g}'
    return f'{z.real:.8g} {"+" if z.imag >= 0 else "-"} {abs(z.imag):.8g} i'

K = Symbol('k')
def _periodic(s, var):
    """x = pi/6 + 2k pi  (k in Z) lines for unions of ImageSets, or None."""
    parts = list(s.args) if isinstance(s, Union) else [s]
    out = []
    for p in parts:
        if isinstance(p, ImageSet) and p.base_set == S.Integers:
            lam = p.lamda
            expr = lam.expr.subs(lam.variables[0], K)
            out.append(f'{L(var)} = {L(expr)}')
        elif isinstance(p, FiniteSet):
            out.extend(f'{L(var)} = {L(v)}' for v in p)
        else:
            return None
    return out

def _set_items(s, var):
    """Solutions of a solveset as LaTeX lines (finite sets listed one by one)."""
    if isinstance(s, FiniteSet):
        return [f'{L(var)} = {L(v)}' for v in s], [(_num(v)) for v in s]
    if s == EmptySet:
        return [], []
    per = _periodic(s, var)
    if per:
        return per + ['@kint'], [None] * (len(per) + 1)
    return [f'{L(var)} \\in {L(s)}'], [None]

def _fallback_roots(f, var, domain):
    """When solveset gives up: sympy.solve, then numeric roots found from many starting points."""
    try:
        sols = solve(f, var)
        if isinstance(sols, list) and sols and all(not isinstance(v, (dict, tuple)) for v in sols):
            keep = [v for v in sols if domain == Complexes or v.is_real is not False]
            if keep:
                return FiniteSet(*keep)
    except Exception:
        pass
    if f.free_symbols - {var}:
        return None
    from sympy import nsolve
    found = []
    g = lambdify(var, f, modules=['mpmath'])
    for x0 in [i * 0.5 for i in range(-40, 41)]:
        try:
            v = nsolve(f, var, x0, tol=1e-20, verify=True)
            if domain == Reals and abs(complex(v).imag) > 1e-12:
                continue
            v = float(complex(v).real)
            if all(abs(v - w) > 1e-8 for w in found):
                found.append(v)
        except Exception:
            continue
    if not found:
        return None
    return FiniteSet(*[nsimplify(v, rational=False, tolerance=1e-12) if abs(v - round(v)) < 1e-12 else Float(v, 12) for v in sorted(found)])

# ---- steps as they are done in a notebook (also used one at a time by the learning mode) ----
def _clear_den(lhs, rhs, var):
    """Both sides multiplied by the l.c.m. of the numeric denominators (if any)."""
    from sympy import ilcm, fraction
    dens = [1]
    for side in (expand(lhs), expand(rhs)):
        for t in Add.make_args(side):
            c, _ = t.as_coeff_Mul()
            if c.is_Rational:
                dens.append(int(c.q))
    m = 1
    for d in dens:
        m = ilcm(m, d)
    return m

def _sum_tex(*terms):
    """A sum written in the given order, not simplified (e.g. 3x - x = 7 - 1)."""
    out = ''
    for t in terms:
        if t == 0:
            continue
        neg = t.could_extract_minus_sign()
        body = L(-t if neg else t)
        out += (' - ' if neg else ' + ') + body if out else ('-' if neg else '') + body
    return out or '0'

def _teach(r, var, ineq=False):
    lhs, rhs = r.lhs, r.rhs
    rel = '=' if not ineq else {Lt: '<', Le: '\\le', Gt: '>', Ge: '\\ge'}[type(r)]
    steps = []
    try:
        f0 = expand(lhs - rhs)
        p = Poly(f0, var)
        if not (p.free_symbols <= {var}):
            return None
        deg = p.degree()
    except Exception:
        return None
    if deg < 1 or (ineq and deg != 1):
        return None
    m = _clear_den(lhs, rhs, var)
    L1, R1 = expand(lhs), expand(rhs)
    if (L1, R1) != (lhs, rhs):
        steps.append(('expand', f'{L(L1)} {rel} {L(R1)}'))
    if m > 1:
        L1, R1 = expand(L1 * m), expand(R1 * m)
        steps.append(('lcm', f'm.c.m. = {m}:\\quad {L(L1)} {rel} {L(R1)}'))
    if deg == 1:
        aL, aR = L1.coeff(var, 1), R1.coeff(var, 1)
        cL, cR = L1.coeff(var, 0), R1.coeff(var, 0)
        if aR != 0 or cL != 0:
            steps.append(('move', f'{_sum_tex(aL * var, -aR * var)} {rel} {_sum_tex(cR, -cL)}'))
        a, c = aL - aR, cR - cL
        steps.append(('collect', f'{L(a * var)} {rel} {L(c)}'))
        if a == 0:
            return steps
        if a != 1:
            val = c / a
            rel2 = rel
            if ineq and a < 0:
                rel2 = {'<': '>', '>': '<', '\\le': '\\ge', '\\ge': '\\le'}[rel]
                steps.append(('flip', f'{L(var)} {rel2} \\frac{{{L(c)}}}{{{L(a)}}} = {L(simplify(val))}'))
                return steps
            else:
                steps.append(('divide', f'{L(var)} {rel2} \\frac{{{L(c)}}}{{{L(a)}}}'))
            if val != c / a or True:
                steps.append(('result', f'{L(var)} {rel2} {L(simplify(val))}'))
        return steps
    f = expand(L1 - R1)
    steps.append(('std', f'{L(f)} = 0'))
    if deg == 2:
        a, b, c = [simplify(k) for k in Poly(f, var).all_coeffs()]
        steps.append(('coef', f'a = {L(a)},\\ b = {L(b)},\\ c = {L(c)}'))
        if b == 0:
            steps.append(('pure', f'{L(var)}^2 = {L(-c / a)}'))
            if (-c / a).is_negative:
                steps.append(('noreal', f'{L(var)}^2 \\ge 0'))
            else:
                steps.append(('result', f'{L(var)} = \\pm {L(sqrt(-c / a))}'))
            return steps
        if c == 0:
            steps.append(('spuria', f'{L(var)}\\,({L(a * var + b)}) = 0'))
            steps.append(('result', f'{L(var)} = 0 \\quad \\vee \\quad {L(var)} = {L(simplify(-b / a))}'))
            return steps
        D = simplify(b**2 - 4*a*c)
        steps.append(('disc', f'\\Delta = b^2 - 4ac = ({L(b)})^2 - 4 \\cdot ({L(a)}) \\cdot ({L(c)}) = {L(D)}'))
        if D.is_negative:
            steps.append(('noreal', '\\Delta < 0'))
            return steps
        steps.append(('formula', f'{L(var)} = \\frac{{-b \\pm \\sqrt{{\\Delta}}}}{{2a}} = \\frac{{{L(-b)} \\pm {L(sqrt(D))}}}{{{L(2*a)}}}'))
        x1, x2 = simplify((-b - sqrt(D)) / (2*a)), simplify((-b + sqrt(D)) / (2*a))
        steps.append(('result', f'{L(var)}_1 = {L(x1)} \\quad {L(var)}_2 = {L(x2)}' if x1 != x2 else f'{L(var)}_1 = {L(var)}_2 = {L(x1)}'))
        return steps
    fac = factor(f)
    if fac != f:
        steps.append(('factor', f'{L(fac)} = 0'))
        parts = [b for b in Mul.make_args(fac) if b.has(var)]
        steps.append(('factorzero', ' \\quad \\vee \\quad '.join(f'{L(b.base if b.is_Pow else b)} = 0' for b in parts)))
    return steps

def _teach_system(rels, vs):
    """Two linear equations in two unknowns, by substitution."""
    if len(rels) != 2 or len(vs) != 2:
        return None
    x, y = vs
    e1, e2 = [expand(r.lhs - r.rhs) for r in rels]
    steps = [('linsys', '\\begin{cases}' + '\\\\'.join(f'{L(r.lhs)} = {L(r.rhs)}' for r in rels) + '\\end{cases}')]
    # Isolate the unknown whose coefficient is simplest (±1 if there is one).
    best = None
    for i, e in enumerate((e1, e2)):
        for v in (x, y):
            c = e.coeff(v, 1)
            if c != 0 and (best is None or abs(c) < abs(best[2])):
                best = (i, v, c)
    if best is None:
        return None
    i, v, c = best
    other_v = y if v == x else x
    e, o = (e1, e2) if i == 0 else (e2, e1)
    expr_v = solve(e, v)
    if not expr_v:
        return None
    ev = expr_v[0]
    steps.append(('isolate', f'{L(v)} = {L(ev)}'))
    sub_eq = expand(o.subs(v, ev))
    steps.append(('subst', f'{L(sub_eq)} = 0'))
    sv = solve(sub_eq, other_v)
    if len(sv) != 1:
        return steps
    steps.append(('result', f'{L(other_v)} = {L(sv[0])}'))
    steps.append(('back', f'{L(v)} = {L(simplify(ev.subs(other_v, sv[0])))}'))
    return steps

def op_solve(items, req):
    rels = [it if isinstance(it, Relational) else Eq(it, 0) for it in items]
    var_names = req.get('vars') or []
    domain = Complexes if req.get('complex') else Reals
    steps = []
    if len(rels) == 1 and not isinstance(rels[0], (Lt, Le, Gt, Ge)):
        r = rels[0]
        var = Symbol(var_names[0]) if var_names else _var([r], None)
        f = simplify(r.lhs - r.rhs) if not r.lhs.has(Abs) else r.lhs - r.rhs
        taught = None
        try:
            taught = _teach(r, var)
        except Exception:
            taught = None
        if taught:
            steps.extend(taught)
        else:
            steps.append(('left', f'{L(f)} = 0'))
        try:
            p = Poly(f, var)
            if not taught and p.is_polynomial and p.degree() >= 1 and p.free_symbols <= {var}:
                d = p.degree()
                if d == 2:
                    a, b, c = p.all_coeffs()
                    D = simplify(b**2 - 4*a*c)
                    steps.append(('disc', f'\\Delta = b^2 - 4ac = {L(D)}'))
                fac = factor(f)
                if fac != f and fac.is_Mul or (fac != f and fac.is_Pow):
                    steps.append(('factor', f'{L(fac)} = 0'))
        except Exception:
            pass
        try:
            sol = solveset(r, var, domain)
        except Exception:
            sol = None
        if sol is None or isinstance(sol, ConditionSet) or (isinstance(sol, (Complement, Intersection)) and not isinstance(sol, FiniteSet)):
            sol = _fallback_roots(f, var, domain)
            if sol is None:
                raise UserError('nosolve')
        lines, nums = _set_items(sol, var)
        if not lines:
            lines = ['@nosolreal' if domain == Reals else '@nosol']
        return {'kind': 'solve', 'lines': lines, 'nums': nums, 'steps': steps}
    if all(isinstance(r, (Lt, Le, Gt, Ge)) for r in rels) or any(isinstance(r, (Lt, Le, Gt, Ge)) for r in rels):
        var = Symbol(var_names[0]) if var_names else _var(rels, None)
        if len(rels) == 1:
            try:
                steps.extend(_teach(rels[0], var, ineq=True) or [])
            except Exception:
                pass
        res = reduce_inequalities(rels, var) if len(_free(rels)) <= 1 else reduce_inequalities(rels, [var])
        sol = res.as_set() if hasattr(res, 'as_set') else res
        lines = [f'{L(var)} \\in {L(sol)}'] if sol != EmptySet else ['@nosol']
        try:
            lines.append(L(res))
        except Exception:
            pass
        return {'kind': 'solve', 'lines': lines, 'nums': [None] * len(lines), 'steps': steps}
    # system of equations
    vs = [Symbol(n) for n in var_names] if var_names else _free(rels)
    eqs = [r.lhs - r.rhs for r in rels]
    try:
        lin = all(Poly(e, *vs).total_degree() <= 1 for e in eqs)
    except Exception:
        lin = False
    sols = linsolve(eqs, vs) if lin else nonlinsolve(eqs, vs)
    lines, nums = [], []
    if isinstance(sols, FiniteSet):
        for tup in sols:
            if domain == Reals and any(getattr(v, 'is_real', True) is False for v in tup):
                continue
            lines.append(',\\ '.join(f'{L(a)} = {L(b)}' for a, b in zip(vs, tup)))
            nums.append(', '.join(f'{a} ≈ {_num(b)}' for a, b in zip(vs, tup) if _num(b)) or None)
    if not lines:
        lines = ['@nosol' if sols in (EmptySet,) or isinstance(sols, FiniteSet) else L(sols)]
        nums = [None]
    taught = None
    if lin:
        try:
            taught = _teach_system(rels, vs)
        except Exception:
            taught = None
    steps.extend(taught or [('linsys' if lin else 'nonlinsys', '\\begin{cases}' + '\\\\'.join(f'{L(r.lhs)} = {L(r.rhs)}' for r in rels) + '\\end{cases}')])
    return {'kind': 'solve', 'lines': lines, 'nums': nums, 'steps': steps}

def _one(items):
    if len(items) != 1 or isinstance(items[0], Relational):
        raise UserError('one')
    return items[0]

def op_simplify(items, req):
    e = _one(items)
    out = []
    s = simplify(e)
    out.append(s)
    for g in (factor(e), expand(e), cancel(e)):
        if g not in out and len(str(g)) < 400:
            out.append(g)
    lines = [L(v) for v in out[:3]]
    return {'kind': 'value', 'lines': lines, 'nums': [_num(out[0])] + [None] * (len(lines) - 1), 'steps': []}

def op_factor(items, req):
    e = _one(items)
    f = factor(e, extension=None)
    return {'kind': 'value', 'lines': [L(f)], 'nums': [None], 'steps': []}

def op_expand(items, req):
    e = _one(items)
    return {'kind': 'value', 'lines': [L(expand(e))], 'nums': [None], 'steps': []}

def op_value(items, req):
    e = _one(items)
    v = simplify(e)
    return {'kind': 'value', 'lines': [L(v)], 'nums': [_num(v)], 'steps': []}

def op_diff(items, req):
    e = _one(items)
    var = _var([e], req.get('var'))
    n = int(req.get('order') or 1)
    d = diff(e, var, n)
    ds = d  # as the rules give it (sum of terms), then a simpler or factored form below
    head = f"\\frac{{d{'^' + str(n) if n > 1 else ''}}}{{d{L(var)}{'^' + str(n) if n > 1 else ''}}}\\left({L(e)}\\right)"
    lines = [f'{head} = {L(ds)}']
    if req.get('point') not in (None, ''):
        # f'(2): the derivative at a point.
        v = simplify(ds.subs(var, _expr(str(req.get('point')))))
        return {'kind': 'value', 'lines': [f'{head} = {L(ds)}', f'= {L(v)}'], 'nums': [None, _num(v)], 'steps': []}
    for g in (simplify(ds), factor(ds)):
        if g != ds and len(str(g)) < len(str(ds)) and f'= {L(g)}' not in lines:
            lines.append(f'= {L(g)}')
            break
    return {'kind': 'value', 'lines': lines, 'nums': [None] * len(lines), 'steps': []}

def op_integrate(items, req):
    e = _one(items)
    var = _var([e], req.get('var'))
    a, b = req.get('a'), req.get('b')
    steps = []
    if a not in (None, '') and b not in (None, ''):
        A, B = _expr(str(a)), _expr(str(b))
        F = integrate(e, var)
        if not F.has(Integral):
            steps.append(('primitive', f'F({L(var)}) = {L(simplify(F))}'))
        v = integrate(e, (var, A, B))
        if v.has(Integral):
            nv = N(Integral(e, (var, A, B)), 12)
            return {'kind': 'value', 'lines': [f'\\int_{{{L(A)}}}^{{{L(B)}}} {L(e)}\\,d{L(var)} \\approx {L(nv)}'], 'nums': [None], 'steps': steps}
        v = simplify(v)
        return {'kind': 'value', 'lines': [f'\\int_{{{L(A)}}}^{{{L(B)}}} {L(e)}\\,d{L(var)} = {L(v)}'], 'nums': [_num(v)], 'steps': steps}
    F = integrate(e, var)
    if F.has(Integral):
        raise UserError('nointegral')
    Fs = simplify(F)
    if len(str(Fs)) > len(str(F)) * 1.5:
        Fs = F
    # A polynomial is written out term by term, as in school (x² + x, not x(x + 1)).
    try:
        if Fs.is_polynomial(var):
            Fs = expand(Fs)
    except Exception:
        pass
    # As in school: the primitive of 1/x is ln|x| (also for 1/(ax+b)), with the absolute value.
    def _lin(u):
        try:
            return u.is_polynomial(var) and degree(u, var) == 1
        except Exception:
            return False
    if not e.has(log):
        Fs = Fs.replace(lambda x: isinstance(x, log) and len(x.args) == 1 and _lin(x.args[0]), lambda x: log(Abs(x.args[0])))
    return {'kind': 'value', 'lines': [f'\\int {L(e)}\\,d{L(var)} = {L(Fs)} + C'], 'nums': [None], 'steps': steps}

def op_limit(items, req):
    e = _one(items)
    var = _var([e], req.get('var'))
    p = _expr(str(req.get('point') if req.get('point') not in (None, '') else 'oo'))
    d = req.get('dir') or '+-'
    if p in (oo, -oo):
        d = '+' if p == -oo else '-'
        v = limit(e, var, p)
    elif d == '+-':
        vl, vr = limit(e, var, p, '-'), limit(e, var, p, '+')
        if vl != vr:
            return {'kind': 'value', 'lines': [f'\\lim_{{{L(var)} \\to {L(p)}^-}} {L(e)} = {L(vl)}', f'\\lim_{{{L(var)} \\to {L(p)}^+}} {L(e)} = {L(vr)}', '@nolimit'], 'nums': [_num(vl), _num(vr), None], 'steps': []}
        v = vl
    else:
        v = limit(e, var, p, d)
    arrow = L(p) + ('^+' if d == '+' and p not in (oo, -oo) else '^-' if d == '-' and p not in (oo, -oo) else '')
    return {'kind': 'value', 'lines': [f'\\lim_{{{L(var)} \\to {arrow}}} {L(e)} = {L(v)}'], 'nums': [_num(v)], 'steps': []}

def op_series(items, req):
    e = _one(items)
    var = _var([e], req.get('var'))
    p = _expr(str(req.get('point') or 0))
    n = int(req.get('order') or 6)
    s = series(e, var, p, n)
    if req.get('what') == 'peano':
        # As written in school: the polynomial up to degree n - 1, from the lowest power, then the remainder
        # in Peano's form, o((x - x0)^(n-1)).
        t = Symbol('t_')
        poly = series(e.subs(var, t + p), t, 0, n).removeO() if p != 0 else s.removeO()
        u = var - p if p != 0 else var
        k = n - 1
        terms = Add.make_args(expand(poly)) if poly != 0 else []
        def deg(term):
            try:
                return Poly(term, t if p != 0 else var).total_degree()
            except Exception:
                return 0
        terms = [term.subs(t, UnevaluatedExpr(var - p)) if p != 0 else term for term in sorted(terms, key=deg)]
        tex = ''
        for i, t in enumerate(terms):
            lt = L(t)
            if i and not lt.startswith('-'):
                tex += ' + '
            elif i:
                tex += ' - '
                lt = lt[1:].lstrip()
            tex += lt
        rem = f'o\\left({L(UnevaluatedExpr(u) ** k if p != 0 else u ** k)}\\right)'
        line = f'{L(e)} = {tex} + {rem}' if tex else f'{L(e)} = {rem}'
        return {'kind': 'value', 'lines': [line], 'nums': [None], 'steps': []}
    return {'kind': 'value', 'lines': [f'{L(e)} = {L(s)}'], 'nums': [None], 'steps': []}

def op_study(items, req):
    """Quick study of a function of one variable: domain, zeros, sign of the derivative, extrema, limits."""
    e = _one(items)
    var = _var([e], req.get('var'))
    out, nums = [], []
    try:
        dom = continuous_domain(e, var, Reals)
        out.append(f'@domain|{L(dom)}')
    except Exception:
        dom = Reals
    try:
        z = solveset(Eq(e, 0), var, Reals)
        if isinstance(z, FiniteSet) and len(z) <= 12:
            out.append('@zeros|' + (',\\ '.join(L(v) for v in z) if z else '\\emptyset'))
    except Exception:
        pass
    try:
        y0 = e.subs(var, 0)
        if y0.is_finite and 0 in dom:
            out.append(f'@yint|(0,\\ {L(simplify(y0))})')
    except Exception:
        pass
    try:
        d1 = simplify(diff(e, var))
        out.append(f"f'({L(var)}) = {L(d1)}")
        st = solveset(Eq(d1, 0), var, dom)
        if isinstance(st, FiniteSet) and len(st) <= 12:
            d2 = diff(d1, var)
            for c in st:
                if not c.is_real:
                    continue
                k = simplify(d2.subs(var, c))
                kind = 'min' if k.is_positive else 'max' if k.is_negative else 'stat'
                out.append(f'@{kind}|{L(var)} = {L(c)},\\ f = {L(simplify(e.subs(var, c)))}')
    except Exception:
        pass
    for p in (-oo, oo):
        try:
            v = limit(e, var, p)
            out.append(f'\\lim_{{{L(var)} \\to {L(p)}}} f = {L(v)}')
        except Exception:
            pass
    return {'kind': 'value', 'lines': out, 'nums': [None] * len(out), 'steps': []}

def op_matrix(items, req):
    e = _one(items)
    if not isinstance(e, Matrix):
        try:
            e = Matrix(e)
        except Exception:
            raise UserError('matrix')
    what = req.get('what') or 'det'
    if what == 'det':
        return {'kind': 'value', 'lines': [f'\\det {L(e)} = {L(simplify(e.det()))}'], 'nums': [None], 'steps': []}
    if what == 'inv':
        if e.det() == 0:
            return {'kind': 'value', 'lines': ['@noinv'], 'nums': [None], 'steps': []}
        return {'kind': 'value', 'lines': [f'{L(e)}^{{-1}} = {L(simplify(e.inv()))}'], 'nums': [None], 'steps': []}
    if what == 'rref':
        r, piv = e.rref()
        return {'kind': 'value', 'lines': [L(r), f'@rank|{len(piv)}'], 'nums': [None, None], 'steps': []}
    if what == 'eig':
        ev = e.eigenvals()
        return {'kind': 'value', 'lines': [f'\\lambda = {L(k)}\\ (\\times {m})' for k, m in ev.items()], 'nums': [None] * len(ev), 'steps': []}
    raise UserError('matrix')

ELEM = re.compile(r'([A-Z][a-z]?)(\d*)')
def _formula(f):
    """Atoms of a chemical formula, with brackets: Ca(OH)2 -> {Ca:1, O:2, H:2}."""
    f = f.strip()
    stack = [{}]
    i = 0
    while i < len(f):
        c = f[i]
        if c in '([':
            stack.append({}); i += 1
        elif c in ')]':
            i += 1
            m = re.match(r'\d+', f[i:])
            k = int(m.group()) if m else 1
            if m: i += len(m.group())
            top = stack.pop()
            for el, n in top.items():
                stack[-1][el] = stack[-1].get(el, 0) + n * k
        else:
            m = ELEM.match(f, i)
            if not m or not m.group(1):
                raise UserError('chem')
            el, n = m.group(1), int(m.group(2) or 1)
            stack[-1][el] = stack[-1].get(el, 0) + n
            i = m.end()
    if len(stack) != 1:
        raise UserError('chem')
    return stack[0]

def op_balance(text):
    t = text.replace('→', '->').replace('⟶', '->').replace('=', '->').replace('⇒', '->')
    if '->' not in t:
        raise UserError('chem')
    left, right = t.split('->', 1)
    L_ = [s.strip() for s in left.split('+') if s.strip()]
    R_ = [s.strip() for s in right.split('+') if s.strip()]
    mols = [re.sub(r'^\d+\s*', '', m) for m in L_ + R_]
    comp = [_formula(m) for m in mols]
    els = sorted({e for c in comp for e in c})
    M = Matrix([[c.get(e, 0) * (1 if j < len(L_) else -1) for j, c in enumerate(comp)] for e in els])
    ns = M.nullspace()
    if len(ns) != 1:
        raise UserError('chem')
    v = ns[0]
    from sympy import ilcm
    den = ilcm(*[x.q for x in v])
    v = [int(x * den) for x in v]
    if all(x <= 0 for x in v):
        v = [-x for x in v]
    if any(x <= 0 for x in v):
        raise UserError('chem')
    def side(ms, cs):
        return ' + '.join((f'{c}\\,' if c != 1 else '') + re.sub(r'(\d+)', r'_{\1}', m) for m, c in zip(ms, cs))
    eq = side(mols[:len(L_)], v[:len(L_)]) + ' \\rightarrow ' + side(mols[len(L_):], v[len(L_):])
    return {'kind': 'value', 'lines': ['\\mathrm{' + eq + '}'], 'nums': [None], 'steps': []}

def op_plot(items, req):
    """Sampled curves for the plane: one per expression (y = ...), with breaks at jumps and poles."""
    x0, x1 = float(req.get('x0', -10)), float(req.get('x1', 10))
    n = int(req.get('n', 480))
    curves = []
    for it in items:
        e = it.rhs if isinstance(it, Eq) and isinstance(it.lhs, Symbol) and it.lhs.name == 'y' else it
        if isinstance(e, Relational):
            raise UserError('plot')
        fs = sorted(e.free_symbols, key=lambda s: s.name)
        var = Symbol(req.get('var')) if req.get('var') else (fs[0] if fs else Symbol('x'))
        if len(fs) > 1:
            raise UserError('plot')
        f = lambdify(var, e, modules=['math'])
        pts, seg = [], []
        prev = None
        for k in range(n + 1):
            xv = x0 + (x1 - x0) * k / n
            try:
                yv = f(xv)
                yv = float(yv) if not isinstance(yv, complex) else (yv.real if abs(yv.imag) < 1e-12 else float('nan'))
            except Exception:
                yv = float('nan')
            if yv != yv or abs(yv) > 1e6:
                if seg: pts.append(seg); seg = []
                prev = None
                continue
            if prev is not None and abs(yv - prev) > 1e3 * (x1 - x0) / n * 50 and abs(yv - prev) > 50:
                if seg: pts.append(seg); seg = []
            seg.append([round(xv, 6), round(yv, 6)])
            prev = yv
        if seg: pts.append(seg)
        curves.append({'tex': L(e), 'expr': str(e), 'segs': pts})
    ys = [p[1] for c in curves for s in c['segs'] for p in s]
    ys.sort()
    if ys:
        lo, hi = ys[int(len(ys) * 0.03)], ys[int(len(ys) * 0.97) - 1 if len(ys) > 1 else 0]
    else:
        lo, hi = -10, 10
    return {'kind': 'plot', 'curves': curves, 'yRange': [lo, hi], 'lines': [], 'nums': [], 'steps': []}

OPS = {'solve': op_solve, 'simplify': op_simplify, 'factor': op_factor, 'expand': op_expand, 'value': op_value,
       'diff': op_diff, 'integrate': op_integrate, 'limit': op_limit, 'series': op_series, 'study': op_study,
       'matrix': op_matrix, 'plot': op_plot}

def auto_op(items):
    if any(isinstance(it, Relational) for it in items):
        return 'solve'
    if len(items) == 1 and not items[0].free_symbols:
        return 'value'
    if len(items) == 1:
        return 'simplify'
    return 'plot'

def preview(text):
    items = parse_input(text)
    return [L(it) for it in items]

def run(req_json):
    req = json.loads(req_json)
    text = req.get('input', '')
    op = req.get('op', 'auto')
    try:
        if op == 'preview':
            return json.dumps({'ok': True, 'tex': preview(text)})
        if op == 'balance':
            res = op_balance(text)
            return json.dumps({'ok': True, 'op': op, 'tex': [], **res})
        items = parse_input(text)
        if op == 'auto':
            op = auto_op(items)
        res = OPS[op](items, req)
        return json.dumps({'ok': True, 'op': op, 'tex': [L(it) for it in items], **res})
    except UserError as e:
        return json.dumps({'ok': False, 'error': str(e)})
    except NotImplementedError:
        return json.dumps({'ok': False, 'error': 'nosolve'})
    except Exception as e:
        return json.dumps({'ok': False, 'error': 'fail', 'detail': type(e).__name__ + ': ' + str(e)[:300]})
