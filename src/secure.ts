// Secure folder: notes hidden from the normal list and search, opened with a PIN, password or pattern.
// Notes can also be encrypted (AES-GCM) with a key derived from that secret: then not even the
// sync server can read them, and without the secret they cannot be recovered.
import { useEffect, useState } from 'react';
import { markPrefsChanged } from './prefs';
import { $t } from './i18n';

export type SecretKind = 'pin' | 'password' | 'pattern';
export type AutoLock = 'leave' | '30s' | '1m' | '5m';
export interface SecureConfig {
  kind: SecretKind;
  salt: string;
  verifier: string;
  access: { longpress: boolean; taps: boolean; code: string; visible: boolean };
  autolock: AutoLock;
  /** New notes in the folder are encrypted by default. */
  encryptNew: boolean;
}
export const AUTOLOCK: { id: AutoLock; label: string; ms: number }[] = [
  { id: 'leave', label: $t("Ogni volta che esci dall’app"), ms: 0 },
  { id: '30s', label: $t("Dopo 30 secondi"), ms: 30_000 },
  { id: '1m', label: $t("Dopo 1 minuto"), ms: 60_000 },
  { id: '5m', label: $t("Dopo 5 minuti"), ms: 300_000 },
];

const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// ---- config (synced with the other preferences) ----
let config: SecureConfig | null = (() => { try { return JSON.parse(localStorage.getItem('secureConfig') || 'null'); } catch { return null; } })();
export const getSecureConfig = () => config;
export function setSecureConfig(c: SecureConfig | null, fromSync = false) {
  config = c;
  try { c ? localStorage.setItem('secureConfig', JSON.stringify(c)) : localStorage.removeItem('secureConfig'); } catch { /* ignore */ }
  if (!fromSync) markPrefsChanged();
  emit();
}

// ---- unlock state (memory only) ----
let key: CryptoKey | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export const isUnlocked = () => !!key;
export function useSecure() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((x) => x + 1); subs.add(f); return () => void subs.delete(f); }, []);
  return { config, unlocked: !!key };
}
export const onSecureChange = (f: () => void) => { subs.add(f); return () => void subs.delete(f); };

async function derive(secret: string, salt: Uint8Array) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 210_000 }, base, 512));
  const aes = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const verifier = b64(await crypto.subtle.digest('SHA-256', bits.slice(32)));
  return { aes, verifier };
}

/** First setup, or a new secret (re-encryption of notes is done by the caller). */
export async function createSecret(kind: SecretKind, secret: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const { aes, verifier } = await derive(secret, salt);
  return { kind, salt: b64(salt), verifier, aes };
}

export async function unlock(secret: string) {
  if (!config) return false;
  const { aes, verifier } = await derive(secret, unb64(config.salt));
  if (verifier !== config.verifier) return false;
  key = aes;
  emit();
  return true;
}
export function lock() {
  if (!key) return;
  key = null;
  emit();
}
export const setKey = (k: CryptoKey | null) => { key = k; emit(); };
export const getKey = () => key;

// ---- encryption of note contents ----
export interface Sealed { iv: string; data: string }
export async function seal(value: unknown, k = key): Promise<Sealed> {
  if (!k) throw new Error($t("Cartella sicura bloccata"));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(JSON.stringify(value)));
  return { iv: b64(iv), data: b64(data) };
}
export async function open<T>(s: Sealed, k = key): Promise<T> {
  if (!k) throw new Error($t("Cartella sicura bloccata"));
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(s.iv) }, k, unb64(s.data));
  return JSON.parse(new TextDecoder().decode(plain));
}

// ---- automatic lock ----
let hiddenAt = 0;
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!key || !config) return;
    const ms = AUTOLOCK.find((a) => a.id === config!.autolock)?.ms ?? 0;
    if (document.hidden) {
      hiddenAt = Date.now();
      // A moment later, so the note being edited is saved (and encrypted) first.
      if (ms === 0) setTimeout(lock, 300);
    } else if (hiddenAt && Date.now() - hiddenAt >= ms) lock();
  });
}

// ---- fingerprint (Android): the folder code is kept in the phone's protected storage ----
const BIO_KEY = 'secureFolderSecret';
export async function biometricAvailable() {
  try {
    const { Capacitor } = await import('@capacitor/core');
    if (!Capacitor.isNativePlatform()) return false;
    const { BiometricAuth } = await import('@aparajita/capacitor-biometric-auth');
    return (await BiometricAuth.checkBiometry()).isAvailable;
  } catch { return false; }
}
export const biometricOn = () => { try { return localStorage.getItem('secureBio') === '1'; } catch { return false; } };
/** Turn on: needs the folder code once (checked), then it is stored protected by the device. */
export async function enableBiometric(secret: string) {
  if (!(await unlock(secret))) return false;
  const { SecureStorage } = await import('@aparajita/capacitor-secure-storage');
  await SecureStorage.set(BIO_KEY, secret);
  try { localStorage.setItem('secureBio', '1'); } catch { /* ignore */ }
  return true;
}
export async function disableBiometric() {
  try { const { SecureStorage } = await import('@aparajita/capacitor-secure-storage'); await SecureStorage.remove(BIO_KEY); } catch { /* ignore */ }
  try { localStorage.removeItem('secureBio'); } catch { /* ignore */ }
}
export async function unlockWithBiometric() {
  const { BiometricAuth } = await import('@aparajita/capacitor-biometric-auth');
  await BiometricAuth.authenticate({ reason: $t("Apri la cartella sicura"), cancelTitle: $t("Annulla"), allowDeviceCredential: false, androidTitle: $t("Cartella sicura"), androidSubtitle: $t("Usa l’impronta digitale") });
  const { SecureStorage } = await import('@aparajita/capacitor-secure-storage');
  const secret = (await SecureStorage.get(BIO_KEY)) as string | null;
  if (!secret) throw new Error($t("Impronta non configurata"));
  return unlock(secret);
}
