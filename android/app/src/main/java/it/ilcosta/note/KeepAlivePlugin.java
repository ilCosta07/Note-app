package it.ilcosta.note;

import android.Manifest;
import android.content.Intent;
import android.os.Build;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** The page tells what is going on (recording, transcribing); KeepAliveService shows it and keeps the app running. */
@CapacitorPlugin(name = "KeepAlive", permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }) })
public class KeepAlivePlugin extends Plugin {
    private static KeepAlivePlugin instance;

    @Override public void load() { instance = this; }

    /** A button of the notification was pressed. */
    static void action(String a) {
        if (instance == null) return;
        JSObject o = new JSObject();
        o.put("action", a);
        instance.notifyListeners("action", o, true);
    }

    private void refresh() {
        Intent i = new Intent(getContext(), KeepAliveService.class).setAction(KeepAliveService.ACT_SHOW);
        try {
            // startForegroundService only for a recording that is not yet in the foreground: it sets a deadline for
            // startForeground, and the app is closed if it is missed. A transcription alone (dataSync, which Android 15
            // limits to 6 h a day) and the updates of a service already in front use a plain start, with no deadline.
            if (KeepAliveService.recText == null || KeepAliveService.inFront) getContext().startService(i);
            else ContextCompat.startForegroundService(getContext(), i.putExtra(KeepAliveService.EXTRA_FG, true));
        } catch (Exception ignored) { /* not allowed from the background: the page keeps working while it can */ }
    }

    /** { kind: 'rec'|'stt', text, paused? } — text null/absent removes that kind. */
    @PluginMethod
    public void set(PluginCall call) {
        String kind = call.getString("kind", "");
        String text = call.getString("text", null);
        if ("rec".equals(kind)) { KeepAliveService.recText = text; KeepAliveService.recPaused = Boolean.TRUE.equals(call.getBoolean("paused", false)); }
        else if ("stt".equals(kind)) KeepAliveService.sttText = text;
        refresh();
        call.resolve();
    }

    /** Android 13+: the notification needs the user's OK (asked once). */
    @PluginMethod
    public void ask(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33 || getPermissionState("notifications") == PermissionState.GRANTED) { call.resolve(); return; }
        requestPermissionForAlias("notifications", call, "asked");
    }

    @PermissionCallback
    private void asked(PluginCall call) { call.resolve(); }
}
