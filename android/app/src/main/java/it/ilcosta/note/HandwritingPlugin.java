package it.ilcosta.note;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.common.model.DownloadConditions;
import com.google.mlkit.common.model.RemoteModelManager;
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognition;
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognitionModel;
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognitionModelIdentifier;
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognizer;
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognizerOptions;
import com.google.mlkit.vision.digitalink.recognition.Ink;
import com.google.mlkit.vision.digitalink.common.RecognitionCandidate;
import com.google.mlkit.vision.digitalink.recognition.RecognitionContext;
import com.google.mlkit.vision.digitalink.recognition.WritingArea;
import org.json.JSONArray;

/**
 * Handwriting → text, on the device, with Google ML Kit Digital Ink Recognition.
 * The language model (~20 MB) is downloaded once, then everything works offline.
 */
@CapacitorPlugin(name = "Handwriting")
public class HandwritingPlugin extends Plugin {
    private DigitalInkRecognizer recognizer;
    private String recognizerLang;

    private interface Ready { void run(DigitalInkRecognizer r); }

    private void withRecognizer(String lang, PluginCall call, Ready ready) {
        try {
            if (recognizer != null && lang.equals(recognizerLang)) { ready.run(recognizer); return; }
            DigitalInkRecognitionModelIdentifier id = DigitalInkRecognitionModelIdentifier.fromLanguageTag(lang);
            if (id == null) { call.reject("Lingua non supportata: " + lang); return; }
            DigitalInkRecognitionModel model = DigitalInkRecognitionModel.builder(id).build();
            RemoteModelManager.getInstance().download(model, new DownloadConditions.Builder().build())
                .addOnSuccessListener(v -> {
                    recognizer = DigitalInkRecognition.getClient(DigitalInkRecognizerOptions.builder(model).build());
                    recognizerLang = lang;
                    ready.run(recognizer);
                })
                .addOnFailureListener(e -> call.reject("Download del modello non riuscito: " + e.getMessage()));
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    /** strokes: [[x, y, t, x, y, t, ...], ...] (t in ms). Returns { text }. */
    @PluginMethod
    public void recognize(PluginCall call) {
        String lang = call.getString("lang", "it");
        JSArray strokes = call.getArray("strokes");
        if (strokes == null || strokes.length() == 0) { JSObject r = new JSObject(); r.put("text", ""); call.resolve(r); return; }
        withRecognizer(lang, call, rec -> {
            try {
                Ink.Builder ink = Ink.builder();
                for (int i = 0; i < strokes.length(); i++) {
                    JSONArray s = strokes.getJSONArray(i);
                    Ink.Stroke.Builder sb = Ink.Stroke.builder();
                    for (int k = 0; k + 2 < s.length(); k += 3) sb.addPoint(Ink.Point.create((float) s.getDouble(k), (float) s.getDouble(k + 1), (long) s.getDouble(k + 2)));
                    ink.addStroke(sb.build());
                }
                // The size of the written area helps tell "o" from "0", "-" from "_", "x" from "×".
                double w = call.getDouble("w", 0.0), h = call.getDouble("h", 0.0);
                RecognitionContext.Builder cb = RecognitionContext.builder().setPreContext(call.getString("pre", ""));
                if (w > 0 && h > 0) cb.setWritingArea(new WritingArea((float) w, (float) h));
                rec.recognize(ink.build(), cb.build())
                    .addOnSuccessListener(res -> {
                        JSObject r = new JSObject();
                        r.put("text", res.getCandidates().isEmpty() ? "" : res.getCandidates().get(0).getText());
                        // Every reading, best first: a calculation picks the first one that is valid maths.
                        JSArray all = new JSArray();
                        for (RecognitionCandidate c : res.getCandidates()) all.put(c.getText());
                        r.put("candidates", all);
                        call.resolve(r);
                    })
                    .addOnFailureListener(e -> call.reject(e.getMessage()));
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }
}
