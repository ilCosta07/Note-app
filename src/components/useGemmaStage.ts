// What the on-device AI is doing while nothing is written yet (loading the model, reading), in words, updated
// every second: a long wait shows what is happening instead of an endless "thinking".
import { useEffect, useState } from 'react';
import { stageLabel, type GemmaStage } from '../gemma';

export function useGemmaStage(): string {
  const [stage, setStage] = useState<GemmaStage | null>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    const f = (e: Event) => setStage((e as CustomEvent<GemmaStage>).detail);
    addEventListener('gemma-stage', f);
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => { removeEventListener('gemma-stage', f); clearInterval(t); };
  }, []);
  return stageLabel(stage);
}
