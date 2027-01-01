package com.myjournal.app;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/** My Journal for Android: shows the journal (the same screens as the PC app) in a WebView. */
public class MainActivity extends Activity {
    static final String HOST = "app.local";
    static final int PICK_FILES = 41;
    static final int PERM_AUDIO = 42;
    static final int PERM_MIC = 44;
    Runnable micGranted, micDenied;
    static final int SAVE_FILE = 43;
    java.io.File pendingSave = null;

    WebView web;
    Bridge bridge;
    ValueCallback<Uri[]> pendingFiles;
    PermissionRequest pendingPermission;
    long stoppedAt = 0;
    String pendingNotebook = null;
    final java.util.List<WebView> printViews = new java.util.ArrayList<>();

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        web = new WebView(this);
        setContentView(web);
        bridge = new Bridge(this, web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        web.addJavascriptInterface(bridge, "AndroidBridge");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (!HOST.equals(u.getHost())) return null;
                return serve(u.getPath());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (HOST.equals(u.getHost())) return false;
                bridge.openUrl(u.toString());
                return true;
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (pendingFiles != null) pendingFiles.onReceiveValue(null);
                pendingFiles = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                String[] types = p.getAcceptTypes();
                String type = (types != null && types.length > 0 && types[0].length() > 0) ? types[0] : "*/*";
                if (type.startsWith(".")) type = "*/*";
                i.setType(type);
                if (p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                bridge.awayOnPurpose = true;
                startActivityForResult(Intent.createChooser(i, "Choose"), PICK_FILES);
                return true;
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(new Runnable() { @Override public void run() {
                    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(request.getResources());
                    } else {
                        pendingPermission = request;
                        requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, PERM_AUDIO);
                    }
                }});
            }
        });

        pendingNotebook = getIntent().getStringExtra("notebookId");
        web.loadUrl("https://" + HOST + "/index.html");
    }

    WebResourceResponse serve(String path) {
        try {
            if (path == null || path.equals("/")) path = "/index.html";
            if (path.startsWith("/media/")) {
                String name = new File(path).getName();
                byte[] data = bridge.readMediaForView(name);
                if (data == null) return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", new HashMap<>(), new ByteArrayInputStream(new byte[0]));
                Map<String, String> h = new HashMap<>();
                h.put("Cache-Control", "no-store");
                return new WebResourceResponse(mime(name), null, 200, "OK", h, new ByteArrayInputStream(data));
            }
            InputStream in = getAssets().open("www" + path);
            return new WebResourceResponse(mime(path), mime(path).startsWith("text") || path.endsWith(".js") ? "utf-8" : null, in);
        } catch (Exception e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", new HashMap<>(), new ByteArrayInputStream(new byte[0]));
        }
    }

    static String mime(String p) {
        p = p.toLowerCase();
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "application/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".gif")) return "image/gif";
        if (p.endsWith(".webp")) return "image/webp";
        if (p.endsWith(".bmp")) return "image/bmp";
        if (p.endsWith(".woff2")) return "font/woff2";
        if (p.endsWith(".webm")) return "audio/webm";
        if (p.endsWith(".m4a") || p.endsWith(".mp4")) return "audio/mp4";
        if (p.endsWith(".ogg")) return "audio/ogg";
        if (p.endsWith(".svg")) return "image/svg+xml";
        return "application/octet-stream";
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req == PICK_FILES && pendingFiles != null) {
            Uri[] out = null;
            if (res == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    int n = data.getClipData().getItemCount();
                    out = new Uri[n];
                    for (int i = 0; i < n; i++) out[i] = data.getClipData().getItemAt(i).getUri();
                } else if (data.getData() != null) {
                    out = new Uri[]{data.getData()};
                }
            }
            pendingFiles.onReceiveValue(out);
            pendingFiles = null;
            return;
        }
        if (req == SAVE_FILE) {
            boolean ok = false;
            if (res == RESULT_OK && data != null && data.getData() != null && pendingSave != null) {
                try {
                    java.io.InputStream in = new java.io.FileInputStream(pendingSave);
                    java.io.OutputStream out = getContentResolver().openOutputStream(data.getData());
                    byte[] buf = new byte[65536]; int n;
                    while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                    out.close(); in.close(); ok = true;
                } catch (Exception e) { ok = false; }
            }
            if (pendingSave != null) pendingSave.delete();
            pendingSave = null;
            bridge.js("window.__saveDone && window.__saveDone(" + (ok ? "true" : (res == RESULT_OK ? "false" : "null")) + ")");
            return;
        }
        super.onActivityResult(req, res, data);
    }

    /** Asks for the microphone (for speech recognition), then runs one of the two. */
    void askMic(Runnable granted, Runnable denied) {
        micGranted = granted; micDenied = denied;
        requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, PERM_MIC);
    }

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] results) {
        if (req == PERM_MIC) {
            Runnable r = (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) ? micGranted : micDenied;
            micGranted = null; micDenied = null;
            if (r != null) r.run();
            return;
        }
        if (req == PERM_AUDIO && pendingPermission != null) {
            if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) pendingPermission.grant(pendingPermission.getResources());
            else pendingPermission.deny();
            pendingPermission = null;
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String nb = intent.getStringExtra("notebookId");
        if (intent.getBooleanExtra("fromReminder", false)) { bridge.emit("app:new-entry", nb); intent.removeExtra("fromReminder"); }
        String link = nestLink(intent);
        if (link != null) { bridge.emit("app:open-link", link); intent.setData(null); }
    }

    // a link from Nest: myjournal://open?entry=<id> or myjournal://new (not the Google sign-in return link)
    static String nestLink(Intent intent) {
        if (intent == null || intent.getData() == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return null;
        android.net.Uri u = intent.getData();
        if (!"myjournal".equals(u.getScheme())) return null;
        String host = u.getHost();
        if (!"open".equals(host) && !"new".equals(host)) return null;
        String s = u.toString();
        return s.length() > 300 ? null : s;
    }

    void deliverPendingReminder() {
        if (getIntent().getBooleanExtra("fromReminder", false)) {
            bridge.emit("app:new-entry", getIntent().getStringExtra("notebookId"));
            getIntent().removeExtra("fromReminder");
        }
        String link = nestLink(getIntent());
        if (link != null) { bridge.emit("app:open-link", link); getIntent().setData(null); }
    }

    @Override
    protected void onStop() {
        super.onStop();
        stoppedAt = SystemClock.elapsedRealtime();
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (printViews.size() > 3) printViews.remove(0);
        if (stoppedAt > 0) {
            long away = SystemClock.elapsedRealtime() - stoppedAt;
            boolean purposeful = bridge.awayOnPurpose;
            bridge.awayOnPurpose = false;
            web.evaluateJavascript("window.__onForeground && window.__onForeground(" + away + "," + purposeful + ")", null);
        }
    }

    @Override
    protected void onDestroy() {
        bridge.calmStop();
        bridge.voiceDestroy();
        super.onDestroy();
    }

    @Override
    protected void onPause() {
        super.onPause();
        web.evaluateJavascript("window.__onBackground && window.__onBackground()", null);
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.__onBack ? window.__onBack() : false", new ValueCallback<String>() { @Override public void onReceiveValue(String value) {
            if (!"true".equals(value)) moveTaskToBack(true);
        }});
    }

    void setBarColor(int color, boolean light) {
        runOnUiThread(new Runnable() { @Override public void run() {
            getWindow().setStatusBarColor(color);
            getWindow().setNavigationBarColor(color);
            View d = getWindow().getDecorView();
            int f = d.getSystemUiVisibility();
            if (light) f |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            else f &= ~(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
            d.setSystemUiVisibility(f);
        }});
    }
}
