package it.ilcosta.note;

import android.app.ActivityManager;
import android.app.DownloadManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.ai.edge.litertlm.Backend;
import com.google.ai.edge.litertlm.Content;
import com.google.ai.edge.litertlm.Contents;
import com.google.ai.edge.litertlm.Conversation;
import com.google.ai.edge.litertlm.ConversationConfig;
import com.google.ai.edge.litertlm.Engine;
import com.google.ai.edge.litertlm.EngineConfig;
import com.google.ai.edge.litertlm.Message;
import com.google.ai.edge.litertlm.MessageCallback;
import com.google.ai.edge.litertlm.SamplerConfig;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Gemma 4 E2B on the device (LiteRT-LM): reads handwritten exercises from a picture and explains steps.
 * The model (about 2.6 GB) is downloaded once on request, checked against its SHA-256, and then
 * everything runs offline. Nothing is sent anywhere.
 */
@CapacitorPlugin(name = "Gemma")
public class GemmaPlugin extends Plugin {
    // The official, openly licensed (Apache 2.0) model file (litert-community, revision 2e12bfd8), kept in this
    // app's own "models" release in two pieces (GitHub takes files up to 2 GB): they are downloaded one after the
    // other, joined on the device and checked against the SHA-256 of the whole file.
    static final String FILE = "gemma-4-E2B-it.litertlm";
    static final String BASE = "https://github.com/ilCosta07/Note-app/releases/download/models/";
    static final long PART1 = 1900L * 1024 * 1024;
    static final long SIZE = 2588147712L;
    static final String SHA256 = "181938105e0eefd105961417e8da75903eacda102c4fce9ce90f50b97139a63c";

    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private volatile Engine engine;
    private String backendUsed = "";
    private volatile Conversation running;
    /** The model takes from 1 to 3 GB of memory while loaded: it is let go after 10 minutes without questions, or
     *  1 minute after the app went to the background (Android would otherwise close the whole app sooner, and the
     *  notes would start from scratch). It loads again by itself at the next question. */
    // 1.9.07: the model (over 2 GB) is let go after 3 idle minutes (it was 10: memory stayed above 3 GB after the AI).
    static final long IDLE_MS = 3 * 60_000L, BACKGROUND_MS = 60_000L;
    private final Handler idle = new Handler(Looper.getMainLooper());
    private volatile boolean inBackground = false;
    private final Runnable freeIdle = () -> worker.execute(() -> { if (running == null && engine != null) closeEngine(); });
    private void freeLater() { idle.removeCallbacks(freeIdle); if (engine != null) idle.postDelayed(freeIdle, inBackground ? BACKGROUND_MS : IDLE_MS); }
    @Override protected void handleOnStop() { super.handleOnStop(); inBackground = true; freeLater(); }
    @Override protected void handleOnStart() { super.handleOnStart(); inBackground = false; freeLater(); }
    /** The engine was made with the picture reader (only needed for pictures: it is big and slow to load). */
    private boolean engineVision = false;
    /** The call waiting for the answer being written, what was written so far, and whether it was let go. */
    private PluginCall runningCall;
    private StringBuilder runningText;
    private java.util.concurrent.atomic.AtomicBoolean runningDone;
    private volatile boolean verifying = false;

    private SharedPreferences prefs() { return getContext().getSharedPreferences("gemma", Context.MODE_PRIVATE); }
    private File modelFile() { return new File(getContext().getExternalFilesDir("models"), FILE); }

    private long totalRamMb() {
        ActivityManager am = (ActivityManager) getContext().getSystemService(Context.ACTIVITY_SERVICE);
        ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
        am.getMemoryInfo(mi);
        return mi.totalMem / (1024 * 1024);
    }

    private boolean supported() {
        boolean arm64 = false;
        for (String abi : Build.SUPPORTED_ABIS) if ("arm64-v8a".equals(abi) || "x86_64".equals(abi)) arm64 = true;
        return arm64 && totalRamMb() >= 5500;
    }

    /** { supported, ramMb, state: none|downloading|verifying|ready|broken, bytes, total, loaded, backend } */
    @PluginMethod
    public void status(PluginCall call) {
        JSObject r = new JSObject();
        r.put("supported", supported());
        r.put("ramMb", totalRamMb());
        r.put("total", SIZE);
        r.put("loaded", engine != null);
        r.put("backend", backendUsed);
        r.put("cpu", prefs().getBoolean("cpu", false));
        String last = prefs().getString("lastError", "");
        if (!last.isEmpty()) r.put("lastError", last);
        File f = modelFile();
        long id = prefs().getLong("downloadId", -1);
        String state = "none";
        long bytes = f.exists() ? f.length() : 0;
        if (id >= 0) {
            DownloadManager dm = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
            try (Cursor c = dm.query(new DownloadManager.Query().setFilterById(id))) {
                if (c != null && c.moveToFirst()) {
                    int st = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                    bytes = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                    int part = prefs().getInt("part", 0);
                    if (part == 2) bytes += PART1;
                    if (st == DownloadManager.STATUS_SUCCESSFUL && part == 1) {
                        enqueuePart(2);
                        state = "downloading";
                    } else if (st == DownloadManager.STATUS_SUCCESSFUL && part == 2) {
                        prefs().edit().remove("downloadId").remove("part").apply();
                        joinAsync();
                        state = "verifying";
                    } else if (st == DownloadManager.STATUS_SUCCESSFUL) {
                        prefs().edit().remove("downloadId").apply();
                        bytes = f.length();
                    } else if (st == DownloadManager.STATUS_FAILED) {
                        prefs().edit().remove("downloadId").apply();
                        r.put("error", "download " + c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON)));
                        state = "broken";
                    } else {
                        state = "downloading";
                        r.put("paused", st == DownloadManager.STATUS_PAUSED);
                    }
                } else prefs().edit().remove("downloadId").apply();
            }
        }
        if (joining) state = "verifying";
        else if (!"downloading".equals(state) && !"verifying".equals(state) && !f.exists() && !prefs().getBoolean("failed", false) && partFile(2).exists() && partFile(1).exists() && partFile(1).length() + partFile(2).length() == SIZE) { joinAsync(); state = "verifying"; }
        if (!"downloading".equals(state) && !"verifying".equals(state) && f.exists()) {
            if (verifying) state = "verifying";
            else if (prefs().getBoolean("verified", false) && f.length() == SIZE) state = "ready";
            else if (f.length() == SIZE) { state = "verifying"; verifyAsync(); }
            else state = "broken";
        }
        // The pieces could not be joined (storage full) or the file was damaged: said once, not retried in a loop;
        // "Scarica" again starts over.
        if ("none".equals(state) && prefs().getBoolean("failed", false)) state = "broken";
        r.put("state", state);
        r.put("bytes", bytes);
        call.resolve(r);
    }

    private void verifyAsync() {
        if (verifying) return;
        verifying = true;
        worker.execute(() -> {
            boolean ok = false;
            try (InputStream in = new FileInputStream(modelFile())) {
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                byte[] buf = new byte[1 << 20];
                int n;
                while ((n = in.read(buf)) > 0) md.update(buf, 0, n);
                StringBuilder sb = new StringBuilder();
                for (byte b : md.digest()) sb.append(String.format("%02x", b));
                ok = SHA256.equals(sb.toString());
            } catch (Exception ignored) { }
            if (!ok) modelFile().delete();
            prefs().edit().putBoolean("verified", ok).putBoolean("failed", !ok).apply();
            verifying = false;
        });
    }

    /** Start (or resume) the download. wifiOnly: true = only on Wi-Fi / unmetered networks. */
    @PluginMethod
    public void download(PluginCall call) {
        if (!supported()) { call.reject("unsupported"); return; }
        if (prefs().getLong("downloadId", -1) >= 0) { call.resolve(); return; }
        prefs().edit().remove("failed").apply();
        File f = modelFile();
        if (f.exists() && f.length() != SIZE) f.delete();
        if (f.exists()) { call.resolve(); return; }
        boolean wifiOnly = Boolean.TRUE.equals(call.getBoolean("wifiOnly", true));
        prefs().edit().putBoolean("wifiOnly", wifiOnly).putString("desc", call.getString("description", "AI model")).apply();
        // A first piece already there (the download was interrupted after it): go on with the second.
        int part = partFile(1).exists() && partFile(1).length() == PART1 ? 2 : 1;
        enqueuePart(part);
        call.resolve();
    }

    private File partFile(int n) { return new File(getContext().getExternalFilesDir("models"), FILE + ".part" + n); }

    private void enqueuePart(int n) {
        File pf = partFile(n);
        if (pf.exists()) pf.delete();
        DownloadManager.Request req = new DownloadManager.Request(Uri.parse(BASE + FILE + ".part" + n))
            .setTitle("Gemma (" + n + "/2)")
            .setDescription(prefs().getString("desc", "AI model"))
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
            .setDestinationInExternalFilesDir(getContext(), "models", FILE + ".part" + n)
            .setAllowedOverMetered(!prefs().getBoolean("wifiOnly", true))
            .setAllowedOverRoaming(false);
        DownloadManager dm = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
        long id = dm.enqueue(req);
        prefs().edit().putLong("downloadId", id).putInt("part", n).putBoolean("verified", false).apply();
    }

    private volatile boolean joining = false;
    /** Both pieces downloaded: one file again, then the usual check. */
    private void joinAsync() {
        if (joining) return;
        joining = true;
        worker.execute(() -> {
            File out = modelFile(), tmp = new File(out.getPath() + ".tmp");
            try (java.io.OutputStream os = new java.io.FileOutputStream(tmp)) {
                byte[] buf = new byte[1 << 20];
                for (int n = 1; n <= 2; n++) {
                    try (InputStream in = new FileInputStream(partFile(n))) { int k; while ((k = in.read(buf)) > 0) os.write(buf, 0, k); }
                }
            } catch (Exception e) { tmp.delete(); prefs().edit().putBoolean("failed", true).apply(); joining = false; return; }
            if (tmp.length() == SIZE && tmp.renameTo(out)) { partFile(1).delete(); partFile(2).delete(); }
            else { tmp.delete(); prefs().edit().putBoolean("failed", true).apply(); }
            joining = false;
        });
    }

    /** Stop a download, or remove the model from the device. */
    @PluginMethod
    public void remove(PluginCall call) {
        long id = prefs().getLong("downloadId", -1);
        if (id >= 0) ((DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE)).remove(id);
        worker.execute(() -> {
            closeEngine();
            modelFile().delete();
            partFile(1).delete(); partFile(2).delete();
            prefs().edit().remove("downloadId").remove("part").putBoolean("verified", false).apply();
            call.resolve();
        });
    }

    private void closeEngine() {
        try { if (running != null) running.close(); } catch (Exception ignored) { }
        running = null;
        try { if (engine != null) engine.close(); } catch (Exception ignored) { }
        engine = null;
        backendUsed = "";
        engineVision = false;
        System.gc(); // gives back the Java side of the buffers at once
    }

    /** Load the model into memory (GPU when possible, otherwise CPU). Takes from a few seconds to a minute.
     *  The picture reader is loaded only when a picture is asked about: for text it only cost memory and time
     *  (with it, on some tablets the first answer never came). After a GPU that failed or got stuck, CPU only. */
    private void ensureEngine(boolean vision) throws Exception {
        if (engine != null && (engineVision || !vision)) return;
        closeEngine();
        File f = modelFile();
        if (!f.exists() || !prefs().getBoolean("verified", false)) throw new IllegalStateException("model missing");
        String cache = getContext().getCacheDir().getAbsolutePath();
        boolean cpuOnly = prefs().getBoolean("cpu", false);
        if (!cpuOnly) {
            try {
                Engine e = new Engine(new EngineConfig(f.getAbsolutePath(), new Backend.GPU(), vision ? new Backend.GPU() : null, null, 4096, 1, cache));
                e.initialize();
                engine = e; backendUsed = "gpu"; engineVision = vision;
                return;
            } catch (Throwable gpuFailed) {
                prefs().edit().putString("lastError", "GPU: " + gpuFailed.getMessage()).apply();
            }
        }
        Engine e = new Engine(new EngineConfig(f.getAbsolutePath(), new Backend.CPU(), vision ? new Backend.CPU() : null, null, 4096, 1, cache));
        e.initialize();
        engine = e; backendUsed = "cpu"; engineVision = vision;
    }

    /** { cpu?: boolean } chooses the processor only (true, remembered: e.g. when the GPU got stuck) or the GPU
     *  again (false); without it, just loads the model. */
    @PluginMethod
    public void load(PluginCall call) {
        final Boolean cpu = call.getBoolean("cpu", null);
        worker.execute(() -> {
            try {
                if (cpu != null && cpu != prefs().getBoolean("cpu", false)) {
                    prefs().edit().putBoolean("cpu", cpu).remove("lastError").apply();
                    endRunning(null); closeEngine();
                }
                ensureEngine(false);
                freeLater();
                JSObject r = new JSObject(); r.put("backend", backendUsed); call.resolve(r);
            }
            catch (Throwable t) { prefs().edit().putString("lastError", String.valueOf(t.getMessage())).apply(); call.reject(String.valueOf(t.getMessage())); }
        });
    }

    @PluginMethod
    public void unload(PluginCall call) {
        worker.execute(() -> { closeEngine(); call.resolve(); });
    }

    /**
     * One answer. { id, system, prompt, image?: base64 PNG/JPEG, temperature?, maxTokens? }.
     * Pieces of text arrive as "token" events { id, text }; the call resolves with { text } at the end.
     */
    @PluginMethod
    public void generate(PluginCall call) {
        call.setKeepAlive(true);
        final String id = call.getString("id", "");
        final String system = call.getString("system", "");
        final String prompt = call.getString("prompt", "");
        final String image = call.getString("image");
        final double temperature = call.getDouble("temperature", 0.2);
        final Integer maxTokens = call.getInt("maxTokens", 1024);
        final boolean vision = image != null && !image.isEmpty();
        worker.execute(() -> {
            try {
                // An answer stopped earlier and never closed by the engine would make this one fail or wait
                // (one conversation at a time): it is let go first.
                endRunning(null);
                idle.removeCallbacks(freeIdle);
                if (engine == null || (vision && !engineVision)) stage(id, "loading");
                ensureEngine(vision);
                SamplerConfig sampler = new SamplerConfig(temperature <= 0.01 ? 1 : 40, 0.95, Math.max(0.0, temperature), 7);
                ConversationConfig cfg = new ConversationConfig(
                    system.isEmpty() ? null : Contents.Companion.of(system),
                    new ArrayList<Message>(), new ArrayList<>(), sampler, false, null,
                    Collections.<String, Object>emptyMap(), null, false, maxTokens, null, false, null, null);
                Conversation conv = engine.createConversation(cfg);
                final java.util.concurrent.atomic.AtomicBoolean done = new java.util.concurrent.atomic.AtomicBoolean(false);
                running = conv;
                runningCall = call;
                runningDone = done;
                List<Content> parts = new ArrayList<>();
                if (image != null && !image.isEmpty()) parts.add(new Content.ImageBytes(Base64.decode(image, Base64.DEFAULT)));
                parts.add(new Content.Text(prompt));
                final StringBuilder all = new StringBuilder();
                runningText = all;
                stage(id, "reading");
                conv.sendMessageAsync(Contents.Companion.of(parts), new MessageCallback() {
                    @Override public void onMessage(Message m) {
                        StringBuilder piece = new StringBuilder();
                        for (Content c : m.getContents().getContents()) if (c instanceof Content.Text) piece.append(((Content.Text) c).getText());
                        if (piece.length() == 0) return;
                        all.append(piece);
                        JSObject ev = new JSObject(); ev.put("id", id); ev.put("text", piece.toString());
                        notifyListeners("token", ev);
                    }
                    // Both run on the engine's own callback thread: closing the conversation there waits for
                    // this very callback to end (LiteRT-LM gave up only after 10 minutes), so the answer is handed
                    // back first and the conversation is closed afterwards on the worker.
                    @Override public void onDone() {
                        closeLater(conv);
                        if (!done.compareAndSet(false, true)) return; // already let go by "stop"
                        JSObject r = new JSObject(); r.put("text", all.toString()); r.put("backend", backendUsed);
                        call.resolve(r); call.setKeepAlive(false);
                        JSObject ev = new JSObject(); ev.put("id", id); ev.put("done", true); ev.put("text", all.toString());
                        notifyListeners("done", ev);
                    }
                    @Override public void onError(Throwable t) {
                        closeLater(conv);
                        if (!done.compareAndSet(false, true)) return;
                        prefs().edit().putString("lastError", String.valueOf(t.getMessage())).apply();
                        call.reject(String.valueOf(t.getMessage())); call.setKeepAlive(false);
                    }
                });
            } catch (Throwable t) {
                prefs().edit().putString("lastError", String.valueOf(t.getMessage())).apply();
                call.reject(String.valueOf(t.getMessage()));
                call.setKeepAlive(false);
                freeLater();
            }
        });
    }

    /** What the engine is doing for an answer: "loading" (the model into memory) or "reading" (the request). */
    private void stage(String id, String what) {
        JSObject ev = new JSObject(); ev.put("id", id); ev.put("stage", what); ev.put("backend", backendUsed);
        notifyListeners("stage", ev);
    }

    /** Stops the answer being written (if any) and lets its call go with the text written so far. */
    private synchronized void endRunning(PluginCall cancelCall) {
        Conversation c = running;
        PluginCall waiting = runningCall;
        StringBuilder text = runningText;
        java.util.concurrent.atomic.AtomicBoolean flag = runningDone;
        runningCall = null; runningText = null; runningDone = null;
        if (c != null) { try { c.cancelProcess(); } catch (Exception ignored) { } finish(c); }
        if (waiting != null && flag != null && flag.compareAndSet(false, true)) {
            JSObject r = new JSObject(); r.put("text", text == null ? "" : text.toString()); r.put("backend", backendUsed);
            waiting.resolve(r); waiting.setKeepAlive(false);
        }
        if (cancelCall != null) cancelCall.resolve();
    }

    /** Closes a finished conversation off the engine's callback thread (see onDone). */
    private void closeLater(Conversation conv) {
        synchronized (this) { if (running == conv) running = null; }
        worker.execute(() -> { try { conv.close(); } catch (Exception ignored) { } });
    }

    private void finish(Conversation conv) {
        try { conv.close(); } catch (Exception ignored) { }
        if (running == conv) running = null;
        freeLater();
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        // Not on the worker: it may be busy loading the model; the waiting answer is let go at once.
        endRunning(call);
    }
}
