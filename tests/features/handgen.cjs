// Scrittura a mano finta ma realistica per le prove: piccola, storta, disordinata (punto 16 delle prove sul tablet).
// Ogni tratto porta con sé il segno che rappresenta (ch) e il numero del segno (g), così un lettore finto nel
// browser può simulare il riconoscitore e le prove misurano solo ciò che fa l'app (righe, esponenti, frazioni,
// integrali, apici) e la matematica che segue.
// Uso: const { write, rng } = require('./handgen.cjs'); write("x^{2}+1=", { x: 100, y: 200, xh: 8, mess: 1, seed: 3 })
const fs = require('fs');
const path = require('path');

// Le cifre e i segni già usati nelle prove sul tablet (stessa forma), più qualche lettera.
const src = fs.readFileSync(path.join(__dirname, '..', 'device', 'prove.mjs'), 'utf8');
const GL = JSON.parse(src.match(/const GL = (\{.*\});\n/)[1]);
const ov = (cx, cy, rx, ry, n = 18, from = 0.3, turn = 1.05) => Array.from({ length: n + 1 }, (_, i) => { const a = -Math.PI / 2 - from - (i / n) * Math.PI * 2 * turn; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; }).flat();
const G = {
  ...GL,
  l: { w: 0.3, s: [[0.18, -1.45, 0.14, -0.7, 0.12, 0]] },
  i: { w: 0.28, s: [[0.14, -0.95, 0.13, -0.5, 0.12, 0], [0.15, -1.3, 0.16, -1.29]] },
  n: { w: 0.66, s: [[0.08, -1, 0.07, -0.5, 0.06, 0], [0.08, -0.72, 0.22, -0.95, 0.42, -1, 0.56, -0.85, 0.58, -0.4, 0.58, 0]] },
  o: { w: 0.66, s: [ov(0.33, -0.5, 0.28, 0.5)] },
  g: { w: 0.66, s: [ov(0.32, -0.55, 0.26, 0.42), [0.58, -0.98, 0.58, -0.3, 0.56, 0.25, 0.4, 0.48, 0.15, 0.42]] },
  s: { w: 0.56, s: [[0.5, -0.88, 0.32, -1, 0.12, -0.9, 0.12, -0.68, 0.3, -0.52, 0.48, -0.36, 0.48, -0.12, 0.3, 0, 0.06, -0.1]] },
  c: { w: 0.58, s: [[0.52, -0.86, 0.32, -1, 0.12, -0.86, 0.06, -0.5, 0.12, -0.14, 0.32, 0, 0.52, -0.12]] },
  a: { w: 0.66, s: [ov(0.3, -0.5, 0.26, 0.48), [0.58, -1, 0.57, -0.4, 0.6, 0]] },
  d: { w: 0.7, s: [ov(0.3, -0.5, 0.26, 0.48), [0.6, -1.45, 0.58, -0.6, 0.6, 0]] },
  f: { w: 0.55, s: [[0.6, -1.32, 0.45, -1.45, 0.3, -1.3, 0.26, -0.6, 0.22, 0.35], [0.05, -0.9, 0.3, -0.91, 0.52, -0.92]] },
  F: { w: 0.75, s: [[0.15, -1.4, 0.13, -0.7, 0.12, 0], [0.15, -1.4, 0.45, -1.41, 0.72, -1.42], [0.14, -0.75, 0.36, -0.76, 0.56, -0.76]] },
  t: { w: 0.5, s: [[0.26, -1.3, 0.24, -0.5, 0.3, -0.05, 0.45, 0], [0.04, -0.95, 0.25, -0.96, 0.46, -0.97]] },
  r: { w: 0.55, s: [[0.1, -1, 0.09, -0.5, 0.08, 0], [0.1, -0.7, 0.28, -0.95, 0.52, -0.96]] },
  y: GL.y, e: GL.e, x: GL.x,
  "'": { w: 0.25, s: [[0.2, -1.55, 0.16, -1.35, 0.1, -1.1]] },
  '∫': { w: 0.85, s: [[0.9, -2.0, 0.8, -2.15, 0.62, -2.08, 0.52, -1.7, 0.46, -1.0, 0.4, -0.2, 0.32, 0.45, 0.18, 0.72, 0.04, 0.62]] },
  '[': { w: 0.42, s: [[0.5, -1.52, 0.22, -1.52, 0.2, -0.6, 0.2, 0.32, 0.48, 0.32]] },
  ']': { w: 0.42, s: [[0.06, -1.52, 0.34, -1.52, 0.35, -0.6, 0.36, 0.32, 0.08, 0.32]] },
  '{': { w: 0.48, s: [[0.56, -1.55, 0.4, -1.48, 0.36, -1.1, 0.34, -0.75, 0.16, -0.6, 0.34, -0.45, 0.36, -0.1, 0.4, 0.25, 0.56, 0.34]] },
  '}': { w: 0.48, s: [[0.06, -1.55, 0.22, -1.48, 0.26, -1.1, 0.28, -0.75, 0.46, -0.6, 0.28, -0.45, 0.26, -0.1, 0.22, 0.25, 0.06, 0.34]] },
  '→': { w: 1.1, s: [[0.05, -0.5, 0.5, -0.51, 0.98, -0.52], [0.78, -0.72, 0.99, -0.52, 0.8, -0.3]] },
};
// Una lettera senza forma propria: un ovale (minuscola) o un'asta con ovale (maiuscola); per i tratti conta la misura.
const fallback = (ch) => (/[A-Z]/.test(ch) ? { w: 0.8, s: [[0.15, -1.4, 0.14, 0], ov(0.45, -0.9, 0.28, 0.45)] } : { w: 0.62, s: [ov(0.31, -0.5, 0.26, 0.48)] });

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Markup: ^{..} esponente, _{..} pedice (dopo ∫: estremo in basso), [[a//b]] frazione, ' apice, ∫ integrale. */
function parse(s) {
  const out = []; let i = 0;
  const group = () => { let d = 0, j = i; for (; j < s.length; j++) { if (s[j] === '{') d++; else if (s[j] === '}') { d--; if (!d) break; } } const g = s.slice(i + 1, j); i = j + 1; return parse(g); };
  while (i < s.length) {
    const c = s[i];
    if (c === '^' && s[i + 1] === '{') { i++; out.push({ k: 'sup', v: group() }); continue; }
    if (c === '_' && s[i + 1] === '{') { i++; out.push({ k: 'sub', v: group() }); continue; }
    if (s.startsWith('[[', i)) { const e = s.indexOf(']]', i); const [a, b] = s.slice(i + 2, e).split('//'); out.push({ k: 'frac', a: parse(a), b: parse(b) }); i = e + 2; continue; }
    out.push({ k: 'ch', v: c }); i++;
  }
  return out;
}

/**
 * The strokes of a written line. x, y: start and baseline (page units); xh: x-height; mess: 0 = tidy, 1 = a hurried
 * hand, 1.5 = very untidy. Returns [{ pts: [x, y, p, …], ch, g }].
 */
// tremor: a shaky hand (the line wobbles, it does not just jitter); fast: written quickly (corners rounded, the ends
// of strokes trail off or hook, letters bounce off the line).
// crooked: the line climbs or drops (up to about 10°), the writing grows or shrinks along it and letters vary in size.
// slant: the writer's own slant (a person always leans the same way); without it each line leans at random.
function write(text, { x = 100, y = 200, xh = 8, mess = 1, seed = 1, tremor = 0, fast = 0, crooked = 0, slant: slant0 } = {}) {
  const r = rng(seed), J = (k) => (r() * 2 - 1) * k * mess;
  // lastDy: how far the last sign bounced off the line. An exponent is written against the sign it goes with,
  // wherever that one ended up, not against the line.
  const strokes = []; let gid = 0; let role = ''; let lastDy = 0, lastSc = 1;
  const lineTilt = J(0.06) + (crooked ? (r() < 0.5 ? -1 : 1) * (0.08 + r() * 0.1) * crooked : 0); // the whole line climbs or drops
  const drift = crooked ? (r() * 2 - 1) * 0.3 * crooked : 0;
  const slant = slant0 !== undefined ? slant0 + J(0.04) : 0.12 + J(0.18);
  const ox = x;
  const put = (ch, cx, by, k) => {
    const g = G[ch] ?? fallback(ch);
    const sc = k * (1 + J(0.2)), sx = sc * (1 + J(0.12)), rot = J(0.12), dy = J(0.13 + 0.1 * fast) * xh * k * (role === 'sup' ? 0.4 : 1);
    lastDy = dy; lastSc = sc;
    const id = gid++;
    for (const st0 of g.s) {
      const pts = [];
      let st = st0;
      if (fast && st.length > 6) {
        // Quickly: corners cut (the path averaged with its neighbours), and the last part runs on or hooks back.
        let q = [];
        for (let i = 0; i < st.length; i += 2) q.push([st[i], st[i + 1]]);
        for (let pass = 0; pass < 2; pass++) q = q.map((p, i) => (i === 0 || i === q.length - 1 ? p : [(q[i - 1][0] + 2 * p[0] + q[i + 1][0]) / 4, (q[i - 1][1] + 2 * p[1] + q[i + 1][1]) / 4]));
        const a = q[q.length - 2], b = q[q.length - 1], dx = b[0] - a[0], dy2 = b[1] - a[1], L = Math.hypot(dx, dy2) || 1;
        const tail = (0.12 + Math.abs(J(0.12))) * fast, turn = J(1.2);
        q.push([b[0] + ((dx * Math.cos(turn) - dy2 * Math.sin(turn)) / L) * tail, b[1] + ((dx * Math.sin(turn) + dy2 * Math.cos(turn)) / L) * tail]);
        st = q.flat();
      }
      let wx = 0, wy = 0; const ph = r() * 6.3, fr = 0.7 + r() * 0.6;
      // Densify: points every ~0.08 x-heights (fewer when fast), with a small tremor and over/undershoot at the ends.
      for (let i = 0; i + 2 < st.length || i === 0; i += 2) {
        const ax = st[i], ay = st[i + 1], bx = st[i + 2] ?? ax, by2 = st[i + 3] ?? ay;
        const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by2 - ay) / (fast ? 0.16 : 0.08)));
        for (let u = 0; u < n; u++) {
          const t = u / n; let px = ax + (bx - ax) * t, py = ay + (by2 - ay) * t;
          px += J(0.035); py += J(0.035);
          if (tremor) {
            // A shaky hand: a slow random drift plus a quick wobble.
            wx = wx * 0.75 + J(0.018) * tremor; wy = wy * 0.75 + J(0.018) * tremor;
            const k2 = pts.length / 3;
            px += wx + Math.sin(k2 * fr + ph) * 0.03 * tremor; py += wy + Math.cos(k2 * fr * 1.3 + ph) * 0.03 * tremor;
          }
          px -= py * slant;
          const qx = px * Math.cos(rot) - py * Math.sin(rot), qy = px * Math.sin(rot) + py * Math.cos(rot);
          const X = cx + qx * xh * sx, Y = by + dy + qy * xh * sc + (cx - ox) * lineTilt;
          pts.push(Math.round(X * 100) / 100, Math.round(Y * 100) / 100, 0.5);
        }
        if (st.length <= 2) break;
      }
      const lx = st[st.length - 2], ly = st[st.length - 1];
      { let px = lx - ly * slant, py = ly; const qx = px * Math.cos(rot) - py * Math.sin(rot), qy = px * Math.sin(rot) + py * Math.cos(rot); pts.push(Math.round((cx + qx * xh * sx) * 100) / 100, Math.round((by + dy + qy * xh * sc + (cx - ox) * lineTilt) * 100) / 100, 0.5); }
      if (pts.length === 3) pts.push(pts[0] + 0.3, pts[1] + 0.2, 0.5);
      strokes.push({ pts, ch, g: id, role });
    }
    // Spacing: sometimes touching or overlapping, sometimes wide.
    return (g.w + 0.3 + J(0.14)) * xh * sx;
  };
  const width = (items, k) => items.reduce((w, it) => w + (it.k === 'ch' ? ((G[it.v] ?? fallback(it.v)).w + 0.3) * xh * k : it.k === 'sup' || it.k === 'sub' ? width(it.v, k * 0.6) : it.k === 'frac' ? Math.max(width(it.a, k), width(it.b, k)) + 0.3 * xh : 0), 0);
  const growAt = (cx) => 1 + Math.max(-0.35, Math.min(0.35, (drift * (cx - ox)) / (xh * 10)));
  const run = (items, cx, by, k0) => {
    for (let i = 0; i < items.length; i++) {
      const it = items[i], k = k0 * growAt(cx);
      if (it.k === 'ch' && it.v === ' ') { cx += (0.45 + J(0.2)) * xh * k; continue; }
      if (it.k === 'ch' && it.v === '∫') {
        const top = by - 2.15 * xh * k, bot = by + 0.72 * xh * k;
        const w0 = put('∫', cx, by, k * (1.05 + J(0.15)));
        let used = 0;
        for (const nx of [items[i + 1], items[i + 2]]) {
          if (!nx || (nx.k !== 'sup' && nx.k !== 'sub')) break;
          used++;
          const kk = k * (0.55 + J(0.1));
          if (nx.k === 'sup') run(nx.v, cx + (0.75 + J(0.15)) * xh * k, top + (0.75 + J(0.2)) * xh * k, kk);
          else run(nx.v, cx + (0.05 + J(0.25)) * xh * k, bot + (0.55 + J(0.2)) * xh * k, kk);
        }
        i += used;
        cx += w0 + (used ? 0.5 : 0.25) * xh * k;
        continue;
      }
      if (it.k === 'ch') { cx += put(it.v, cx, by, k); continue; }
      if (it.k === 'sup') {
        const r0 = role, from = strokes.length, base = strokes.filter((q) => q.g === gid - 1);
        role = 'sup'; cx = run(it.v, cx + (0.1 + J(0.08)) * xh, by + (r0 === 'sup' ? 0 : lastDy) - (0.8 + J(0.18)) * xh * (r0 === 'sup' ? k : lastSc), (r0 === 'sup' ? k : lastSc) * (0.62 + J(0.12))); role = r0;
        // However hurried, a person writes the exponent so that it can be told: its bottom at least a third of the sign
        // it goes with above that sign's bottom (the whole exponent moved up when the bounces put it lower).
        if (base.length && r0 !== 'sup') {
          const ys = (qs) => qs.flatMap((q) => q.pts.filter((_, i) => i % 3 === 1));
          const by0 = Math.min(...ys(base)), by1 = Math.max(...ys(base)), sy1 = Math.max(...ys(strokes.slice(from)));
          const need = by1 - (by1 - by0) * (0.35 + Math.abs(J(0.05))) - sy1;
          if (need < 0) for (const q of strokes.slice(from)) for (let i = 1; i < q.pts.length; i += 3) q.pts[i] = Math.round((q.pts[i] + need) * 100) / 100;
        }
        continue;
      }
      if (it.k === 'sub') { cx = run(it.v, cx, by + 0.35 * xh * k, k * 0.6); continue; }
      if (it.k === 'frac') {
        const wa = width(it.a, k), wb = width(it.b, k), w = Math.max(wa, wb) * (1.05 + J(0.15));
        const mid = by - (0.5 + J(0.12)) * xh * k;
        run(it.a, cx + (w - wa) / 2 + J(0.2) * xh, mid - (0.28 + Math.abs(J(0.25))) * xh * k, k);
        const tilt = J(0.07) * w, pts = [];
        // The bar drawn in a hurry: it often runs past the numbers, under the sign that follows.
        const oL = (0.1 + Math.abs(J(0.12))) * xh, oR = (0.1 + Math.abs(J(0.18))) * xh;
        for (let u = 0; u <= 12; u++) { const t = u / 12; const X = cx - oL + t * (w + oL + oR); pts.push(Math.round(X * 100) / 100, Math.round((mid + tilt * (t - 0.5) + J(0.04) * xh + (X - ox) * lineTilt) * 100) / 100, 0.5); }
        strokes.push({ pts, ch: '/', g: gid++, bar: true });
        run(it.b, cx + (w - wb) / 2 + J(0.2) * xh, mid + (1.65 + Math.abs(J(0.3))) * xh * k, k);
        // The next sign close to the bar, at times touching it or over its end (as on the tablet).
        cx += w + (0.3 + J(0.15)) * xh;
        continue;
      }
    }
    return cx;
  };
  run(parse(text), x, y, 1);
  return strokes;
}

module.exports = { write, rng, parse, G };
