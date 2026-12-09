// Clearer voice in lessons, all on the device.
// - While recording: low rumble (desks, air conditioning, traffic) and hiss are cut, and the voice is lifted to a
//   normal level even when the teacher is far away (see "microphone sensitivity" below). Settings → Registrazioni.
// - Recordings already made: "Voce più chiara" learns the background noise from the quiet moments and takes it
//   away (spectral gating), then evens out the voice. A cleaned copy is saved; the original is kept, so the
//   recording can always go back as it was.

const get = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
export const getVoiceFilter = () => get('voiceFilter', '1') === '1';
export const setVoiceFilter = (on: boolean) => { try { localStorage.setItem('voiceFilter', on ? '1' : '0'); } catch { /* ignore */ } };

// ---- microphone sensitivity (1.9.04) ----
// The teacher speaks from the desk, without a microphone, metres away from the tablet. On Android the browser's gain
// control lifts the voice only by a fixed 6 dB. So in "Aula" (default) and "Aula grande" its gain control is off and
// the app lifts the voice itself; the system's noise suppression stays on with "Voce più chiara" (tried on the tablet
// and with an Italian lesson: without it the background came up with the voice, only 3 dB below it; with it the
// background is about 17 dB lower and the voice as loud). The app's gain: it measures how loud the speech is (not the
// pauses) and brings it to a normal level, slowly upwards and quickly downwards, with a limiter so a near, loud sound
// is never distorted. In the pauses the gain is kept, so the background noise is not pumped up. "Normale" is the
// microphone exactly as before.
export type MicMode = 'normal' | 'room' | 'far';
export const getMicMode = (): MicMode => { const v = get('micMode', 'room'); return v === 'normal' || v === 'far' ? v : 'room'; };
export const setMicMode = (m: MicMode) => { try { localStorage.setItem('micMode', m); } catch { /* ignore */ } };
/** How much the voice can be lifted (dB), the gain to start from, and how loud the background may become. */
const BOOST: Record<Exclude<MicMode, 'normal'>, { maxDb: number; startDb: number; noiseCap: number }> = {
  room: { maxDb: 36, startDb: 12, noiseCap: 0.03 },
  far: { maxDb: 48, startDb: 18, noiseCap: 0.045 },
};
/** What to ask the microphone for. */
export const micConstraints = (m = getMicMode()): MediaTrackConstraints => m === 'normal'
  ? { echoCancellation: false, noiseSuppression: true, autoGainControl: true }
  : { echoCancellation: false, noiseSuppression: getVoiceFilter(), autoGainControl: false, channelCount: 1 };

// The gain runs on the sound thread (it keeps working with the screen off, where timers slow down).
const AGC_SRC = `class NoteAgc extends AudioWorkletProcessor {
  constructor(o) {
    super(); const p = o.processorOptions;
    this.maxG = Math.pow(10, p.maxDb / 20); this.g = Math.pow(10, p.startDb / 20); this.gs = this.g;
    this.target = 0.08; this.noiseCap = p.noiseCap; this.noise = 0.003; this.speech = 0;
    this.len = Math.round(sampleRate * 0.02); this.sum = 0; this.n = 0; this.lim = 1;
    this.limRel = 1 - Math.exp(-1 / (sampleRate * 0.15)); this.gRel = 1 - Math.exp(-1 / (sampleRate * 0.01)); this.frames = 0;
  }
  frame(r) {
    // Background: follows the quietest moments (down at once, up slowly, about 3 dB a second).
    this.noise = r < this.noise ? Math.max(1e-6, this.noise * 0.6 + r * 0.4) : this.noise * 1.0035;
    this.frames++;
    if (r < this.noise * 2.5 || r < 3e-5) return; // a pause: the gain stays where it is
    this.speech = this.speech ? this.speech * 0.96 + r * 0.04 : r;
    let want = this.target / this.speech;
    want = Math.min(want, this.maxG, this.noiseCap / this.noise);
    want = Math.max(want, 0.25);
    // Up slowly (about a second), down quickly (a tenth of a second); faster in the first two seconds.
    const k = want > this.g ? (this.frames < 100 ? 0.08 : 0.02) : 0.18;
    this.g = Math.exp(Math.log(this.g) + (Math.log(want) - Math.log(this.g)) * k);
  }
  process(inputs, outputs) {
    const inp = inputs[0], out = outputs[0];
    if (!inp || !inp[0] || !out || !out[0]) return true;
    const x = inp[0], y = out[0];
    for (let i = 0; i < x.length; i++) {
      this.sum += x[i] * x[i];
      if (++this.n >= this.len) { this.frame(Math.sqrt(this.sum / this.n)); this.sum = 0; this.n = 0; }
      this.gs += (this.g - this.gs) * this.gRel;
      let v = x[i] * this.gs;
      const a = Math.abs(v) * this.lim;
      if (a > 0.7) this.lim = 0.7 / Math.abs(v); else this.lim += (1 - this.lim) * this.limRel; // -3 dB: room for the Opus encoder, whose peaks can go slightly over the sound it is given
      v *= this.lim;
      y[i] = v > 1 ? 1 : v < -1 ? -1 : v;
    }
    for (let c = 1; c < out.length; c++) out[c].set(y);
    return true;
  }
}
registerProcessor('note-agc', NoteAgc);`;

export interface LiveMic {
  /** The sound to record (null: record the microphone as it is). */
  stream: MediaStream | null;
  /** How loud the sound is now, 0–1 (for the meter on the recording bar). */
  level: () => number;
  close: () => void;
}
/** The microphone's sound made ready to record: the voice lifted (Aula, Aula grande) and/or the voice filter. */
export async function liveMic(input: MediaStream, mode = getMicMode(), filter = getVoiceFilter()): Promise<LiveMic | null> {
  let ctx: AudioContext | null = null;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC();
    // Opened after the microphone (not in the tap itself): it may start paused, and a paused one records silence.
    if (ctx.state === 'suspended') await ctx.resume().catch(() => undefined);
    const src = ctx.createMediaStreamSource(input);
    let out: AudioNode = src;
    if (mode !== 'normal') {
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 85; hp.Q.value = 0.7;
      out.connect(hp); out = hp;
      if (filter) out = voiceBands(ctx, out);
      out = await lift(ctx, out, BOOST[mode]);
    } else if (filter) out = chain(ctx, src);
    const an = ctx.createAnalyser(); an.fftSize = 2048;
    out.connect(an);
    let dest: MediaStreamAudioDestinationNode | null = null;
    if (out !== src) { dest = ctx.createMediaStreamDestination(); out.connect(dest); }
    const buf = new Float32Array(an.fftSize);
    const c = ctx;
    return {
      stream: dest?.stream ?? null,
      level: () => { an.getFloatTimeDomainData(buf); let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i]; return Math.sqrt(s / buf.length); },
      close: () => { try { src.disconnect(); void c.close(); } catch { /* ignore */ } },
    };
  } catch { try { void ctx?.close(); } catch { /* ignore */ } return null; }
}
/** The voice made louder: the gain on the sound thread, or (where that is missing) a fixed lift with a limiter. */
async function lift(ctx: AudioContext, input: AudioNode, b: { maxDb: number; startDb: number; noiseCap: number }): Promise<AudioNode> {
  try {
    if (!ctx.audioWorklet) throw new Error('no worklet');
    const url = URL.createObjectURL(new Blob([AGC_SRC], { type: 'application/javascript' }));
    try { await ctx.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
    const node = new AudioWorkletNode(ctx, 'note-agc', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: b });
    input.connect(node);
    return node;
  } catch {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -45; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.01; comp.release.value = 0.3;
    const g = ctx.createGain(); g.gain.value = Math.pow(10, b.startDb / 20);
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.1;
    input.connect(comp); comp.connect(g); g.connect(lim);
    return lim;
  }
}

/** Hiss cut and consonants a touch clearer (the voice filter, before the voice is lifted). */
function voiceBands(ctx: BaseAudioContext, src: AudioNode): AudioNode {
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7800; lp.Q.value = 0.7;
  const pr = ctx.createBiquadFilter(); pr.type = 'peaking'; pr.frequency.value = 2800; pr.Q.value = 0.9; pr.gain.value = 3;
  src.connect(lp); lp.connect(pr);
  return pr;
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
