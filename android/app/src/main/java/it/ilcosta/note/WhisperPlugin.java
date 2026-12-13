package it.ilcosta.note;

import android.app.DownloadManager;
import android.content.Context;
import android.database.Cursor;
import android.media.AudioFormat;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.net.Uri;
import android.os.PowerManager;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Speech to text on the device with whisper.cpp, built on Registratore Lezioni
 * (github.com/basoxxx/registratore-ai, used with the author's permission): same native bridge,
 * same models, same audio preparation. Nothing leaves the device; the model is downloaded once.
 *
 * Flow: the page hands the audio file over in pieces (upload), then transcribe() decodes it
 * (any format Android reads: webm/opus, m4a, mp3, ogg, wav, and the sound of videos), turns it into
 * 16 kHz mono, and transcribes it in blocks of a few minutes cut in a pause. The text of every block
 * is sent to the page as soon as it is ready ('segments'), with the progress ('progress').
 */
@CapacitorPlugin(name = "Whisper")
public class WhisperPlugin extends Plugin {
    static final String BASE = "https://github.com/ilCosta07/Note-app/releases/download/models/";
    static final String[][] MODELS = {
        // id, file, size
        { "base", "ggml-base-q8_0.bin", "81768585" },
        { "small", "ggml-small-q8_0.bin", "264464607" },
        { "turbo", "ggml-large-v3-turbo-q8_0.bin", "874188075" },
    };
    static final int RATE = 16000;
    /** Blocks of about 5 minutes (cut in the quietest moment of their last 20 seconds). */
    static final int BLOCK = RATE * 300, CUT_WINDOW = RATE * 20;

    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private volatile boolean cancelled = false;
    private long ctx = 0;
    /** The other model kept loaded (live text uses Base for the words and Small to correct each sentence: reloading at
     *  every switch would take seconds). At most two models are kept. */
    private long ctx2 = 0;
    private String ctx2Model = "";
    private String ctxModel = "";

    private File dir() { File d = getContext().getExternalFilesDir("whisper"); if (d != null) d.mkdirs(); return d; }
    private File inDir() { File d = new File(getContext().getCacheDir(), "whisper-in"); d.mkdirs(); return d; }
    private String[] model(String id) { for (String[] m : MODELS) if (m[0].equals(id)) return m; return null; }
    private android.content.SharedPreferences prefs() { return getContext().getSharedPreferences("whisper", Context.MODE_PRIVATE); }
    private DownloadManager dm() { return (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE); }

    /** [{ id, size, state: none|downloading|ready|broken, bytes }] */
    @PluginMethod
    public void models(PluginCall call) {
        JSArray list = new JSArray();
        for (String[] m : MODELS) {
            JSObject o = new JSObject();
            long size = Long.parseLong(m[2]);
            File f = new File(dir(), m[1]);
            String state = f.exists() && f.length() == size ? "ready" : "none";
            long bytes = f.exists() ? f.length() : 0;
            long id = prefs().getLong("dl-" + m[0], -1);
            if (id >= 0) {
                try (Cursor c = dm().query(new DownloadManager.Query().setFilterById(id))) {
                    if (c != null && c.moveToFirst()) {
                        int st = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                        bytes = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                        if (st == DownloadManager.STATUS_SUCCESSFUL) { prefs().edit().remove("dl-" + m[0]).apply(); bytes = f.length(); state = f.length() == size ? "ready" : "broken"; }
                        else if (st == DownloadManager.STATUS_FAILED) { prefs().edit().remove("dl-" + m[0]).apply(); state = "broken"; f.delete(); }
                        else state = "downloading";
                    } else prefs().edit().remove("dl-" + m[0]).apply();
                }
            }
            o.put("id", m[0]); o.put("size", size); o.put("state", state); o.put("bytes", bytes);
            list.put(o);
        }
        JSObject r = new JSObject();
        r.put("models", list);
        r.put("cores", Runtime.getRuntime().availableProcessors());
        call.resolve(r);
    }

    @PluginMethod
    public void download(PluginCall call) {
        String[] m = model(call.getString("id", ""));
        if (m == null) { call.reject("unknown model"); return; }
        if (prefs().getLong("dl-" + m[0], -1) >= 0) { call.resolve(); return; }
        File f = new File(dir(), m[1]);
        if (f.exists()) f.delete();
        boolean wifiOnly = Boolean.TRUE.equals(call.getBoolean("wifiOnly", false));
        DownloadManager.Request req = new DownloadManager.Request(Uri.parse(BASE + m[1]))
            .setTitle(call.getString("title", "Whisper"))
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
            .setDestinationInExternalFilesDir(getContext(), "whisper", m[1])
            .setAllowedOverMetered(!wifiOnly)
            .setAllowedOverRoaming(false);
        prefs().edit().putLong("dl-" + m[0], dm().enqueue(req)).apply();
        call.resolve();
    }

    @PluginMethod
    public void remove(PluginCall call) {
        String[] m = model(call.getString("id", ""));
        if (m == null) { call.reject("unknown model"); return; }
        long id = prefs().getLong("dl-" + m[0], -1);
        if (id >= 0) dm().remove(id);
        prefs().edit().remove("dl-" + m[0]).apply();
        worker.execute(() -> {
            if (ctxModel.equals(m[0]) || ctx2Model.equals(m[0])) freeCtx();
            new File(dir(), m[1]).delete();
            call.resolve();
        });
    }

    /** The audio file, in pieces of base64 (the first with append=false). */
    @PluginMethod
    public void upload(PluginCall call) {
        String name = call.getString("name", "audio").replaceAll("[^A-Za-z0-9._-]", "_");
        boolean append = Boolean.TRUE.equals(call.getBoolean("append", false));
        try (OutputStream out = new FileOutputStream(new File(inDir(), name), append)) {
            out.write(Base64.decode(call.getString("data", ""), Base64.DEFAULT));
            call.resolve();
        } catch (Exception e) { call.reject(e.getMessage()); }
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        cancelled = true;
        try { WhisperLib.requestAbort(true); } catch (Throwable ignored) { }
        call.resolve();
    }

    private void freeCtx() {
        if (ctx != 0) WhisperLib.freeContext(ctx);
        if (ctx2 != 0) WhisperLib.freeContext(ctx2);
        ctx = 0; ctxModel = ""; ctx2 = 0; ctx2Model = "";
    }

    private File vadModel() throws Exception {
        File f = new File(getContext().getFilesDir(), "whisper/silero.bin");
        if (f.exists() && f.length() > 0) return f;
        f.getParentFile().mkdirs();
        try (InputStream in = getContext().getAssets().open("whisper/ggml-silero-v5.1.2.bin"); OutputStream out = new FileOutputStream(f)) {
            byte[] b = new byte[1 << 16]; int n;
            while ((n = in.read(b)) > 0) out.write(b, 0, n);
        }
        return f;
    }

    /** { id, name, model, lang, prompt } → { dur } ; events 'progress' {id, phase, p} and 'segments' {id, segs:[{t0,t1,text}]} */
    @PluginMethod(returnType = PluginMethod.RETURN_PROMISE)
    public void transcribe(PluginCall call) {
        final String jobId = call.getString("id", "");
        final String name = call.getString("name", "audio").replaceAll("[^A-Za-z0-9._-]", "_");
        final String[] m = model(call.getString("model", "small"));
        final String lang = call.getString("lang", "it");
        final String prompt = call.getString("prompt", "");
        // Live text while recording: short pieces, the encoder sized to the piece (see audioCtx in whisper_jni.cpp).
        final boolean live = Boolean.TRUE.equals(call.getBoolean("live", false));
        // Warm-up at the start of a recording: a short noise read without the VAD (which would skip it), so the model,
        // its buffers and the threads are all ready before the first words (on the tablet the first real reading
        // took 8 s when only the model had been loaded).
        final boolean warm = Boolean.TRUE.equals(call.getBoolean("warm", false));
        if (m == null) { call.reject("unknown model"); return; }
        call.setKeepAlive(true);
        worker.execute(() -> {
            // Reset here, when this job really starts: reset on the caller's thread it could undo
            // a "cancel" meant for the job still running before this one.
            cancelled = false;
            PowerManager.WakeLock wl = ((PowerManager) getContext().getSystemService(Context.POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "note:whisper");
            wl.acquire(6 * 60 * 60 * 1000L);
            File src = new File(inDir(), name), pcm = new File(inDir(), name + ".pcm");
            Thread poll = null;
            try {
                File mf = new File(dir(), m[1]);
                if (!mf.exists() || mf.length() != Long.parseLong(m[2])) throw new IllegalStateException("model missing");
                long samples = decode(src, pcm, jobId);
                if (cancelled) throw new InterruptedException("cancelled");
                WhisperLib.load(getContext().getApplicationInfo().nativeLibraryDir);
                if (!m[0].equals(ctxModel)) {
                    if (m[0].equals(ctx2Model)) {
                        // Swap: the one asked for becomes the current one, the other stays loaded.
                        long t = ctx; String tm = ctxModel; ctx = ctx2; ctxModel = ctx2Model; ctx2 = t; ctx2Model = tm;
                    } else {
                        // Keep the current one as the second only for live text (two small models); a long
                        // transcription frees everything first (memory for Large v3 Turbo).
                        if (ctx2 != 0) { WhisperLib.freeContext(ctx2); ctx2 = 0; ctx2Model = ""; }
                        if (live && ctx != 0 && !"turbo".equals(ctxModel)) { ctx2 = ctx; ctx2Model = ctxModel; ctx = 0; ctxModel = ""; }
                        else freeCtx();
                        ctx = WhisperLib.initContext(mf.getAbsolutePath());
                        if (ctx == 0) throw new IllegalStateException("model not loaded");
                        ctxModel = m[0];
                    }
                }
                String vad = warm ? null : vadModel().getAbsolutePath();
                int cores = Runtime.getRuntime().availableProcessors();
                int threads = Math.max(2, Math.min(6, cores - 2));
                int beam = "turbo".equals(m[0]) ? 5 : 1;
                final long[] block = { 0, 0 }; // start, length (samples)
                final long total = samples;
                poll = new Thread(() -> {
                    while (!Thread.currentThread().isInterrupted()) {
                        try { Thread.sleep(700); } catch (InterruptedException e) { return; }
                        double p = (block[0] + block[1] * WhisperLib.progress() / 100.0) / Math.max(1, total);
                        emit("progress", jobId, "text", p);
                    }
                });
                poll.start();
                StringBuilder tail = new StringBuilder();
                try (RandomAccessFile raf = new RandomAccessFile(pcm, "r")) {
                    long pos = 0;
                    while (pos < samples && !cancelled) {
                        long rest = samples - pos;
                        int len = (int) Math.min(rest, BLOCK + CUT_WINDOW / 2);
                        float[] x = read(raf, pos, len);
                        if (rest > len) len = quietestCut(x, BLOCK - CUT_WINDOW, Math.min(x.length, BLOCK + CUT_WINDOW / 2));
                        if (len < RATE / 2 && rest > len) len = Math.min(x.length, BLOCK);
                        float[] b = len == x.length ? x : java.util.Arrays.copyOf(x, len);
                        block[0] = pos; block[1] = len;
                        String pr = (prompt + " " + tail).trim();
                        int n = rms(b, 0, b.length) <= 0.0001f ? 0 : WhisperLib.transcribe(ctx, b, lang, pr.isEmpty() ? null : pr, threads, beam, vad, live && b.length < RATE * 28 ? Math.min(1500, b.length / 320 + 64) : 0);
                        if (n < 0 && cancelled) break;
                        if (n < 0) throw new IllegalStateException("whisper failed");
                        JSArray segs = new JSArray();
                        long off = pos * 1000 / RATE;
                        for (int i = 0; i < n; i++) {
                            String t = new String(WhisperLib.segmentText(ctx, i), StandardCharsets.UTF_8);
                            JSObject s = new JSObject();
                            s.put("t0", off + WhisperLib.segmentT0(ctx, i));
                            s.put("t1", off + WhisperLib.segmentT1(ctx, i));
                            s.put("text", t);
                            segs.put(s);
                            tail.append(' ').append(t.trim());
                        }
                        if (tail.length() > 200) tail.delete(0, tail.length() - 200);
                        JSObject ev = new JSObject();
                        ev.put("id", jobId); ev.put("segs", segs);
                        notifyListeners("segments", ev);
                        pos += len;
                        emit("progress", jobId, "text", (double) pos / Math.max(1, total));
                    }
                }
                if (cancelled) { call.reject("cancelled"); return; }
                JSObject r = new JSObject();
                r.put("dur", samples * 1000 / RATE);
                call.resolve(r);
            } catch (Throwable e) {
                call.reject(cancelled ? "cancelled" : String.valueOf(e.getMessage()));
            } finally {
                if (poll != null) poll.interrupt();
                src.delete(); pcm.delete();
                if (wl.isHeld()) wl.release();
                call.setKeepAlive(false);
            }
        });
    }

    private void emit(String ev, String id, String phase, double p) {
        JSObject o = new JSObject();
        o.put("id", id); o.put("phase", phase); o.put("p", Math.max(0, Math.min(1, p)));
        notifyListeners(ev, o);
    }

    private static float[] read(RandomAccessFile raf, long from, int n) throws Exception {
        byte[] b = new byte[n * 2];
        raf.seek(from * 2);
        raf.readFully(b);
        ByteBuffer bb = ByteBuffer.wrap(b).order(ByteOrder.LITTLE_ENDIAN);
        float[] x = new float[n];
        for (int i = 0; i < n; i++) x[i] = bb.getShort() / 32768f;
        return x;
    }

    static float rms(float[] x, int a, int b) {
        double s = 0;
        for (int i = a; i < b; i++) s += x[i] * x[i];
        return b > a ? (float) Math.sqrt(s / (b - a)) : 0f;
    }

    /** The quietest 50 ms between min and max (from Registratore Lezioni): blocks are cut there, not in a word. */
    static int quietestCut(float[] x, int min, int max) {
        int win = RATE / 20, best = max;
        float bestRms = Float.MAX_VALUE;
        for (int i = Math.max(0, min); i + win <= max; i += win / 2) {
            float r = rms(x, i, i + win);
            if (r < bestRms) { bestRms = r; best = i + win / 2; }
        }
        return Math.max(min, Math.min(max, best));
    }

    /** Any audio (or the sound of a video) → raw 16-bit 16 kHz mono. Returns the number of samples. */
    private long decode(File src, File out, String jobId) throws Exception {
        MediaExtractor ex = new MediaExtractor();
        ex.setDataSource(src.getAbsolutePath());
        int track = -1;
        for (int i = 0; i < ex.getTrackCount(); i++) {
            String mime = ex.getTrackFormat(i).getString(MediaFormat.KEY_MIME);
            if (mime != null && mime.startsWith("audio/")) { track = i; break; }
        }
        if (track < 0) { ex.release(); throw new IllegalStateException("no audio"); }
        ex.selectTrack(track);
        MediaFormat fmt = ex.getTrackFormat(track);
        long durUs = fmt.containsKey(MediaFormat.KEY_DURATION) ? fmt.getLong(MediaFormat.KEY_DURATION) : 0;
        MediaCodec codec = MediaCodec.createDecoderByType(fmt.getString(MediaFormat.KEY_MIME));
        codec.configure(fmt, null, null, 0);
        codec.start();
        int srcRate = fmt.getInteger(MediaFormat.KEY_SAMPLE_RATE), ch = fmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
        int enc = AudioFormat.ENCODING_PCM_16BIT;
        Resampler rs = new Resampler();
        MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        long written = 0, lastEmit = 0;
        boolean inDone = false, outDone = false;
        try (OutputStream os = new BufferedOutputStream(new FileOutputStream(out), 1 << 16)) {
            while (!outDone && !cancelled) {
                if (!inDone) {
                    int ii = codec.dequeueInputBuffer(10_000);
                    if (ii >= 0) {
                        ByteBuffer buf = codec.getInputBuffer(ii);
                        int n = ex.readSampleData(buf, 0);
                        if (n < 0) { codec.queueInputBuffer(ii, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM); inDone = true; }
                        else {
                            codec.queueInputBuffer(ii, 0, n, ex.getSampleTime(), 0);
                            long now = System.currentTimeMillis();
                            if (durUs > 0 && now - lastEmit > 700) { lastEmit = now; emit("progress", jobId, "decode", ex.getSampleTime() / (double) durUs); }
                            ex.advance();
                        }
                    }
                }
                int oi = codec.dequeueOutputBuffer(info, 10_000);
                if (oi == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                    MediaFormat of = codec.getOutputFormat();
                    srcRate = of.getInteger(MediaFormat.KEY_SAMPLE_RATE);
                    ch = of.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
                    if (of.containsKey(MediaFormat.KEY_PCM_ENCODING)) enc = of.getInteger(MediaFormat.KEY_PCM_ENCODING);
                } else if (oi >= 0) {
                    ByteBuffer buf = codec.getOutputBuffer(oi);
                    buf.position(info.offset); buf.limit(info.offset + info.size);
                    buf.order(ByteOrder.LITTLE_ENDIAN);
                    float[] mono;
                    if (enc == AudioFormat.ENCODING_PCM_FLOAT) {
                        java.nio.FloatBuffer fb = buf.asFloatBuffer();
                        int frames = fb.remaining() / ch;
                        mono = new float[frames];
                        for (int f = 0; f < frames; f++) { float s = 0; for (int c = 0; c < ch; c++) s += fb.get(f * ch + c); mono[f] = s / ch; }
                    } else {
                        java.nio.ShortBuffer sb = buf.asShortBuffer();
                        int frames = sb.remaining() / ch;
                        mono = new float[frames];
                        for (int f = 0; f < frames; f++) { float s = 0; for (int c = 0; c < ch; c++) s += sb.get(f * ch + c); mono[f] = s / ch / 32768f; }
                    }
                    float[] r = rs.process(mono, srcRate);
                    byte[] bytes = new byte[r.length * 2];
                    for (int i = 0; i < r.length; i++) {
                        int v = Math.max(-32768, Math.min(32767, Math.round(r[i] * 32767f)));
                        bytes[i * 2] = (byte) v; bytes[i * 2 + 1] = (byte) (v >> 8);
                    }
                    os.write(bytes);
                    written += r.length;
                    codec.releaseOutputBuffer(oi, false);
                    if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) outDone = true;
                }
            }
        } finally {
            try { codec.stop(); } catch (Exception ignored) { }
            codec.release(); ex.release();
        }
        return written;
    }
}
