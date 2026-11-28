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
    private void checkSPen(MotionEvent ev) {
        boolean isStylus = false;
        for (int i = 0; i < ev.getPointerCount(); i++) {
            int t = ev.getToolType(i);
            if (t == MotionEvent.TOOL_TYPE_STYLUS || t == MotionEvent.TOOL_TYPE_ERASER) isStylus = true;
        }
        if (!isStylus) return;
        int state = ev.getButtonState();
        boolean down = (state & (MotionEvent.BUTTON_STYLUS_PRIMARY | MotionEvent.BUTTON_SECONDARY)) != 0;
        if (down != spenDown) {
            spenDown = down;
            if (bridge != null && bridge.getWebView() != null) {
                final String js = "window.dispatchEvent(new CustomEvent('spenbutton',{detail:{down:" + down + "}}))";
                bridge.getWebView().post(() -> bridge.getWebView().evaluateJavascript(js, null));
            }
        }
    }

    @Override
    public boolean dispatchTouchEvent(MotionEvent ev) {
        checkSPen(ev);
        return super.dispatchTouchEvent(ev);
    }

    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent ev) {
        checkSPen(ev);
        return super.dispatchGenericMotionEvent(ev);
    }
}
