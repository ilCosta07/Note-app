package it.ilcosta.note;

import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Reading aloud with the phone's own speech engine (works offline with the voices installed on the device).
 * The page sends one piece of text at a time; the call ends when that piece has been read (or stopped).
 */
@CapacitorPlugin(name = "Tts")
public class TtsPlugin extends Plugin {
    private TextToSpeech tts;
    private boolean ready = false;
    private final Map<String, PluginCall> waiting = new HashMap<>();
    private int next = 0;

    @Override
    public void load() {
        tts = new TextToSpeech(getContext(), status -> ready = status == TextToSpeech.SUCCESS);
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) { }
            @Override public void onDone(String id) { finish(id, false); }
            @Override public void onError(String id) { finish(id, true); }
            @Override public void onStop(String id, boolean interrupted) { finish(id, false); }
        });
    }

    private synchronized void finish(String id, boolean error) {
        PluginCall c = waiting.remove(id);
        if (c == null) return;
        if (error) c.reject("tts"); else c.resolve();
    }

    /** { text, lang ("it", "en-GB"…), rate (1 = normal) }: resolves when read. */
    @PluginMethod
    public void speak(PluginCall call) {
        if (!ready) { call.reject("not-ready"); return; }
        String text = call.getString("text", "");
        String lang = call.getString("lang", "");
        Float rate = call.getFloat("rate", 1f);
        if (lang != null && !lang.isEmpty()) {
            int r = tts.setLanguage(Locale.forLanguageTag(lang));
            if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) { call.reject("no-voice"); return; }
        }
        tts.setSpeechRate(rate == null ? 1f : rate);
        String id = "u" + (next++);
        synchronized (this) { waiting.put(id, call); }
        Bundle b = new Bundle();
        if (tts.speak(text, TextToSpeech.QUEUE_FLUSH, b, id) != TextToSpeech.SUCCESS) finish(id, true);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        if (tts != null) tts.stop();
        synchronized (this) { for (PluginCall c : waiting.values()) c.resolve(); waiting.clear(); }
        call.resolve();
    }

    /** Whether a voice exists for this language ({ lang }). */
    @PluginMethod
    public void hasVoice(PluginCall call) {
        JSObject o = new JSObject();
        String lang = call.getString("lang", "");
        o.put("value", ready && tts.isLanguageAvailable(Locale.forLanguageTag(lang)) >= TextToSpeech.LANG_AVAILABLE);
        call.resolve(o);
    }

    @Override
    protected void handleOnDestroy() { if (tts != null) tts.shutdown(); }
}
