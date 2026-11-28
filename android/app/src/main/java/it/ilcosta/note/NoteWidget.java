package it.ilcosta.note;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

/** Home screen widget: new handwritten note, text note or checklist with one tap. */
public class NoteWidget extends AppWidgetProvider {
    private PendingIntent open(Context c, String action, int code) {
        Intent i = new Intent(c, MainActivity.class);
        i.setAction("it.ilcosta.note.NEW");
        i.putExtra("note_action", action);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(c, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) {
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.note_widget);
            v.setOnClickPendingIntent(R.id.w_ink, open(c, "ink", 1));
            v.setOnClickPendingIntent(R.id.w_text, open(c, "text", 2));
            v.setOnClickPendingIntent(R.id.w_check, open(c, "checklist", 3));
            m.updateAppWidget(id, v);
        }
    }
}
