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

public class MainActivity extends BridgeActivity {
    private boolean spenDown = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(HandwritingPlugin.class);
        registerPlugin(ShareInPlugin.class);
        super.onCreate(savedInstanceState);
        handleIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleIntent(intent);
    }

    /** Something shared to the app, or a widget button: keep it for the page and tell the page. */
    private void handleIntent(Intent intent) {
        if (intent == null) return;
        try {
            JSObject data = new JSObject();
            if ("it.ilcosta.note.NEW".equals(intent.getAction())) {
                data.put("action", intent.getStringExtra("note_action"));
            } else if (Intent.ACTION_SEND.equals(intent.getAction())) {
                String text = intent.getStringExtra(Intent.EXTRA_TEXT);
                if (text != null) data.put("text", text);
                String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
                if (subject != null) data.put("subject", subject);
                Uri uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
                if (uri != null) {
                    String type = getContentResolver().getType(uri);
                    String name = "condiviso";
                    try (Cursor c = getContentResolver().query(uri, null, null, null, null)) {
                        if (c != null && c.moveToFirst()) { int i = c.getColumnIndex(OpenableColumns.DISPLAY_NAME); if (i >= 0) name = c.getString(i); }
                    }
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
    private void checkSPen(MotionEvent ev, boolean forceDown) {
        boolean isStylus = false;
        for (int i = 0; i < ev.getPointerCount(); i++) {
            int t = ev.getToolType(i);
            if (t == MotionEvent.TOOL_TYPE_STYLUS || t == MotionEvent.TOOL_TYPE_ERASER) isStylus = true;
        }
        if (!isStylus && !forceDown) return;
        int state = ev.getButtonState();
        boolean down = forceDown || (state & (MotionEvent.BUTTON_STYLUS_PRIMARY | MotionEvent.BUTTON_SECONDARY)) != 0;
        if (down != spenDown) {
            spenDown = down;
            if (bridge != null && bridge.getWebView() != null) {
                final String js = "window.dispatchEvent(new CustomEvent('spenbutton',{detail:{down:" + down + "}}))";
                bridge.getWebView().post(() -> bridge.getWebView().evaluateJavascript(js, null));
            }
        }
    }

    // Samsung devices send their own actions while the S Pen button is held on the screen
    // (211 down, 212 up, 213 move, 214 cancel). The WebView ignores them, so nothing happened:
    // turn them into normal touch actions that carry the "stylus button" state.
    private static final int SPEN_DOWN = 211, SPEN_UP = 212, SPEN_MOVE = 213, SPEN_CANCEL = 214;

    private MotionEvent translateSamsung(MotionEvent ev) {
        int a = ev.getActionMasked();
        int mapped;
        switch (a) {
            case SPEN_DOWN: mapped = MotionEvent.ACTION_DOWN; break;
            case SPEN_UP: mapped = MotionEvent.ACTION_UP; break;
            case SPEN_MOVE: mapped = MotionEvent.ACTION_MOVE; break;
            case SPEN_CANCEL: mapped = MotionEvent.ACTION_CANCEL; break;
            default: return null;
        }
        int n = ev.getPointerCount();
        MotionEvent.PointerProperties[] props = new MotionEvent.PointerProperties[n];
        MotionEvent.PointerCoords[] coords = new MotionEvent.PointerCoords[n];
        for (int i = 0; i < n; i++) {
            props[i] = new MotionEvent.PointerProperties();
            ev.getPointerProperties(i, props[i]);
            props[i].toolType = MotionEvent.TOOL_TYPE_STYLUS;
            coords[i] = new MotionEvent.PointerCoords();
            ev.getPointerCoords(i, coords[i]);
        }
        int buttons = mapped == MotionEvent.ACTION_UP || mapped == MotionEvent.ACTION_CANCEL ? 0 : MotionEvent.BUTTON_STYLUS_PRIMARY;
        return MotionEvent.obtain(ev.getDownTime(), ev.getEventTime(), mapped, n, props, coords,
            ev.getMetaState(), buttons, ev.getXPrecision(), ev.getYPrecision(), ev.getDeviceId(),
            ev.getEdgeFlags(), ev.getSource(), ev.getFlags());
    }

    @Override
    public boolean dispatchTouchEvent(MotionEvent ev) {
        MotionEvent t = translateSamsung(ev);
        if (t != null) {
            int a = ev.getActionMasked();
            checkSPen(t, a == SPEN_DOWN || a == SPEN_MOVE);
            if (a == SPEN_UP || a == SPEN_CANCEL) checkSPen(t, false);
            boolean r = super.dispatchTouchEvent(t);
            t.recycle();
            return r;
        }
        checkSPen(ev, false);
        return super.dispatchTouchEvent(ev);
    }

    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent ev) {
        checkSPen(ev, false);
        return super.dispatchGenericMotionEvent(ev);
    }
}
