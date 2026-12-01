package it.ilcosta.note;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Widgets that show what the app last told them (see ShareInPlugin.setWidgets):
 * RecentWidget = the notes worked on last; TodoWidget = cards to study today and open reminders.
 * Tapping a line opens that note.
 */
public class ListWidgets {
    static final String PREFS = "widgets";
    static final int[] ROWS = { R.id.w_row1, R.id.w_row2, R.id.w_row3, R.id.w_row4, R.id.w_row5 };

    static JSONObject data(Context c) {
        SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        try { return new JSONObject(p.getString("data", "{}")); } catch (Exception e) { return new JSONObject(); }
    }

    static RemoteViews list(Context c, String title, JSONArray items, String empty, int codeBase, String headLine, String headAction) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.list_widget);
        v.setTextViewText(R.id.w_title, title);
        v.setOnClickPendingIntent(R.id.w_title, NoteWidget.open(c, "home", null, codeBase));
        if (headLine != null) {
            v.setViewVisibility(R.id.w_head, View.VISIBLE);
            v.setTextViewText(R.id.w_head, headLine);
            v.setOnClickPendingIntent(R.id.w_head, NoteWidget.open(c, headAction, null, codeBase + 1));
        } else v.setViewVisibility(R.id.w_head, View.GONE);
        int n = items == null ? 0 : Math.min(items.length(), ROWS.length);
        for (int i = 0; i < ROWS.length; i++) {
            if (i < n) {
                JSONObject it = items.optJSONObject(i);
                v.setViewVisibility(ROWS[i], View.VISIBLE);
                v.setTextViewText(ROWS[i], it.optString("t", "…"));
                v.setOnClickPendingIntent(ROWS[i], NoteWidget.open(c, "open", it.optString("id"), codeBase + 2 + i));
            } else v.setViewVisibility(ROWS[i], View.GONE);
        }
        v.setViewVisibility(R.id.w_empty, n == 0 && headLine == null ? View.VISIBLE : View.GONE);
        v.setTextViewText(R.id.w_empty, empty);
        return v;
    }

    /** The app has new data: every list widget on the home screen is redrawn. */
    static void refresh(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        for (Class<?> k : new Class<?>[] { RecentWidget.class, TodoWidget.class }) {
            int[] ids = m.getAppWidgetIds(new ComponentName(c, k));
            if (ids.length == 0) continue;
            try { ((AppWidgetProvider) k.getDeclaredConstructor().newInstance()).onUpdate(c, m, ids); } catch (Exception ignored) { }
        }
    }

    public static class RecentWidget extends AppWidgetProvider {
        @Override
        public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
            JSONObject d = data(c);
            for (int id : ids) m.updateAppWidget(id, list(c, d.optString("recentTitle", "Note recenti"), d.optJSONArray("recent"), d.optString("recentEmpty", "Ancora nessuna nota"), 100, null, null));
        }
    }

    public static class TodoWidget extends AppWidgetProvider {
        @Override
        public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
            JSONObject d = data(c);
            String study = d.optString("study", "");
            for (int id : ids) m.updateAppWidget(id, list(c, d.optString("todoTitle", "Da fare"), d.optJSONArray("todo"), d.optString("todoEmpty", "Niente da fare"), 200, study.isEmpty() ? null : study, "study"));
        }
    }
}
