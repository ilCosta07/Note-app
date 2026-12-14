// Trascrizione finale come su Android: blocchi di 5 min (qui il file intero), Small, greedy, VAD, prompt.
const { server, readWav, wer, REF } = require('./lib.cjs');
const files = process.argv[2].split(','), variants = JSON.parse(process.argv[3] || '[{}]');
(async () => {
  const s = server();
  for (const f of files) { const pcm = readWav(f); for (const v of variants) { const r = await s.run(pcm, v); const txt = r.segs.map((x) => x.text).join(' '); console.log(f.split('/').pop().padEnd(22), JSON.stringify(v).padEnd(50), JSON.stringify(wer(REF, txt)), r.ms + 'ms'); if (process.env.SHOW) console.log('   ', txt); } }
  s.close();
})();
