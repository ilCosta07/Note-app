package it.ilcosta.note;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.widget.RemoteViews;

/**
 * Home screen widget with quick actions: new handwritten note, text note, checklist, record a lesson at once,
 * study the flashcards due today. Small (one cell): just "+", a new handwritten note.
 */
public class NoteWidget extends AppWidgetProvider {
    static PendingIntent open(Context c, String action, String id, int code) {
        Intent i = new Intent(c, MainActivity.class);
        i.setAction("it.ilcosta.note.NEW");
        i.putExtra("note_action", action);
        if (id != null) i.putExtra("note_id", id);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(c, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private RemoteViews views(Context c, int minWidthDp) {
        if (minWidthDp > 0 && minWidthDp < 110) {
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.note_widget_small);
            v.setOnClickPendingIntent(R.id.w_plus, open(c, "ink", null, 10));
            return v;
        }
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.note_widget);
        v.setOnClickPendingIntent(R.id.w_ink, open(c, "ink", null, 1));
        v.setOnClickPendingIntent(R.id.w_text, open(c, "text", null, 2));
        v.setOnClickPendingIntent(R.id.w_check, open(c, "checklist", null, 3));
        v.setOnClickPendingIntent(R.id.w_rec, open(c, "record", null, 4));
        v.setOnClickPendingIntent(R.id.w_study, open(c, "study", null, 5));
        return v;
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) {
            Bundle o = m.getAppWidgetOptions(id);
            m.updateAppWidget(id, views(c, o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0)));
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle o) {
        m.updateAppWidget(id, views(c, o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0)));
    }
}
