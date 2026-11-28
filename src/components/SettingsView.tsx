import { useState } from 'react';
import { db, type Note } from '../db';
import { getTheme, hasPin, setPin, setTheme, type Theme } from '../settings';

export default function SettingsView({ onBack }: { onBack: () => void }) {
  const [theme, setT] = useState<Theme>(getTheme());
  const [pinOn, setPinOn] = useState(hasPin());
  const [msg, setMsg] = useState('');

  const choose = (t: Theme) => { setTheme(t); setT(t); };

  const newPin = async () => {
    const a = prompt('Nuovo PIN (da 4 a 8 cifre)');
    if (!a) return;
    if (!/^\d{4,8}$/.test(a)) return alert('Il PIN deve avere da 4 a 8 cifre.');
    if (prompt('Ripeti il PIN') !== a) return alert('I due PIN non coincidono.');
    await setPin(a);
    setPinOn(true);
    setMsg('PIN impostato.');
  };
  const removePin = async () => { await setPin(null); setPinOn(false); setMsg('PIN rimosso.'); };

  const exportAll = async () => {
    const notes = await db.notes.toArray();
    const blob = new Blob([JSON.stringify({ app: 'note-app', version: 1, notes }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `note-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const importAll = async (f: File) => {
    try {
      const data = JSON.parse(await f.text());
      const notes: Note[] = data.notes;
      if (!Array.isArray(notes)) throw new Error();
      // Keep whichever copy of a note is newer.
      const existing = new Map((await db.notes.toArray()).map((n) => [n.id, n]));
      const toPut = notes.filter((n) => !existing.has(n.id) || existing.get(n.id)!.updatedAt < n.updatedAt).map((n) => ({ ...n, dirty: 1 as const }));
      await db.notes.bulkPut(toPut);
      setMsg(`Importate ${toPut.length} note.`);
    } catch {
      setMsg('File non valido.');
    }
  };

  return (
    <div className="screen">
      <header className="bar">
        <button className="icon" onClick={onBack} aria-label="Indietro">←</button>
        <h1>Impostazioni</h1>
      </header>
      <main className="page settings">
        <section>
          <h2>Tema</h2>
          <div className="seg">
            {(['system', 'light', 'dark'] as Theme[]).map((t) => (
              <button key={t} className={theme === t ? 'on' : ''} onClick={() => choose(t)}>
                {t === 'system' ? 'Automatico' : t === 'light' ? 'Chiaro' : 'Scuro'}
              </button>
            ))}
          </div>
        </section>
        <section>
          <h2>Blocco con PIN</h2>
          <p className="muted small">Il PIN vale solo su questo dispositivo. L'app si blocca all'avvio e dopo un minuto in background.</p>
          {pinOn ? (
            <div className="row"><button className="btn" onClick={newPin}>Cambia PIN</button><button className="btn" onClick={removePin}>Rimuovi PIN</button></div>
          ) : (
            <button className="btn" onClick={newPin}>Imposta PIN</button>
          )}
        </section>
        <section>
          <h2>Backup</h2>
          <p className="muted small">Salva tutte le note in un file, o ripristinale da un backup.</p>
          <div className="row">
            <button className="btn" onClick={exportAll}>Esporta</button>
            <label className="btn">Importa<input type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && importAll(e.target.files[0])} /></label>
          </div>
        </section>
        <section>
          <h2>Sincronizzazione</h2>
          <p className="muted small">In arrivo: accesso con Google e sincronizzazione tra telefono, tablet e computer.</p>
        </section>
        {msg && <p className="toast">{msg}</p>}
      </main>
    </div>
  );
}
