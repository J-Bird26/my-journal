package com.myjournal.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.IBinder;
import android.os.PowerManager;

/** Keeps a quiet session (sound, bells, guided voice) going while the screen is off. Runs only during a session. */
public class CalmService extends Service {
    private static final String CHANNEL = "calm";
    private PowerManager.WakeLock awake;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Quiet time", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Shown while a quiet session is playing");
            nm.createNotificationChannel(ch);
        }
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        String name = intent == null ? null : intent.getStringExtra("name");
        Notification n = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_notify)
                .setContentTitle(name == null || name.isEmpty() ? "Quiet time" : name)
                .setContentText("Tap to go back to it")
                .setOngoing(true)
                .setContentIntent(PendingIntent.getActivity(this, 900, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE))
                .build();
        startForeground(900, n);
        if (awake == null) {
            awake = ((PowerManager) getSystemService(Context.POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "myjournal:calm");
            awake.setReferenceCounted(false);
            awake.acquire(10 * 60 * 60 * 1000L);
        }
        return START_NOT_STICKY;
    }

    @Override public void onTaskRemoved(Intent i) { stopSelf(); }

    @Override
    public void onDestroy() {
        if (awake != null && awake.isHeld()) awake.release();
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent i) { return null; }
}
