package it.ilcosta.note;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;

/**
 * Receives "Apri con" (VIEW) and "Condividi" (SEND) from the other apps and hands them on to MainActivity in the
 * app's own task, then closes at once. Before, the other app launched MainActivity itself: when it did so
 * "for a result" or inside its own task (Files, Gmail, Drive, WhatsApp, the PDF readers...) the note opened
 * inside that app, and the app of the notes was not where it appeared to be (recent apps, Back).
 * Started from here with NEW_TASK, MainActivity (singleTask) always comes up in its own task.
 */
public class OpenInActivity extends Activity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Intent in = getIntent();
        if (in != null) {
            Intent out = new Intent(in);
            out.setComponent(new android.content.ComponentName(this, MainActivity.class));
            // The file's read permission goes on to MainActivity (it reads the file after this one is gone).
            out.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            out.removeFlags(Intent.FLAG_ACTIVITY_FORWARD_RESULT | Intent.FLAG_ACTIVITY_MULTIPLE_TASK | Intent.FLAG_ACTIVITY_NEW_DOCUMENT);
            try { startActivity(out); } catch (Exception ignored) { }
        }
        finish();
        overridePendingTransition(0, 0);
    }
}
