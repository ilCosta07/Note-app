package it.ilcosta.note;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Hands the app what was shared to it ("Condividi → Note") or which widget button was tapped. */
@CapacitorPlugin(name = "ShareIn")
public class ShareInPlugin extends Plugin {
    static JSObject pending;

    /** What the list widgets show (recent notes, reminders, cards due), kept on the device and redrawn now. */
    @PluginMethod
    public void setWidgets(PluginCall call) {
        String json = call.getString("data", "{}");
        getContext().getSharedPreferences(ListWidgets.PREFS, android.content.Context.MODE_PRIVATE).edit().putString("data", json).apply();
        ListWidgets.refresh(getContext());
        call.resolve();
    }

    /** The WebView's own scrollbar on the right, off where the page shows its own cursor (two cursors otherwise). */
    @PluginMethod
    public void scrollbars(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", true));
        getActivity().runOnUiThread(() -> {
            android.webkit.WebView w = getBridge().getWebView();
            if (w != null) { w.setVerticalScrollBarEnabled(on); w.setHorizontalScrollBarEnabled(on); }
        });
        call.resolve();
    }

    @PluginMethod
    public void take(PluginCall call) {
        JSObject r = new JSObject();
        if (pending != null) { r.put("data", pending); pending = null; }
        call.resolve(r);
    }
}
