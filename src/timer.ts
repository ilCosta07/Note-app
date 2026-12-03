// Study timer: sequences of named steps (study / break), e.g. "25 min Ripasso, 5 min Pausa, 15 min Esercizi".
import { useEffect, useState } from 'react';
import { markPrefsChanged } from './prefs';
import { $t } from './i18n';
import { logMinutes } from './studylog';

export interface Step { label: string; min: number; kind: 'study' | 'break' }
export interface Sequence { id: string; name: string; steps: Step[]; repeat: number; preset?: boolean }

const S = (label: string, min: number): Step => ({ label, min, kind: 'study' });
const B = (label: string, min: number): Step => ({ label, min, kind: 'break' });
export const PRESETS: Sequence[] = [
  { id: 'pomodoro', name: $t("Pomodoro"), preset: true, repeat: 1, steps: [S($t("Studio"), 25), B($t("Pausa"), 5), S($t("Studio"), 25), B($t("Pausa"), 5), S($t("Studio"), 25), B($t("Pausa"), 5), S($t("Studio"), 25), B($t("Pausa lunga"), 15)] },
  { id: 'pomodoro-extra', name: $t("Pomodoro extra"), preset: true, repeat: 1, steps: [...Array.from({ length: 6 }, () => [S($t("Studio"), 25), B($t("Pausa"), 5)]).flat().slice(0, -1), B($t("Pausa lunga"), 30)] },
  { id: 'focus', name: $t("Concentrazione (50/10)"), preset: true, repeat: 3, steps: [S($t("Studio"), 50), B($t("Pausa"), 10)] },
  { id: 'deep', name: $t("Lavoro profondo (90/20)"), preset: true, repeat: 2, steps: [S($t("Studio"), 90), B($t("Pausa"), 20)] },
];

// ---- own sequences (synced) ----
let custom: Sequence[] = (() => { try { return JSON.parse(localStorage.getItem('timerSeqs') || '[]'); } catch { return []; } })();
export const getCustomSeqs = () => custom;
export function setCustomSeqs(s: Sequence[], fromSync = false) {
  custom = s;
  try { localStorage.setItem('timerSeqs', JSON.stringify(s)); } catch { /* ignore */ }
  if (!fromSync) markPrefsChanged();
  emit();
}

// ---- running timer (survives closing the app) ----
export interface Run { seq: Sequence; i: number; endsAt: number; pausedLeft?: number }
let run: Run | null = (() => { try { return JSON.parse(localStorage.getItem('timerRun') || 'null'); } catch { return null; } })();
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const persist = () => { try { localStorage.setItem('timerRun', JSON.stringify(run)); } catch { /* ignore */ } watch(); emit(); };
/** A timer running: checked every second (and the screens showing it redrawn); nothing wakes the app otherwise (battery). */
const ticking = () => !!run && !run.pausedLeft;
let clock = 0;
function watch() {
  if (typeof window === 'undefined') return;
  if (ticking() && !clock) clock = window.setInterval(() => { if (run && !run.pausedLeft && Date.now() >= run.endsAt) { chime(); next(); } emit(); }, 1000);
  else if (!ticking() && clock) { clearInterval(clock); clock = 0; }
}
export const allSteps = (s: Sequence) => Array.from({ length: Math.max(1, s.repeat) }, () => s.steps).flat();
export const getRun = () => run;
export function useTimer() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((x) => x + 1); subs.add(f); return () => void subs.delete(f); }, []);
  return run;
}
export function start(seq: Sequence) { run = { seq, i: 0, endsAt: Date.now() + allSteps(seq)[0].min * 60_000 }; persist(); }
/** Minutes of study done in the current step (breaks do not count), for the statistics. */
function logStep() {
  if (!run) return;
  const st = allSteps(run.seq)[run.i];
  if (st?.kind !== 'study') return;
  const left = run.pausedLeft ?? Math.max(0, run.endsAt - Date.now());
  logMinutes((st.min * 60_000 - left) / 60_000);
}
export function stop() { logStep(); run = null; persist(); }
export function pause() { if (run && !run.pausedLeft) { run = { ...run, pausedLeft: run.endsAt - Date.now() }; persist(); } }
export function resume() { if (run?.pausedLeft) { run = { ...run, endsAt: Date.now() + run.pausedLeft, pausedLeft: undefined }; persist(); } }
export function next() {
  if (!run) return;
  logStep();
  const steps = allSteps(run.seq);
  if (run.i + 1 >= steps.length) { run = null; persist(); chime(3); return; }
  run = { ...run, i: run.i + 1, endsAt: Date.now() + steps[run.i + 1].min * 60_000, pausedLeft: undefined };
  persist();
}
export const left = (r: Run) => Math.max(0, r.pausedLeft ?? r.endsAt - Date.now());

/** Short sound + vibration when a step ends. */
export function chime(times = 2) {
  try {
    const ctx = new AudioContext();
    for (let k = 0; k < times; k++) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
      const t = ctx.currentTime + k * 0.35;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      o.start(t); o.stop(t + 0.32);
    }
  } catch { /* no sound */ }
  try { navigator.vibrate?.([200, 120, 200]); } catch { /* ignore */ }
}
// Advance automatically when a step's time is up (also for a timer left running when the app was closed).
watch();
