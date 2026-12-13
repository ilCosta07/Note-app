// Banco di prova della trascrizione: client del server whisper (srv) e misura degli errori (WER).
const { spawn } = require('child_process');
const fs = require('fs');
const M = { base: '/tmp/w/base.bin', small: '/tmp/w/small.bin' };
function server() {
  const p = spawn(__dirname + '/srv', [__dirname + '/silero.bin']);
  let buf = '', waiting = [];
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', (c) => { buf += c; let i; while ((i = buf.indexOf('END\t')) >= 0) { const j = buf.indexOf('\n', i); if (j < 0) break; const chunk = buf.slice(0, j); buf = buf.slice(j + 1); const lines = chunk.split('\n'); const end = lines.pop().split('\t'); const segs = lines.filter(Boolean).map((l) => { const [t0, t1, ...t] = l.split('\t'); return { t0: +t0, t1: +t1, text: t.join('\t') }; }); waiting.shift()({ segs, ms: +end[1] }); } });
  let chain = Promise.resolve();
  const run = (pcm, o = {}) => (chain = chain.then(() => new Promise((res) => {
    waiting.push(res);
    const opts = Object.entries(o.opts || {}).map(([k, v]) => k + '=' + v).join(',');
    p.stdin.write([M[o.model || 'small'], 'it', (o.prompt || '').replace(/[|\n]/g, ' '), o.threads || 4, o.beam || 1, o.vad === false ? 0 : 1, o.actx || 0, pcm.length, opts].join('|') + '\n');
    p.stdin.write(Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength));
  })));
  return { run, close: () => p.kill() };
}
function readWav(f) { // 16 kHz mono s16 (ffmpeg per gli altri)
  const { execFileSync } = require('child_process');
  const b = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-f', 's16le', '-ac', '1', '-ar', '16000', '-'], { maxBuffer: 1 << 30 });
  const i16 = new Int16Array(b.buffer, b.byteOffset, b.length / 2); const out = new Float32Array(i16.length); for (let i = 0; i < i16.length; i++) out[i] = i16[i] / 32768; return out;
}
const U = ['zero', 'uno', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci', 'undici', 'dodici', 'tredici', 'quattordici', 'quindici', 'sedici', 'diciassette', 'diciotto', 'diciannove'];
const T = ['', '', 'venti', 'trenta', 'quaranta', 'cinquanta', 'sessanta', 'settanta', 'ottanta', 'novanta'];
function num(n) { if (n < 20) return U[n]; if (n < 100) { const t = T[Math.floor(n / 10)], u = n % 10; return u ? (u === 1 || u === 8 ? t.slice(0, -1) : t) + U[u] : t; } if (n < 1000) { const c = Math.floor(n / 100), r = n % 100; return (c > 1 ? U[c] : '') + 'cento' + (r ? num(r) : ''); } return String(n); }
function norm(s) {
  return s.toLowerCase().replace(/[’`]/g, "'").replace(/(\d)([a-z])/g, '$1 $2').replace(/([a-z])(\d)/g, '$1 $2').replace(/\d+/g, (d) => ' ' + num(+d) + ' ')
    .replace(/[àá]/g, 'a').replace(/[èé]/g, 'e').replace(/[ìí]/g, 'i').replace(/[òó]/g, 'o').replace(/[ùú]/g, 'u')
    .replace(/'/g, ' ').replace(/[^a-z ]/g, ' ').split(/\s+/).filter(Boolean);
}
/** Distanza di parole: { wer, sub, del, ins, n } */
function wer(ref, hyp) {
  const r = norm(ref), h = norm(hyp); const n = r.length, m = h.length;
  const d = Array.from({ length: n + 1 }, (_, i) => { const a = new Array(m + 1).fill(0); a[0] = i; return a; }); for (let j = 0; j <= m; j++) d[0][j] = j;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (r[i - 1] === h[j - 1] ? 0 : 1));
  let i = n, j = m, sub = 0, del = 0, ins = 0;
  while (i > 0 || j > 0) { if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + (r[i - 1] === h[j - 1] ? 0 : 1)) { if (r[i - 1] !== h[j - 1]) sub++; i--; j--; } else if (i > 0 && d[i][j] === d[i - 1][j] + 1) { del++; i--; } else { ins++; j--; } }
  return { wer: +(d[n][m] / n * 100).toFixed(1), sub, del, ins, n };
}
const REF = fs.readFileSync(__dirname + '/testo.txt', 'utf8').replace(/\n/g, ' ');
module.exports = { server, readWav, wer, norm, REF };
