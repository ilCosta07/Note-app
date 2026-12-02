// Clearer voice in lessons, all on the device.
// - While recording: low rumble (desks, air conditioning, traffic) and hiss are cut, and a gentle compressor
//   brings a far voice (the teacher at the front) closer to a near one. Turned off in Settings → Registrazioni.
// - Recordings already made: "Voce più chiara" learns the background noise from the quiet moments and takes it
//   away (spectral gating), then evens out the voice. A cleaned copy is saved; the original is kept, so the
//   recording can always go back as it was.

const get = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
export const getVoiceFilter = () => get('voiceFilter', '1') === '1';
export const setVoiceFilter = (on: boolean) => { try { localStorage.setItem('voiceFilter', on ? '1' : '0'); } catch { /* ignore */ } };

/** The microphone's sound through the voice filter: record `stream`, and call `close` when done. */
export function liveVoiceFilter(input: MediaStream): { stream: MediaStream; close: () => void } | null {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    const src = ctx.createMediaStreamSource(input);
    const out = chain(ctx, src);
    const dest = ctx.createMediaStreamDestination();
    out.connect(dest);
    return { stream: dest.stream, close: () => { try { src.disconnect(); void ctx.close(); } catch { /* ignore */ } } };
  } catch { return null; }
}

/** High-pass (rumble), low-pass (hiss), a gentle compressor and a little gain: speech stays, noise goes down. */
function chain(ctx: BaseAudioContext, src: AudioNode): AudioNode {
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 85; hp.Q.value = 0.7;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7800; lp.Q.value = 0.7;
  // Presence: the band where consonants live, a touch louder (words easier to tell apart).
  const pr = ctx.createBiquadFilter(); pr.type = 'peaking'; pr.frequency.value = 2800; pr.Q.value = 0.9; pr.gain.value = 3;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -30; comp.knee.value = 12; comp.ratio.value = 3.5; comp.attack.value = 0.01; comp.release.value = 0.25;
  const gain = ctx.createGain(); gain.gain.value = 1.6;
  src.connect(hp); hp.connect(lp); lp.connect(pr); pr.connect(comp); comp.connect(gain);
  return gain;
}

// ---- cleaning a recording already made ----
const RATE = 16000, N = 512, HOP = 128;

/** In-place radix-2 FFT (re, im of length N). */
function fft(re: Float32Array, im: Float32Array, inv = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = ((inv ? 2 : -2) * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k], ui = im[i + k];
        const vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
  if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

/**
 * Background noise taken away: the noise of each frequency is learnt from the quietest moments, and what is not
 * clearly above it is turned down (never to silence: speech must not sound "underwater"). 16 kHz mono in and out.
 */
export async function denoise(pcm: Float32Array, onProgress?: (p: number) => void): Promise<Float32Array> {
  const frames = Math.max(1, Math.floor((pcm.length - N) / HOP) + 1);
  const win = new Float32Array(N); for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  const B = N / 2 + 1;
  // 1. Noise profile: for each frequency, a low percentile of its level over a sample of frames.
  const step = Math.max(1, Math.floor(frames / 3000));
  const sample: Float32Array[] = Array.from({ length: B }, () => new Float32Array(Math.ceil(frames / step)));
  const re = new Float32Array(N), im = new Float32Array(N);
  let s = 0;
  for (let f = 0; f < frames; f += step, s++) {
    for (let i = 0; i < N; i++) { re[i] = (pcm[f * HOP + i] ?? 0) * win[i]; im[i] = 0; }
    fft(re, im);
    for (let k = 0; k < B; k++) sample[k][s] = Math.hypot(re[k], im[k]);
  }
  const noise = new Float32Array(B);
  for (let k = 0; k < B; k++) { const v = sample[k].subarray(0, s).sort(); noise[k] = v[Math.floor(s * 0.12)] ?? 0; }
  // 2. Each frame: gain per frequency, smoothed over time (no "musical" chirps), then put back together.
  const out = new Float32Array(pcm.length);
  // The window overlap is the same everywhere: its weight is a small table repeating every HOP samples
  // (no second array as long as the recording: an hour of audio is 230 MB per array).
  const wsq = new Float32Array(HOP);
  for (let i = 0; i < N; i++) wsq[i % HOP] += win[i] * win[i];
  const normAt = (j: number) => {
    const last = (frames - 1) * HOP;
    if (j >= N - HOP && j < last + HOP) return wsq[j % HOP]; // fully covered
    let t = 0; // the edges: only the frames that reach this sample
    for (let f = Math.max(0, Math.ceil((j - N + 1) / HOP)); f < frames && f * HOP <= j; f++) { const w = win[j - f * HOP]; t += w * w; }
    return t;
  };
  const prevG = new Float32Array(B).fill(1);
  const FLOOR = 0.18, OVER = 1.8;
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < N; i++) { re[i] = (pcm[f * HOP + i] ?? 0) * win[i]; im[i] = 0; }
    fft(re, im);
    for (let k = 0; k < B; k++) {
      const mag = Math.hypot(re[k], im[k]) || 1e-9;
      let g = Math.max(FLOOR, 1 - (OVER * noise[k]) / mag);
      g = Math.max(g, prevG[k] * 0.6); // fast attack, slower release
      prevG[k] = g;
      re[k] *= g; im[k] *= g;
      if (k > 0 && k < N / 2) { re[N - k] = re[k]; im[N - k] = -im[k]; }
    }
    fft(re, im, true);
    for (let i = 0; i < N; i++) { const j = f * HOP + i; if (j < out.length) out[j] += re[i] * win[i]; }
    if (f % 4000 === 0) { onProgress?.(f / frames); await new Promise((r) => setTimeout(r, 0)); }
  }
  for (let i = 0; i < out.length; i++) { const w = normAt(i); out[i] = w > 1e-6 ? out[i] / w : 0; }
  onProgress?.(1);
  return out;
}

/** A recording made clearer: decoded at 16 kHz, noise taken away, voice evened out; returned as a WAV file. */
export async function cleanRecording(blob: Blob, onProgress?: (p: number) => void): Promise<Blob> {
  // Each long array is let go as soon as it is not needed (long lessons: hundreds of MB each on a phone).
  const decodeMono = async () => {
    const dec = new OfflineAudioContext(1, 1, RATE);
    const buf = await dec.decodeAudioData(await blob.arrayBuffer());
    if (buf.numberOfChannels === 1) return buf.getChannelData(0); // already mono (decoded at 16 kHz mono): no copy
    const n = buf.length, ch = buf.numberOfChannels;
    const mono = new Float32Array(n);
    for (let c = 0; c < ch; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) mono[i] += d[i] / ch; }
    return mono;
  };
  const cleanOf = async () => denoise(await decodeMono(), (p) => onProgress?.(p * 0.85));
  let clean: Float32Array | null = await cleanOf();
  const n = clean.length;
  // Then the same voice chain as while recording (rumble, hiss, compressor).
  const off = new OfflineAudioContext(1, n, RATE);
  const ab = off.createBuffer(1, n, RATE); ab.copyToChannel(clean, 0);
  clean = null;
  const src = off.createBufferSource(); src.buffer = ab;
  chain(off, src).connect(off.destination);
  src.start();
  const done = await off.startRendering();
  onProgress?.(1);
  const { wav16k } = await import('./transcribe');
  return new Blob([wav16k(done.getChannelData(0))], { type: 'audio/wav' });
}
