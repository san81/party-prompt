package com.partygames.tv;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.view.KeyEvent;
import android.view.WindowManager;
import android.window.OnBackInvokedDispatcher;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Locale;
import java.util.Set;

/**
 * Party Games on a TV: a full-screen WebView on the site. Android's speech recognition and
 * text-to-speech are handed to the page as window.PartyTV, which public/playmode.js turns into
 * the Web Speech API, so the games run unchanged. The remote's mic button (or play/pause) is
 * the talk button: it fires a `tvtalk` event in the page.
 */
public class MainActivity extends Activity {
    private static final int REQ_MIC = 1;

    private WebView web;
    private SpeechRecognizer recognizer;
    private int listenId = 0;                 // the page recogniser that owns the current session
    private int pendingId = 0;                // waiting on the mic permission prompt
    private String pendingLang = "";
    private TextToSpeech tts;
    private volatile boolean ttsReady = false;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(0x1a, 0x0b, 0x2e));     // no white flash while the site wakes up
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUserAgentString(s.getUserAgentString() + " PartyGamesTV/" + BuildConfig.VERSION_NAME);
        web.addJavascriptInterface(new Bridge(), "PartyTV");
        web.setWebChromeClient(new WebChromeClient());   // getUserMedia stays off: listening goes through the bridge
        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (req.isForMainFrame()) showOffline();
            }

            @SuppressWarnings("deprecation")
            @Override
            public void onReceivedError(WebView view, int code, String description, String url) {
                if (Build.VERSION.SDK_INT < 23) showOffline();
            }
        });

        tts = new TextToSpeech(this, status -> {
            ttsReady = status == TextToSpeech.SUCCESS;
            if (!ttsReady) return;
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) {}
                @Override public void onDone(String id) { ttsEvent(id, "end"); }
                @SuppressWarnings("deprecation")
                @Override public void onError(String id) { ttsEvent(id, "error"); }
                @Override public void onStop(String id, boolean interrupted) { ttsEvent(id, "end"); }
            });
            js("window.PartyTV_voices&&PartyTV_voices()");
        });

        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::goBack);
        }
        if (state != null) web.restoreState(state);
        else web.loadUrl(BuildConfig.PARTY_URL + "/");
    }

    // The site sleeps when idle on a free host, and TVs drop Wi-Fi: say so and offer a retry.
    private void showOffline() {
        String url = JSONObject.quote(BuildConfig.PARTY_URL + "/");
        String html = "<!doctype html><meta name=viewport content='width=device-width'>"
                + "<body style='margin:0;height:100vh;display:grid;place-items:center;background:#1a0b2e;color:#fff;font:24px sans-serif;text-align:center'>"
                + "<div><p style='font-size:56px;margin:0'>📡</p><p>Can't reach Party Games.<br>Check the TV's internet, then try again.</p>"
                + "<button autofocus onclick='location.replace(" + url + ")' style='font:inherit;font-weight:700;padding:14px 32px;border:0;border-radius:12px;background:#ffd43b;color:#2a1f00'>Try again</button></div>";
        web.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
    }

    /* ---------- bridge (called from the page on a background thread) ---------- */
    private class Bridge {
        @JavascriptInterface
        public boolean canListen() {
            return SpeechRecognizer.isRecognitionAvailable(MainActivity.this);
        }

        @JavascriptInterface
        public void startListening(int id, String lang) {
            runOnUiThread(() -> listen(id, lang));
        }

        @JavascriptInterface
        public void stopListening(int id) {
            runOnUiThread(() -> {
                if (id == pendingId) { pendingId = 0; sr(id, "end", null); }
                else if (id == listenId && recognizer != null) recognizer.stopListening();   // results, then end
            });
        }

        @JavascriptInterface
        public String voices() {
            JSONArray out = new JSONArray();
            Set<Voice> all = ttsReady ? tts.getVoices() : null;
            if (all == null) return "[]";
            for (Voice v : all) {
                if (v.isNetworkConnectionRequired() || v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) continue;
                try {
                    out.put(new JSONObject().put("name", v.getName()).put("lang", v.getLocale().toLanguageTag()));
                } catch (JSONException ignored) {}
            }
            return out.toString();
        }

        @JavascriptInterface
        public void speak(int id, String text, String lang, String voiceName, double rate) {
            runOnUiThread(() -> say(id, text, lang, voiceName, rate));
        }

        @JavascriptInterface
        public void stopSpeaking() {
            if (ttsReady) tts.stop();
        }
    }

    /* ---------- speech recognition ---------- */
    private void listen(int id, String lang) {
        if (Build.VERSION.SDK_INT >= 23 && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            pendingId = id;
            pendingLang = lang;
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC);
            return;
        }
        if (recognizer == null) {
            recognizer = SpeechRecognizer.createSpeechRecognizer(this);
            recognizer.setRecognitionListener(listener);
        }
        if (listenId != 0) {                   // one session at a time: end the old one first
            int old = listenId;
            listenId = 0;
            recognizer.cancel();
            sr(old, "end", null);
        }
        listenId = id;
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
        recognizer.startListening(i);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        if (code != REQ_MIC || pendingId == 0) return;
        int id = pendingId;
        pendingId = 0;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) listen(id, pendingLang);
        else { sr(id, "error", "{\"error\":\"not-allowed\"}"); sr(id, "end", null); }
    }

    private final RecognitionListener listener = new RecognitionListener() {
        @Override public void onReadyForSpeech(Bundle params) { sr(listenId, "start", null); sr(listenId, "audiostart", null); }
        @Override public void onBeginningOfSpeech() {}
        @Override public void onRmsChanged(float rms) {}
        @Override public void onBufferReceived(byte[] buffer) {}
        @Override public void onEndOfSpeech() {}
        @Override public void onEvent(int type, Bundle params) {}

        @Override
        public void onPartialResults(Bundle results) {
            String t = firstResult(results);
            if (!t.isEmpty()) sr(listenId, "result", resultJson(t, false));
        }

        @Override
        public void onResults(Bundle results) {
            int id = listenId;
            listenId = 0;
            if (id == 0) return;
            String t = firstResult(results);
            if (!t.isEmpty()) sr(id, "result", resultJson(t, true));
            sr(id, "end", null);
        }

        @Override
        public void onError(int error) {
            int id = listenId;
            listenId = 0;
            if (id == 0) return;
            sr(id, "error", "{\"error\":\"" + webError(error) + "\"}");
            // A short pause before "end" so a page that restarts on end doesn't spin on a busy recogniser.
            web.postDelayed(() -> sr(id, "end", null), error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY || error == SpeechRecognizer.ERROR_CLIENT ? 400 : 0);
        }
    };

    private static String firstResult(Bundle b) {
        ArrayList<String> list = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return list == null || list.isEmpty() || list.get(0) == null ? "" : list.get(0).trim();
    }

    private static String resultJson(String transcript, boolean isFinal) {
        try {
            return new JSONObject().put("transcript", transcript).put("final", isFinal).toString();
        } catch (JSONException e) {
            return "null";
        }
    }

    // Android error codes → the Web Speech API's error names the games already handle.
    private static String webError(int error) {
        switch (error) {
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: return "not-allowed";
            case SpeechRecognizer.ERROR_NO_MATCH:
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT: return "no-speech";
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
            case SpeechRecognizer.ERROR_SERVER: return "network";
            case SpeechRecognizer.ERROR_AUDIO: return "audio-capture";
            case 12: case 13: return "language-not-supported";   // ERROR_LANGUAGE_NOT_SUPPORTED / _UNAVAILABLE (API 31)
            default: return "aborted";
        }
    }

    private void sr(int id, String type, String json) {
        if (id == 0) return;
        js("window.PartyTV_sr&&PartyTV_sr(" + id + "," + JSONObject.quote(type) + "," + (json == null ? "null" : json) + ")");
    }

    /* ---------- text-to-speech (the host voice) ---------- */
    private void say(int id, String text, String lang, String voiceName, double rate) {
        if (!ttsReady) { ttsEvent(String.valueOf(id), "error"); return; }
        Voice voice = null;
        Set<Voice> all = voiceName.isEmpty() ? null : tts.getVoices();
        if (all != null) for (Voice v : all) if (v.getName().equals(voiceName)) { voice = v; break; }
        if (voice != null) tts.setVoice(voice);
        else if (!lang.isEmpty()) tts.setLanguage(Locale.forLanguageTag(lang));
        tts.setSpeechRate((float) rate);
        tts.speak(text, TextToSpeech.QUEUE_ADD, null, String.valueOf(id));
    }

    private void ttsEvent(String id, String type) {
        if (id == null || !id.matches("\\d+")) return;      // only our own utterances (numeric ids)
        js("window.PartyTV_tts&&PartyTV_tts(" + id + "," + JSONObject.quote(type) + ")");
    }

    private void js(String code) {
        runOnUiThread(() -> { if (web != null) web.evaluateJavascript(code, null); });
    }

    /* ---------- remote ---------- */
    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        switch (e.getKeyCode()) {
            case KeyEvent.KEYCODE_SEARCH:
            case KeyEvent.KEYCODE_VOICE_ASSIST:
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
            case KeyEvent.KEYCODE_MEDIA_PLAY:
            case KeyEvent.KEYCODE_MEDIA_PAUSE:
                if (e.getAction() == KeyEvent.ACTION_DOWN && e.getRepeatCount() == 0) js("dispatchEvent(new CustomEvent('tvtalk'))");
                return true;
            default:
                return super.dispatchKeyEvent(e);
        }
    }

    // Back steps back through the site (game → menu), then leaves the app.
    private void goBack() {
        if (web.canGoBack()) web.goBack();
        else finish();
    }

    // Used up to Android 15 (no enableOnBackInvokedCallback in the manifest); Android 16 calls
    // the callback registered in onCreate instead. Both lead to goBack().
    @SuppressLint("GestureBackNavigation")
    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        goBack();
    }

    /* ---------- lifecycle ---------- */
    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (recognizer != null && listenId != 0) {
            int id = listenId;
            listenId = 0;
            recognizer.cancel();
            sr(id, "end", null);
        }
        if (ttsReady) tts.stop();
        web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        if (recognizer != null) recognizer.destroy();
        if (tts != null) tts.shutdown();
        web.destroy();
        super.onDestroy();
    }
}
