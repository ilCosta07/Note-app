package it.ilcosta.note;

import android.os.Bundle;
import android.view.MotionEvent;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private boolean spenDown = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(HandwritingPlugin.class);
        super.onCreate(savedInstanceState);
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
