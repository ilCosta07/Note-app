package it.ilcosta.note;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

/**
 * Keeps the app alive while it records a lesson or transcribes one, also with the screen off or
 * another app open: Android shows a notification for as long as it works (with Pausa / Ferma for
 * the recording). Same idea as Registratore Lezioni's CaptureService.
 */
public class KeepAliveService extends Service {
    static final String CHANNEL = "work";
    static final int ID = 4107;
    static final String EXTRA_FG = "fg";
    static final String ACT_SHOW = "show", ACT_HIDE = "hide", ACT_PAUSE = "pause", ACT_RESUME = "resume", ACT_STOP = "stop", ACT_MARK = "mark";

    /** What is going on: recording (with its text) and/or transcribing (with its text). */
    static String recText = null, sttText = null;
    static boolean recPaused = false;
    /** True while the service is in the foreground: further updates then use a plain startService (no new deadline). */
    static volatile boolean inFront = false;

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String a = intent != null ? intent.getAction() : null;
        // Started with startForegroundService: Android closes the app unless startForeground is called within a few
        // seconds, also when there is nothing left to show (a recording stopped right after it started) or when the
        // microphone type is refused. So it is always called first, and the service stops right after if needed.
        boolean fg = intent != null && intent.getBooleanExtra(EXTRA_FG, false);
        boolean show = recText != null || sttText != null;
        if (fg || show) goForeground();
        if (ACT_PAUSE.equals(a) || ACT_RESUME.equals(a) || ACT_STOP.equals(a) || ACT_MARK.equals(a)) {
            KeepAlivePlugin.action(a); // the page pauses / stops the recording, then updates us
        }
        // stopSelfResult(startId): a newer start already on its way (a recording starting right after one ended) is not cut off.
        if (!show) quit(startId);
        return START_NOT_STICKY;
    }

    private void goForeground() {
        // A recording uses only the microphone type (no daily limit); dataSync (limited to 6 h a day on Android 15)
        // only for a transcription, or when the microphone type is refused.
        int data = ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC;
        if (recText != null && Build.VERSION.SDK_INT >= 30) {
            try {
                ServiceCompat.startForeground(this, ID, build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
                inFront = true;
                return;
            } catch (Exception e) { /* the microphone type refused (no permission, app not in front): try without it */ }
        }
        try {
            ServiceCompat.startForeground(this, ID, build(), data);
            inFront = true;
        } catch (Exception e) { /* not allowed now (background start, daily time used up): nothing to keep alive */ }
    }

    private void quit(int startId) {
        if (!stopSelfResult(startId)) return; // a newer start is pending: it decides
        inFront = false;
        try { ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE); } catch (Exception ignored) { /* ignore */ }
    }

    /** Android 15 (API 35, called only there; no @Override while compileSdk is 34): the daily time of the type is over,
     *  the service must stop at once or the app is closed. */
    public void onTimeout(int startId, int fgsType) {
        inFront = false;
        try { ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE); } catch (Exception ignored) { /* ignore */ }
        stopSelf();
    }

    @Override
    public void onDestroy() { inFront = false; super.onDestroy(); }

    private PendingIntent self(String action, int code) {
        Intent i = new Intent(this, KeepAliveService.class).setAction(action);
        return PendingIntent.getService(this, code, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private Notification build() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Registrazione e trascrizione", NotificationManager.IMPORTANCE_LOW);
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent pi = PendingIntent.getActivity(this, 1, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        String title = recText != null ? (recPaused ? "Registrazione in pausa" : "Registrazione in corso") : "Trascrizione in corso";
        String text = recText != null ? recText + (sttText != null ? " · " + sttText : "") : sttText;
        NotificationCompat.Builder b = new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(pi)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE);
        if (recText != null) {
            if (!recPaused) b.addAction(0, "Segna", self(ACT_MARK, 4));
            b.addAction(0, recPaused ? "Riprendi" : "Pausa", self(recPaused ? ACT_RESUME : ACT_PAUSE, 2));
            b.addAction(0, "Ferma e salva", self(ACT_STOP, 3));
        }
        return b.build();
    }
}
