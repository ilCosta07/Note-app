package it.ilcosta.note;

import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import com.getcapacitor.JSObject;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import android.view.MotionEvent;
import com.getcapacitor.BridgeActivity;
import androidx.activity.OnBackPressedCallback;

public class MainActivity extends BridgeActivity {
    private boolean spenDown = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(HandwritingPlugin.class);
        registerPlugin(GemmaPlugin.class);
        registerPlugin(ShareInPlugin.class);
        registerPlugin(WhisperPlugin.class);
        registerPlugin(KeepAlivePlugin.class);
        registerPlugin(TtsPlugin.class);
        super.onCreate(savedInstanceState);
        handleIntent(getIntent());
        // 1.9.07: the back key. Without this Android closed the app (open tabs and Annulla/Ripeti were lost).
        // The page closes what is on top or goes back one screen; on the first screen the app only goes to the
        // background, like the Home key, so nothing is lost.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (bridge == null || bridge.getWebView() == null) { moveTaskToBack(true); return; }
                bridge.getWebView().evaluateJavascript(
                    "(function(){try{return !!(window.__androidBack&&window.__androidBack());}catch(e){return false;}})()",
                    v -> { if (!"true".equals(v)) moveTaskToBack(true); });
            }
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleIntent(intent);
    }

    /** Something shared to the app, or a widget button: keep it for the page and tell the page. */
    private void handleIntent(Intent intent) {
        if (intent == null) return;
        // Copying a big PDF takes a moment: it is done in the background, so the app comes to the front at once
        // (before, the other app stayed on screen until the copy was over).
        new Thread(() -> handleIntentNow(intent)).start();
    }

    private void handleIntentNow(Intent intent) {
        try {
            JSObject data = new JSObject();
            if ("it.ilcosta.note.NEW".equals(intent.getAction())) {
                data.put("action", intent.getStringExtra("note_action"));
                String nid = intent.getStringExtra("note_id");
                if (nid != null) data.put("id", nid);
            } else if (Intent.ACTION_SEND.equals(intent.getAction()) || Intent.ACTION_VIEW.equals(intent.getAction())) {
                // SEND: shared from another app. VIEW: "Apri con" on a PDF (or e-book, Word, PowerPoint) file.
                boolean view = Intent.ACTION_VIEW.equals(intent.getAction());
                String text = view ? null : intent.getStringExtra(Intent.EXTRA_TEXT);
                if (text != null) data.put("text", text);
                String subject = view ? null : intent.getStringExtra(Intent.EXTRA_SUBJECT);
                if (subject != null) data.put("subject", subject);
                Uri uri = view ? intent.getData() : intent.getParcelableExtra(Intent.EXTRA_STREAM);
                if (view && uri == null) return;
                if (uri != null) {
                    String type = getContentResolver().getType(uri);
                    String name = "condiviso";
                    try (Cursor c = getContentResolver().query(uri, null, null, null, null)) {
                        if (c != null && c.moveToFirst()) { int i = c.getColumnIndex(OpenableColumns.DISPLAY_NAME); if (i >= 0) name = c.getString(i); }
                    }
                    catch (Exception ignoredName) { }
                    if ("condiviso".equals(name) && uri.getLastPathSegment() != null) name = uri.getLastPathSegment();
                    if (type == null && name.toLowerCase().endsWith(".pdf")) type = "application/pdf";
                    File dir = new File(getCacheDir(), "shared");
                    dir.mkdirs();
                    File out = new File(dir, System.currentTimeMillis() + "-" + name.replaceAll("[^A-Za-z0-9._-]", "_"));
                    try (InputStream in = getContentResolver().openInputStream(uri); FileOutputStream fo = new FileOutputStream(out)) {
                        byte[] buf = new byte[65536]; int n;
                        while ((n = in.read(buf)) > 0) fo.write(buf, 0, n);
                    }
                    data.put("path", out.getAbsolutePath());
                    data.put("mime", type == null ? "" : type);
                    data.put("name", name);
                }
            } else return;
            ShareInPlugin.pending = data;
            if (bridge != null && bridge.getWebView() != null)
                bridge.getWebView().post(() -> bridge.getWebView().evaluateJavascript("window.dispatchEvent(new Event('share-in'))", null));
        } catch (Exception ignored) { }
    }

    // The WebView does not reliably report the S Pen side button to the page,
    // so read it here from the raw Android events and forward it as a 'spenbutton' event.
    // The page switches tool on that event; it must get it BEFORE the touch that follows,
    // so it is sent right away (not queued behind the touch).
    private void sendSPen(boolean down) {
        if (down == spenDown) return;
        spenDown = down;
        if (bridge == null || bridge.getWebView() == null) return;
        final String js = "window.dispatchEvent(new CustomEvent('spenbutton',{detail:{down:" + down + "}}))";
        bridge.getWebView().evaluateJavascript(js, null);
    }

    private static boolean isStylus(MotionEvent ev) {
        for (int i = 0; i < ev.getPointerCount(); i++) {
            int t = ev.getToolType(i);
            if (t == MotionEvent.TOOL_TYPE_STYLUS || t == MotionEvent.TOOL_TYPE_ERASER) return true;
        }
        return false;
    }
    private static final int BUTTONS = MotionEvent.BUTTON_STYLUS_PRIMARY | MotionEvent.BUTTON_SECONDARY;

    // Samsung devices send their own actions while the S Pen button is held on the screen
    // (211 down, 212 up, 213 move, 214 cancel). The WebView ignores them: turn them into normal
    // touch actions. Pen touches are always passed on WITHOUT the button state, otherwise the
    // WebView treats "button held + touch" as a right click and the page never sees the touch;
    // the page knows about the button from the 'spenbutton' event instead.
    private static final int SPEN_DOWN = 211, SPEN_UP = 212, SPEN_MOVE = 213, SPEN_CANCEL = 214;

    private MotionEvent plainPen(MotionEvent ev, int action) {
        int n = ev.getPointerCount();
        MotionEvent.PointerProperties[] props = new MotionEvent.PointerProperties[n];
        MotionEvent.PointerCoords[] coords = new MotionEvent.PointerCoords[n];
        for (int i = 0; i < n; i++) {
            props[i] = new MotionEvent.PointerProperties();
            ev.getPointerProperties(i, props[i]);
            if (props[i].toolType != MotionEvent.TOOL_TYPE_ERASER) props[i].toolType = MotionEvent.TOOL_TYPE_STYLUS;
            coords[i] = new MotionEvent.PointerCoords();
            ev.getPointerCoords(i, coords[i]);
        }
        return MotionEvent.obtain(ev.getDownTime(), ev.getEventTime(), action, n, props, coords,
            ev.getMetaState(), 0, ev.getXPrecision(), ev.getYPrecision(), ev.getDeviceId(),
            ev.getEdgeFlags(), ev.getSource(), ev.getFlags());
    }

    @Override
    public boolean dispatchTouchEvent(MotionEvent ev) {
        int a = ev.getActionMasked();
        int mapped = -1;
        switch (a) {
            case SPEN_DOWN: mapped = MotionEvent.ACTION_DOWN; break;
            case SPEN_UP: mapped = MotionEvent.ACTION_UP; break;
            case SPEN_MOVE: mapped = MotionEvent.ACTION_MOVE; break;
            case SPEN_CANCEL: mapped = MotionEvent.ACTION_CANCEL; break;
        }
        if (mapped >= 0) {
            // Samsung's own actions only come while the button is held.
            if (mapped == MotionEvent.ACTION_DOWN || mapped == MotionEvent.ACTION_MOVE) sendSPen(true);
            MotionEvent t = plainPen(ev, mapped);
            boolean r = super.dispatchTouchEvent(t);
            t.recycle();
            if (mapped == MotionEvent.ACTION_UP || mapped == MotionEvent.ACTION_CANCEL) sendSPen(false);
            return r;
        }
        if (isStylus(ev)) {
            boolean held = (ev.getButtonState() & BUTTONS) != 0;
            if (held) sendSPen(true);
            else if (a == MotionEvent.ACTION_UP || a == MotionEvent.ACTION_CANCEL || a == MotionEvent.ACTION_DOWN) sendSPen(false);
            if (held) {
                MotionEvent t = plainPen(ev, ev.getAction());
                boolean r = super.dispatchTouchEvent(t);
                t.recycle();
                return r;
            }
        }
        return super.dispatchTouchEvent(ev);
    }

    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent ev) {
        // Hovering over the screen: the button can be pressed before touching.
        if (isStylus(ev)) {
            boolean held = (ev.getButtonState() & BUTTONS) != 0;
            int a = ev.getActionMasked();
            if (held) sendSPen(true);
            else if (a == MotionEvent.ACTION_HOVER_MOVE || a == MotionEvent.ACTION_HOVER_EXIT || a == MotionEvent.ACTION_HOVER_ENTER) sendSPen(false);
        }
        return super.dispatchGenericMotionEvent(ev);
    }
}
