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

    @PluginMethod
    public void take(PluginCall call) {
        JSObject r = new JSObject();
        if (pending != null) { r.put("data", pending); pending = null; }
        call.resolve(r);
    }
}
