package com.myjournal.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;
import java.util.Calendar;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/** The Java side of the phone app: files, web requests, secrets, reminders, printing, Google sign-in. */
public class Bridge {
    static final String CHANNEL = "reminders";
    final MainActivity act;
    final WebView web;
    final File dir, media;
    final ExecutorService pool = Executors.newFixedThreadPool(4);
    final Map<Integer, String> results = new HashMap<>();
    volatile byte[] key = null;
    volatile boolean awayOnPurpose = false;
    volatile String oauthQuery = null;

    Bridge(MainActivity act, WebView web) {
        this.act = act;
        this.web = web;
        this.dir = act.getFilesDir();
        this.media = new File(dir, "images");
        media.mkdirs();
    }

    // ---------- helpers ----------
    static String safeName(String n) { return new File(n == null ? "" : n).getName(); }
    static byte[] readAll(InputStream in) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[65536];
        int r;
        while ((r = in.read(buf)) > 0) out.write(buf, 0, r);
        in.close();
        return out.toByteArray();
    }
    static byte[] readFileBytes(File f) throws Exception { return readAll(new FileInputStream(f)); }
    static void writeFileBytes(File f, byte[] data) throws Exception {
        File tmp = new File(f.getPath() + ".tmp");
        try (OutputStream o = new FileOutputStream(tmp)) { o.write(data); }
        if (f.exists()) {
            File bak = new File(f.getPath() + ".bak");
            bak.delete();
            f.renameTo(bak);
        }
        if (!tmp.renameTo(f)) throw new Exception("Could not save " + f.getName());
    }
    static String b64(byte[] b) { return Base64.encodeToString(b, Base64.NO_WRAP); }
    static byte[] unb64(String s) { return Base64.decode(s == null ? "" : s, Base64.DEFAULT); }
    void js(String code) { web.post(new Runnable() { @Override public void run() { web.evaluateJavascript(code, null); } }); }
    void emit(String channel, String data) {
        js("window.__emit && window.__emit(" + JSONObject.quote(channel) + "," + (data == null ? "null" : JSONObject.quote(data)) + ")");
    }

    // ---------- journal files ----------
    @JavascriptInterface public String readFile(String name) {
        try { File f = new File(dir, safeName(name)); return f.exists() ? b64(readFileBytes(f)) : null; } catch (Exception e) { return null; }
    }
    @JavascriptInterface public boolean writeFile(String name, String data) {
        try { writeFileBytes(new File(dir, safeName(name)), unb64(data)); return true; } catch (Exception e) { return false; }
    }
    @JavascriptInterface public boolean exists(String name) { return new File(dir, safeName(name)).exists(); }
    @JavascriptInterface public void deleteFile(String name) { new File(dir, safeName(name)).delete(); }

    @JavascriptInterface public String listMedia() {
        JSONArray a = new JSONArray();
        String[] names = media.list();
        if (names != null) for (String n : names) if (!n.endsWith(".tmp") && !n.endsWith(".bak")) a.put(n);
        return a.toString();
    }
    @JavascriptInterface public String readMedia(String name) {
        try { File f = new File(media, safeName(name)); return f.exists() ? b64(readFileBytes(f)) : null; } catch (Exception e) { return null; }
    }
    @JavascriptInterface public boolean writeMedia(String name, String data) {
        try {
            File f = new File(media, safeName(name));
            try (OutputStream o = new FileOutputStream(f)) { o.write(unb64(data)); }
            return true;
        } catch (Exception e) { return false; }
    }

    /** The key that opens encrypted photos while the journal is unlocked (empty = locked / not encrypted). */
    @JavascriptInterface public void setKey(String k) { key = (k == null || k.isEmpty()) ? null : unb64(k); }

    /** Photos and voice notes for the screen: decrypted here, never written anywhere unencrypted. */
    byte[] readMediaForView(String name) {
        try {
            File f = new File(media, safeName(name));
            if (!f.exists()) return null;
            byte[] buf = readFileBytes(f);
            if (buf.length > 33 && buf[0] == 'J' && buf[1] == 'E' && buf[2] == 'N' && buf[3] == 'C' && buf[4] == '1') {
                if (key == null) return null;
                byte[] iv = Arrays.copyOfRange(buf, 5, 17);
                byte[] tag = Arrays.copyOfRange(buf, 17, 33);
                byte[] body = Arrays.copyOfRange(buf, 33, buf.length);
                byte[] input = new byte[body.length + 16];
                System.arraycopy(body, 0, input, 0, body.length);
                System.arraycopy(tag, 0, input, body.length, 16);
                Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
                c.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, iv));
                return c.doFinal(input);
            }
            return buf;
        } catch (Exception e) { return null; }
    }


    static final java.util.Set<String> STANDARD = new java.util.HashSet<String>(java.util.Arrays.asList("GET", "POST", "PUT", "DELETE", "HEAD", "OPTIONS", "PATCH"));

    /** Home network (192.168.x, 10.x, 172.16-31.x), Tailscale (100.64-127.x, *.ts.net), *.local and plain names. */
    static boolean isHomeAddress(String host) {
        if (host == null) return false;
        String h = host.toLowerCase();
        if (h.equals("localhost") || h.endsWith(".local") || h.endsWith(".ts.net") || h.endsWith(".lan") || h.endsWith(".home.arpa") || !h.contains(".")) return true;
        String[] p = h.split("\\.");
        if (p.length != 4) return false;
        try {
            int a = Integer.parseInt(p[0]), b = Integer.parseInt(p[1]);
            return a == 10 || a == 127 || (a == 192 && b == 168) || (a == 172 && b >= 16 && b <= 31) || (a == 100 && b >= 64 && b <= 127);
        } catch (NumberFormatException e) { return false; }
    }

    /** A small HTTP/1.1 client over a socket, for WebDAV methods Android's HttpURLConnection refuses. */
    static void rawRequest(JSONObject res, String method, String url, String headersJson, String bodyB64) throws Exception {
        URL u = new URL(url);
        boolean tls = u.getProtocol().equals("https");
        int port = u.getPort() > 0 ? u.getPort() : (tls ? 443 : 80);
        Socket sock;
        if (tls) {
            javax.net.ssl.SSLSocket ss = (javax.net.ssl.SSLSocket) javax.net.ssl.SSLSocketFactory.getDefault().createSocket();
            ss.connect(new java.net.InetSocketAddress(u.getHost(), port), 30000);
            javax.net.ssl.SSLParameters prm = ss.getSSLParameters();
            prm.setEndpointIdentificationAlgorithm("HTTPS");
            ss.setSSLParameters(prm);
            ss.startHandshake();
            sock = ss;
        } else {
            sock = new Socket();
            sock.connect(new java.net.InetSocketAddress(u.getHost(), port), 30000);
        }
        sock.setSoTimeout(600000);
        try {
            byte[] body = (bodyB64 != null && !bodyB64.isEmpty()) ? unb64(bodyB64) : new byte[0];
            StringBuilder sb = new StringBuilder();
            String path = (u.getPath() == null || u.getPath().isEmpty()) ? "/" : u.getPath();
            if (u.getQuery() != null) path += "?" + u.getQuery();
            sb.append(method).append(' ').append(path).append(" HTTP/1.1\r\n");
            sb.append("Host: ").append(u.getHost()).append(u.getPort() > 0 ? ":" + u.getPort() : "").append("\r\n");
            sb.append("Connection: close\r\n");
            JSONObject h = new JSONObject(headersJson == null || headersJson.isEmpty() ? "{}" : headersJson);
            java.util.Iterator<String> it = h.keys();
            while (it.hasNext()) {
                String k = it.next(); String lk = k.toLowerCase();
                if (lk.equals("content-length") || lk.equals("host") || lk.equals("connection") || lk.equals("accept-encoding")) continue;
                sb.append(k).append(": ").append(h.getString(k).replaceAll("[\r\n]", " ")).append("\r\n");
            }
            sb.append("Content-Length: ").append(body.length).append("\r\n\r\n");
            OutputStream o = sock.getOutputStream();
            o.write(sb.toString().getBytes("UTF-8"));
            o.write(body);
            o.flush();
            byte[] all = readAll(sock.getInputStream());
            int i = 0;
            for (; i + 3 < all.length; i++) if (all[i] == '\r' && all[i + 1] == '\n' && all[i + 2] == '\r' && all[i + 3] == '\n') break;
            if (i + 3 >= all.length) throw new Exception("The server's answer was cut off.");
            String[] lines = new String(all, 0, i, "ISO-8859-1").split("\r\n");
            String[] st = lines[0].split(" ", 3);
            int status = Integer.parseInt(st[1]);
            JSONObject hs = new JSONObject();
            boolean chunked = false;
            for (int k = 1; k < lines.length; k++) {
                int c = lines[k].indexOf(':'); if (c < 0) continue;
                String name = lines[k].substring(0, c).trim().toLowerCase(), val = lines[k].substring(c + 1).trim();
                if (name.equals("transfer-encoding") && val.toLowerCase().contains("chunked")) chunked = true;
                if (name.equals("content-length") || name.equals("transfer-encoding") || name.equals("content-encoding")) continue;
                hs.put(name, hs.has(name) ? hs.getString(name) + ", " + val : val);
            }
            byte[] rest = java.util.Arrays.copyOfRange(all, i + 4, all.length);
            if (chunked) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                int p = 0;
                while (p < rest.length) {
                    int e = p; while (e + 1 < rest.length && !(rest[e] == '\r' && rest[e + 1] == '\n')) e++;
                    String sz = new String(rest, p, e - p, "ISO-8859-1").split(";")[0].trim();
                    int n = sz.isEmpty() ? 0 : Integer.parseInt(sz, 16);
                    if (n == 0) break;
                    out.write(rest, e + 2, Math.min(n, rest.length - e - 2));
                    p = e + 2 + n + 2;
                }
                rest = out.toByteArray();
            }
            res.put("status", status);
            res.put("statusText", st.length > 2 ? st[2] : "");
            res.put("headers", hs);
            res.put("body", b64(rest));
        } finally { try { sock.close(); } catch (Exception ignored) {} }
    }


    /** Lets the person pick where to save a file (for example Downloads) and copies one of the app's files there. */
    @JavascriptInterface public void saveFileAs(final String internalName, final String displayName, final String mime) {
        act.runOnUiThread(new Runnable() { @Override public void run() {
            act.pendingSave = new File(dir, new File(internalName).getName());
            Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType(mime);
            i.putExtra(Intent.EXTRA_TITLE, displayName);
            awayOnPurpose = true;
            act.startActivityForResult(i, MainActivity.SAVE_FILE);
        } });
    }

    // ---------- web requests ----------
    @JavascriptInterface public void http(int id, String method, String url, String headersJson, String bodyB64) {
        pool.execute(new Runnable() { @Override public void run() {
            JSONObject res = new JSONObject();
            HttpURLConnection c = null;
            try {
                String m0 = method == null ? "GET" : method.toUpperCase();
                boolean plain = url.startsWith("http://");
                if (plain && !isHomeAddress(new URL(url).getHost())) throw new Exception("Only secure (https) addresses are allowed, except for your home network or Tailscale.");
                if (!plain && !url.startsWith("https://")) throw new Exception("Only web addresses are allowed.");
                if (plain || !STANDARD.contains(m0)) {
                    // WebDAV (Synology): methods like PROPFIND and MKCOL, and http inside the home network
                    rawRequest(res, m0, url, headersJson, bodyB64);
                    synchronized (results) { results.put(id, res.toString()); }
                    js("window.__httpDone && window.__httpDone(" + id + ")");
                    return;
                }
                c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(30000);
                c.setReadTimeout(600000);
                String m = method == null ? "GET" : method.toUpperCase();
                if (m.equals("PATCH")) { c.setRequestMethod("POST"); c.setRequestProperty("X-HTTP-Method-Override", "PATCH"); }
                else c.setRequestMethod(m);
                JSONObject h = new JSONObject(headersJson == null || headersJson.isEmpty() ? "{}" : headersJson);
                java.util.Iterator<String> it = h.keys();
                while (it.hasNext()) {
                    String k = it.next();
                    String lk = k.toLowerCase();
                    if (lk.equals("content-length") || lk.equals("accept-encoding") || lk.equals("host") || lk.equals("connection")) continue;
                    c.setRequestProperty(k, h.getString(k));
                }
                if (bodyB64 != null && !bodyB64.isEmpty()) {
                    byte[] body = unb64(bodyB64);
                    c.setDoOutput(true);
                    c.setFixedLengthStreamingMode(body.length);
                    try (OutputStream o = c.getOutputStream()) { o.write(body); }
                }
                int status = c.getResponseCode();
                InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream();
                byte[] data = in == null ? new byte[0] : readAll(in);
                JSONObject hs = new JSONObject();
                for (Map.Entry<String, List<String>> e : c.getHeaderFields().entrySet()) {
                    if (e.getKey() == null) continue;
                    hs.put(e.getKey().toLowerCase(), String.join(", ", e.getValue()));
                }
                hs.remove("content-encoding");
                hs.remove("content-length");
                res.put("status", status);
                res.put("statusText", c.getResponseMessage() == null ? "" : c.getResponseMessage());
                res.put("headers", hs);
                res.put("body", b64(data));
            } catch (Exception e) {
                try { res.put("error", String.valueOf(e.getMessage())); } catch (Exception ignored) {}
            } finally { if (c != null) c.disconnect(); }
            synchronized (results) { results.put(id, res.toString()); }
            js("window.__httpDone && window.__httpDone(" + id + ")");
        }});
    }
    @JavascriptInterface public String httpResult(int id) { synchronized (results) { return results.remove(id); } }

    // ---------- secrets (API key, Google sign-in) ----------
    SecretKey secretKey() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias("myjournal-secrets")) return ((KeyStore.SecretKeyEntry) ks.getEntry("myjournal-secrets", null)).getSecretKey();
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        g.init(new KeyGenParameterSpec.Builder("myjournal-secrets", KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
        return g.generateKey();
    }
    @JavascriptInterface public boolean secretPut(String name, String value) {
        try {
            File f = new File(dir, "secret-" + safeName(name) + ".bin");
            if (value == null || value.isEmpty()) { f.delete(); return true; }
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, secretKey());
            byte[] iv = c.getIV();
            byte[] body = c.doFinal(value.getBytes(StandardCharsets.UTF_8));
            byte[] out = new byte[1 + iv.length + body.length];
            out[0] = (byte) iv.length;
            System.arraycopy(iv, 0, out, 1, iv.length);
            System.arraycopy(body, 0, out, 1 + iv.length, body.length);
            writeFileBytes(f, out);
            new File(f.getPath() + ".bak").delete();
            return true;
        } catch (Exception e) { return false; }
    }
    @JavascriptInterface public String secretGet(String name) {
        try {
            File f = new File(dir, "secret-" + safeName(name) + ".bin");
            if (!f.exists()) return null;
            byte[] all = readFileBytes(f);
            int n = all[0];
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, secretKey(), new GCMParameterSpec(128, Arrays.copyOfRange(all, 1, 1 + n)));
            return new String(c.doFinal(Arrays.copyOfRange(all, 1 + n, all.length)), StandardCharsets.UTF_8);
        } catch (Exception e) { return null; }
    }

    // ---------- Google sign-in: catch Google's answer on this phone (127.0.0.1) ----------
    @JavascriptInterface public int oauthListen() {
        try {
            final ServerSocket server = new ServerSocket(0, 5, InetAddress.getByName("127.0.0.1"));
            server.setSoTimeout(5 * 60 * 1000);
            oauthQuery = null;
            pool.execute(new Runnable() { @Override public void run() {
                try {
                    while (true) {
                        Socket s = server.accept();
                        try {
                            InputStream in = s.getInputStream();
                            StringBuilder line = new StringBuilder();
                            int ch;
                            while ((ch = in.read()) != -1 && ch != '\n') line.append((char) ch);
                            String[] parts = line.toString().trim().split(" ");
                            String target = parts.length > 1 ? parts[1] : "/";
                            if (!target.startsWith("/?")) {
                                s.getOutputStream().write("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".getBytes(StandardCharsets.UTF_8));
                                s.close();
                                continue;
                            }
                            String page = "<!DOCTYPE html><html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width'>"
                                    + "<style>body{font-family:sans-serif;background:#0d0f14;color:#e8e6f0;display:flex;align-items:center;justify-content:center;height:90vh;text-align:center}"
                                    + "a{display:inline-block;margin-top:18px;background:#a78bfa;color:#15121f;padding:14px 22px;border-radius:12px;text-decoration:none;font-weight:600}</style></head>"
                                    + "<body><div><h1>My Journal</h1><p>You're signed in. Going back to My Journal…</p>"
                                    + "<a href='intent://signed-in#Intent;scheme=myjournal;package=com.myjournal.app;end'>Back to My Journal</a></div>"
                                    + "<script>setTimeout(function(){location.href='intent://signed-in#Intent;scheme=myjournal;package=com.myjournal.app;end'},600)</script></body></html>";
                            byte[] body = page.getBytes(StandardCharsets.UTF_8);
                            OutputStream o = s.getOutputStream();
                            o.write(("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: " + body.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.UTF_8));
                            o.write(body);
                            o.flush();
                            s.close();
                            oauthQuery = target.substring(2);
                            js("window.__oauthDone && window.__oauthDone()");
                            break;
                        } catch (Exception e) { try { s.close(); } catch (Exception ignored) {} }
                    }
                } catch (Exception ignored) {
                } finally { try { server.close(); } catch (Exception ignored) {} }
            }});
            return server.getLocalPort();
        } catch (Exception e) { return -1; }
    }
    @JavascriptInterface public String oauthResult() { String q = oauthQuery; oauthQuery = null; return q; }

    // ---------- share & copy ----------
    @JavascriptInterface public void shareText(final String text, final String title) {
        awayOnPurpose = true;
        act.runOnUiThread(new Runnable() { @Override public void run() {
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("text/plain");
            send.putExtra(Intent.EXTRA_TEXT, text);
            if (title != null && !title.isEmpty()) send.putExtra(Intent.EXTRA_SUBJECT, title);
            act.startActivity(Intent.createChooser(send, "Share entry"));
        } });
    }
    @JavascriptInterface public void copyText(final String text) {
        act.runOnUiThread(new Runnable() { @Override public void run() {
            android.content.ClipboardManager cm = (android.content.ClipboardManager) act.getSystemService(Context.CLIPBOARD_SERVICE);
            cm.setPrimaryClip(android.content.ClipData.newPlainText("My Journal entry", text));
        } });
    }

    // ---------- links, look, version ----------
    @JavascriptInterface public void openUrl(String url) {
        if (url == null || !(url.startsWith("https://") || url.startsWith("http://127.0.0.1"))) return;
        awayOnPurpose = true;
        act.runOnUiThread(new Runnable() { @Override public void run() {
            try { act.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception ignored) {}
        }});
    }
    @JavascriptInterface public void setBarColor(String color, boolean light) {
        try { act.setBarColor(Color.parseColor(color.trim()), light); } catch (Exception ignored) {}
    }
    // ---------- speech (dictation + voice call) ----------
    private Voice voice;
    Voice voice() { if (voice == null) voice = new Voice(act, this); return voice; }
    @JavascriptInterface public boolean voiceAvailable() { return android.speech.SpeechRecognizer.isRecognitionAvailable(act); }
    @JavascriptInterface public void voiceListen(final String lang) { act.runOnUiThread(new Runnable() { @Override public void run() { voice().listen(lang); } }); }
    @JavascriptInterface public void voiceStop() { act.runOnUiThread(new Runnable() { @Override public void run() { voice().stopListening(); } }); }
    @JavascriptInterface public void voiceSpeak(final String text, final String id, final double rate) { act.runOnUiThread(new Runnable() { @Override public void run() { voice().speak(text, id, (float) rate); } }); }
    @JavascriptInterface public void voiceQuiet() { act.runOnUiThread(new Runnable() { @Override public void run() { voice().stopSpeaking(); } }); }
    // ---------- quiet sessions: keep going with the screen off, and tick once a second because a hidden page's own timers slow down ----------
    private final android.os.Handler calmClock = new android.os.Handler(android.os.Looper.getMainLooper());
    private final Runnable calmTick = new Runnable() { @Override public void run() { js("window.__calmTick && window.__calmTick()"); calmClock.postDelayed(this, 1000); } };
    @JavascriptInterface public void calmOn(final String name) {
        act.runOnUiThread(new Runnable() { @Override public void run() {
            calmClock.removeCallbacks(calmTick); calmClock.postDelayed(calmTick, 1000);
            try { act.startForegroundService(new Intent(act, CalmService.class).putExtra("name", name)); } catch (Exception ignored) { }
        }});
    }
    @JavascriptInterface public void calmOff() { act.runOnUiThread(new Runnable() { @Override public void run() { calmStop(); } }); }
    void calmStop() {
        calmClock.removeCallbacks(calmTick);
        try { act.stopService(new Intent(act, CalmService.class)); } catch (Exception ignored) { }
    }
    void voiceDestroy() { if (voice != null) voice.destroy(); voice = null; }

    @JavascriptInterface public String appVersion() {
        try { return act.getPackageManager().getPackageInfo(act.getPackageName(), 0).versionName; } catch (Exception e) { return "1.1.0"; }
    }
    @JavascriptInterface public void ready() { act.runOnUiThread(new Runnable() { @Override public void run() { act.deliverPendingReminder(); } }); }

    // ---------- save as PDF (Android's print screen) ----------
    @JavascriptInterface public void print(String html, String name) {
        awayOnPurpose = true;
        act.runOnUiThread(new Runnable() { @Override public void run() {
            WebView pv = new WebView(act);
            pv.getSettings().setJavaScriptEnabled(false);
            pv.setWebViewClient(new WebViewClient() {
                @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                    if (!MainActivity.HOST.equals(r.getUrl().getHost())) return null;
                    return act.serve(r.getUrl().getPath());
                }
                @Override public void onPageFinished(WebView v, String url) {
                    v.postDelayed(new Runnable() { @Override public void run() {
                        PrintManager pm = (PrintManager) act.getSystemService(Context.PRINT_SERVICE);
                        String job = (name == null || name.isEmpty()) ? "My Journal" : name;
                        pm.print(job, v.createPrintDocumentAdapter(job), new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.NA_LETTER).build());
                        act.printViews.add(v);
                    }}, 700);
                }
            });
            pv.loadDataWithBaseURL("https://" + MainActivity.HOST + "/", html, "text/html", "utf-8", null);
        }});
    }

    // ---------- reminders ----------
    @JavascriptInterface public void setReminders(String json) {
        act.getSharedPreferences("reminders", Context.MODE_PRIVATE).edit().putString("list", json == null ? "[]" : json).apply();
        try {
            JSONArray a = new JSONArray(json == null ? "[]" : json);
            boolean any = false;
            for (int i = 0; i < a.length(); i++) if (a.getJSONObject(i).optBoolean("enabled")) any = true;
            if (any) askNotificationPermission();
        } catch (Exception ignored) {}
        scheduleAll(act);
    }
    @JavascriptInterface public void testNotification() {
        askNotificationPermission();
        notify(act, 9999, "My Journal", "Reminders are working. 🌸", null);
    }
    void askNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33 && act.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            act.runOnUiThread(new Runnable() { @Override public void run() { act.requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 43); } });
        }
    }

    static void ensureChannel(Context c) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Journal reminders", NotificationManager.IMPORTANCE_DEFAULT);
            ch.setDescription("Gentle reminders to write in your journal");
            nm.createNotificationChannel(ch);
        }
    }
    static void notify(Context c, int id, String title, String text, String notebookId) {
        ensureChannel(c);
        Intent open = new Intent(c, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (id != 9999) { open.putExtra("fromReminder", true); open.putExtra("notebookId", notebookId); }
        PendingIntent pi = PendingIntent.getActivity(c, id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        android.app.Notification n = new android.app.Notification.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_notify)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new android.app.Notification.BigTextStyle().bigText(text))
                .setContentIntent(pi)
                .setAutoCancel(true)
                .build();
        ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).notify(id, n);
    }

    static JSONArray reminders(Context c) {
        try { return new JSONArray(c.getSharedPreferences("reminders", Context.MODE_PRIVATE).getString("list", "[]")); } catch (Exception e) { return new JSONArray(); }
    }
    /** Sets one alarm per reminder for its next time. Old alarms are replaced. */
    static void scheduleAll(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        SharedPreferences sp = c.getSharedPreferences("reminders", Context.MODE_PRIVATE);
        int oldCount = sp.getInt("count", 0);
        for (int i = 0; i < Math.max(oldCount, 20); i++) {
            PendingIntent old = PendingIntent.getBroadcast(c, 100 + i, new Intent(c, ReminderReceiver.class), PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
            if (old != null) { am.cancel(old); old.cancel(); }
        }
        JSONArray a = reminders(c);
        int n = 0;
        for (int i = 0; i < a.length(); i++) {
            JSONObject r = a.optJSONObject(i);
            if (r == null || !r.optBoolean("enabled")) continue;
            long when = nextTime(r);
            if (when <= 0) continue;
            Intent it = new Intent(c, ReminderReceiver.class);
            it.putExtra("index", i);
            PendingIntent pi = PendingIntent.getBroadcast(c, 100 + i, it, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            boolean exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
            if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pi);
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pi);
            n = i + 1;
        }
        sp.edit().putInt("count", n).apply();
    }
    /** Next time this reminder should ring (time "HH:MM", optional days 0=Sun..6=Sat). */
    static long nextTime(JSONObject r) {
        try {
            String[] hm = r.optString("time", "20:00").split(":");
            int h = Integer.parseInt(hm[0]), m = Integer.parseInt(hm[1]);
            JSONArray days = r.optJSONArray("days");
            Calendar cal = Calendar.getInstance();
            cal.set(Calendar.SECOND, 0);
            cal.set(Calendar.MILLISECOND, 0);
            cal.set(Calendar.HOUR_OF_DAY, h);
            cal.set(Calendar.MINUTE, m);
            long now = System.currentTimeMillis();
            for (int k = 0; k < 8; k++) {
                if (cal.getTimeInMillis() > now + 5000) {
                    int dow = cal.get(Calendar.DAY_OF_WEEK) - 1;
                    boolean ok = days == null || days.length() == 0;
                    if (!ok) for (int j = 0; j < days.length(); j++) if (days.optInt(j, -1) == dow) ok = true;
                    if (ok) return cal.getTimeInMillis();
                }
                cal.add(Calendar.DAY_OF_MONTH, 1);
            }
        } catch (Exception ignored) {}
        return -1;
    }
}
