// Android: a notification keeps the app working while it records or transcribes, also with the screen
// off or another app in front (android/.../KeepAliveService.java). Elsewhere it does nothing.
import { Capacitor, registerPlugin } from '@capacitor/core';

interface KeepAliveNative {
  set(o: { kind: 'rec' | 'stt'; text?: string | null; paused?: boolean }): Promise<void>;
  ask(): Promise<void>;
  addListener(ev: 'action', f: (e: { action: 'pause' | 'resume' | 'stop' | 'mark' }) => void): Promise<unknown>;
}
const on = Capacitor.getPlatform() === 'android';
const K = registerPlugin<KeepAliveNative>('KeepAlive');

export const keepAlive = (kind: 'rec' | 'stt', text: string | null, paused = false) => { if (on) void K.set({ kind, text, paused }).catch(() => {}); };
/** Android 13+ asks once for the notification. */
export const askNotify = async () => { if (on) await K.ask().catch(() => {}); };
export function onNotifyAction(f: (a: 'pause' | 'resume' | 'stop' | 'mark') => void) { if (on) void K.addListener('action', (e) => f(e.action)); }
