package com.myjournal.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import org.json.JSONArray;
import org.json.JSONObject;

/** Shows a journaling reminder when its alarm rings, then sets the next one. Also re-arms alarms after a restart. */
public class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent intent) {
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
                || "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED".equals(action)) {
            Bridge.scheduleAll(c);
            return;
        }
        int i = intent.getIntExtra("index", -1);
        JSONArray a = Bridge.reminders(c);
        JSONObject r = (i >= 0 && i < a.length()) ? a.optJSONObject(i) : null;
        if (r != null && r.optBoolean("enabled")) {
            String label = r.optString("label", "");
            String title = label.isEmpty() ? "Time to journal" : "Time for your " + label;
            String msg = r.optString("message", "");
            if (msg.isEmpty()) msg = "Take a few minutes to write. 🌸";
            String nb = r.isNull("notebookId") ? null : r.optString("notebookId", null);
            Bridge.notify(c, 200 + i, title, msg, nb);
        }
        Bridge.scheduleAll(c);
    }
}
