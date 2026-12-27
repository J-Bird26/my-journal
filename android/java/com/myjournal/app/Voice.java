package com.myjournal.app;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.Locale;

/**
 * Speech for the phone app: the phone's own speech recognizer (live dictation and the voice call)
 * and the phone's own text-to-speech voice (the call reading its questions out loud).
 * Everything is reported to the web page through window.__voice(type, text).
 */
class Voice {
    private final MainActivity act;
    private final Bridge bridge;
    private SpeechRecognizer sr;
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private String pendingSpeak = null, pendingId = null;
    private float rate = 1.0f;

    Voice(MainActivity act, Bridge bridge) { this.act = act; this.bridge = bridge; }

    private void emit(String type, String text) {
        bridge.js("window.__voice && window.__voice(" + JSONObject.quote(type) + "," + JSONObject.quote(text == null ? "" : text) + ")");
    }

    boolean canListen() { return SpeechRecognizer.isRecognitionAvailable(act); }

    /** Starts listening once. Results: partial, final, error:<code>. Must run on the UI thread. */
    void listen(final String lang) {
        if (act.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            act.askMic(new Runnable() { @Override public void run() { listen(lang); } },
                       new Runnable() { @Override public void run() { emit("error:permission", ""); } });
            return;
        }
        if (!canListen()) { emit("error:unavailable", ""); return; }
        if (sr == null) {
            sr = SpeechRecognizer.createSpeechRecognizer(act);
            sr.setRecognitionListener(new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle b) { emit("ready", ""); }
                @Override public void onBeginningOfSpeech() { emit("speaking", ""); }
                @Override public void onRmsChanged(float v) { }
                @Override public void onBufferReceived(byte[] b) { }
                @Override public void onEndOfSpeech() { }
                @Override public void onError(int code) { emit("error:" + code, ""); }
                @Override public void onResults(Bundle b) { emit("final", first(b)); }
                @Override public void onPartialResults(Bundle b) { emit("partial", first(b)); }
                @Override public void onEvent(int t, Bundle b) { }
            });
        }
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, (lang == null || lang.isEmpty()) ? Locale.getDefault().toLanguageTag() : lang);
        i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2500L);
        i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 2000L);
        i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 4000L);
        i.putExtra("android.speech.extra.ENABLE_FORMATTING", "quality"); // punctuation on newer phones
        try { sr.cancel(); sr.startListening(i); } catch (Exception e) { emit("error:start", String.valueOf(e.getMessage())); }
    }

    private static String first(Bundle b) {
        ArrayList<String> r = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return (r == null || r.isEmpty()) ? "" : r.get(0);
    }

    void stopListening() { if (sr != null) { try { sr.cancel(); } catch (Exception ignored) { } } }

    /** Reads text aloud with the phone's voice; reports spoken:<id> when finished. */
    void speak(String text, String id, float r) {
        rate = r > 0.3f && r < 3f ? r : 1.0f;
        if (tts == null) {
            pendingSpeak = text; pendingId = id;
            tts = new TextToSpeech(act, new TextToSpeech.OnInitListener() {
                @Override public void onInit(int status) {
                    if (status != TextToSpeech.SUCCESS) { emit("spoken", pendingId); emit("error:tts", ""); return; }
                    ttsReady = true;
                    tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                        @Override public void onStart(String u) { }
                        @Override public void onDone(String u) { emit("spoken", u); }
                        @Override public void onError(String u) { emit("spoken", u); }
                        @Override public void onStop(String u, boolean interrupted) { emit("spoken", u); }
                    });
                    if (pendingSpeak != null) { say(pendingSpeak, pendingId); pendingSpeak = null; }
                }
            });
            return;
        }
        if (!ttsReady) { pendingSpeak = text; pendingId = id; return; }
        say(text, id);
    }

    private void say(String text, String id) {
        tts.setSpeechRate(rate);
        Bundle p = new Bundle();
        p.putString(TextToSpeech.Engine.KEY_PARAM_UTTERANCE_ID, id);
        int r = tts.speak(text, TextToSpeech.QUEUE_FLUSH, p, id);
        if (r != TextToSpeech.SUCCESS) emit("spoken", id);
    }

    void stopSpeaking() { if (tts != null) { try { tts.stop(); } catch (Exception ignored) { } } }

    void destroy() {
        if (sr != null) { try { sr.destroy(); } catch (Exception ignored) { } sr = null; }
        if (tts != null) { try { tts.shutdown(); } catch (Exception ignored) { } tts = null; ttsReady = false; }
    }
}
