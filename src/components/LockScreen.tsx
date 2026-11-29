import { useState } from 'react';
import { checkPin } from '../settings';
import { $t } from '../i18n';

export default function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);

  const press = async (d: string) => {
    const next = (pin + d).slice(0, 8);
    setPin(next);
    setError(false);
    if (next.length >= 4 && (await checkPin(next))) onUnlock();
    else if (next.length === 8) { setError(true); setPin(''); }
  };

  return (
    <div className="lock">
      <h1>{$t("Note")}</h1>
      <p>{error ? $t("PIN errato") : $t("Inserisci il PIN")}</p>
      <div className="pin-dots">{Array.from({ length: Math.max(4, pin.length) }, (_, i) => <span key={i} className={i < pin.length ? 'on' : ''} />)}</div>
      <div className="keypad">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k, i) =>
          k === '' ? <span key={i} /> : (
            <button key={i} onClick={() => (k === '⌫' ? setPin(pin.slice(0, -1)) : press(k))}>{k}</button>
          ),
        )}
      </div>
    </div>
  );
}
