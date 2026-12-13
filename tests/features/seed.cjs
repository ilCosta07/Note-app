// Runs in the page: fills IndexedDB 'note-app' with generated notes.
exports.seed = (page, cfg) => page.evaluate((cfg) => new Promise((res, rej) => {
  const rnd = (a, b) => a + Math.random() * (b - a);
  const words = 'cellula mitocondrio energia derivata integrale funzione storia impero romano verbo inglese teorema pitagora acido base reazione legge newton forza massa accelerazione'.split(' ');
  const txt = (n) => Array.from({ length: n }, () => words[(Math.random() * words.length) | 0]).join(' ');
  const stroke = (pts) => { const a = []; let x = rnd(40, 500), y = rnd(40, 800); for (let i = 0; i < pts; i++) { x += rnd(-3, 4); y += rnd(-3, 3); a.push(+x.toFixed(2), +y.toFixed(2), 0.5); } return { tool: 'pen', color: 'ink', size: 1.5, pressure: true, pts: a }; };
  const ink = (pages, spp, pts) => ({ id: crypto.randomUUID(), type: 'ink', paper: { kind: 'grid', spacing: 5, bg: '#ffffff', line: 'auto', margin: false }, format: 'A4', landscape: false, layers: [{ id: 'base', name: 'Livello 1', visible: true, opacity: 1 }], activeLayer: 'base', pages: Array.from({ length: pages }, () => ({ id: crypto.randomUUID(), strokes: Array.from({ length: spp }, () => stroke(pts)) })) });
  const now = Date.now(); const notes = [];
  for (let i = 0; i < cfg.text; i++) notes.push({ id: crypto.randomUUID(), title: 'Testo ' + i + ' ' + txt(2), blocks: [{ id: crypto.randomUUID(), type: 'text', text: txt(cfg.textWords || 200) }], tags: i % 7 ? [] : ['tag' + (i % 5)], color: 'none', pinned: i % 50 === 0, createdAt: now - i * 6e4, updatedAt: now - i * 6e4, deletedAt: null, dirty: 0 });
  for (let i = 0; i < cfg.ink; i++) notes.push({ id: cfg.inkId && i === 0 ? cfg.inkId : crypto.randomUUID(), title: (cfg.inkTitle || 'Mano ') + i, blocks: [ink(cfg.pages, cfg.spp, cfg.pts)], tags: [], color: 'none', pinned: false, createdAt: now - i * 3e4 + 1, updatedAt: now - i * 3e4 + (cfg.inkFirst ? 1e7 : 1), deletedAt: null, dirty: 0 });
  const q = indexedDB.open('note-app');
  q.onerror = () => rej(q.error);
  q.onsuccess = () => { const tx = q.result.transaction('notes', 'readwrite'); const st = tx.objectStore('notes'); for (const n of notes) st.put(n); tx.oncomplete = () => { q.result.close(); res(notes.length); }; tx.onerror = () => rej(tx.error); };
}), cfg);
