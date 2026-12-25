package com.therealadamm.lifehub;

import android.Manifest;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;

/** What the web page can't do alone: listen until told to stop, ask for a fingerprint, and feed the widget. */
@CapacitorPlugin(name = "Life", permissions = { @Permission(alias = "mic", strings = { Manifest.permission.RECORD_AUDIO }) })
public class LifePlugin extends Plugin {

    private final Handler main = new Handler(Looper.getMainLooper());
    private SpeechRecognizer recognizer;
    private final StringBuilder heard = new StringBuilder();
    private String partial = "";
    private String lang;
    private boolean wanted = false;
    private int failures = 0;
    private PluginCall stopping;

    // ---- Opened from the widget ----

    @PluginMethod
    public void launch(PluginCall call) {
        JSObject r = new JSObject();
        r.put("open", takeOpen(getActivity().getIntent()));
        call.resolve(r);
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        String open = takeOpen(intent);
        if (open.isEmpty()) return;
        JSObject r = new JSObject();
        r.put("open", open);
        notifyListeners("open", r, true);
    }

    private String takeOpen(Intent intent) {
        // A restart from the recent-apps list replays the old intent; that isn't a new tap on the mic.
        if (intent == null || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return "";
        String open = intent.getStringExtra("open");
        intent.removeExtra("open");
        return "talk".equals(open) ? open : "";
    }

    // ---- Widget ----

    @PluginMethod
    public void widget(PluginCall call) {
        getContext()
            .getSharedPreferences(LifeWidget.PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString("written", call.getString("written", ""))
            .apply();
        LifeWidget.refresh(getContext());
        call.resolve();
    }

    // ---- Lock: fingerprint, or the phone's own PIN so it can never lock its owner out ----

    @PluginMethod
    public void canLock(PluginCall call) {
        KeyguardManager km = (KeyguardManager) getContext().getSystemService(Context.KEYGUARD_SERVICE);
        JSObject r = new JSObject();
        r.put("ok", Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && km != null && km.isDeviceSecure());
        call.resolve(r);
    }

    @PluginMethod
    public void unlock(PluginCall call) {
        KeyguardManager km = (KeyguardManager) getContext().getSystemService(Context.KEYGUARD_SERVICE);
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R || km == null || !km.isDeviceSecure()) {
            call.resolve(); // the phone itself has no screen lock, so there is nothing to check against
            return;
        }
        main.post(() ->
            new BiometricPrompt.Builder(getActivity())
                .setTitle("Unlock LifeHub")
                .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG | BiometricManager.Authenticators.DEVICE_CREDENTIAL)
                .build()
                .authenticate(
                    new CancellationSignal(),
                    getContext().getMainExecutor(),
                    new BiometricPrompt.AuthenticationCallback() {
                        @Override
                        public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                            call.resolve();
                        }

                        @Override
                        public void onAuthenticationError(int code, CharSequence message) {
                            call.reject(String.valueOf(message));
                        }
                    }
                )
        );
    }

    // ---- Voice ----

    @PluginMethod
    public void listen(PluginCall call) {
        if (getPermissionState("mic") != PermissionState.GRANTED) {
            requestPermissionForAlias("mic", call, "micAnswered");
            return;
        }
        begin(call);
    }

    @PermissionCallback
    private void micAnswered(PluginCall call) {
        if (getPermissionState("mic") == PermissionState.GRANTED) begin(call);
        else call.reject("LifeHub needs the microphone to hear you. You can turn it on in the phone's app settings.");
    }

    private void begin(PluginCall call) {
        if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
            call.reject("This phone has no voice typing service.");
            return;
        }
        main.post(() -> {
            heard.setLength(0);
            partial = "";
            failures = 0;
            lang = call.getString("lang", "en-US");
            wanted = true;
            listenAgain();
            call.resolve();
        });
    }

    /** Android stops after each pause in speech, so keep starting again until the user says they're done. */
    private void listenAgain() {
        if (!wanted) return;
        release();
        recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
        recognizer.setRecognitionListener(new Ear());
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        if (lang != null) i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
        i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 30000);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            i.putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS);
            i.putExtra(RecognizerIntent.EXTRA_ENABLE_FORMATTING, RecognizerIntent.FORMATTING_OPTIMIZE_QUALITY);
        }
        recognizer.startListening(i);
    }

    private void keep(Bundle b) {
        String s = first(b);
        if (s.isEmpty()) s = partial;
        partial = "";
        if (!s.trim().isEmpty()) {
            if (heard.length() > 0) heard.append(' ');
            heard.append(s.trim());
        }
        tell();
    }

    private static String first(Bundle b) {
        ArrayList<String> all = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return all == null || all.isEmpty() || all.get(0) == null ? "" : all.get(0);
    }

    private String all() {
        return (heard + " " + partial).trim();
    }

    private void tell() {
        JSObject r = new JSObject();
        r.put("text", all());
        notifyListeners("heard", r);
    }

    private void release() {
        if (recognizer != null) {
            recognizer.destroy();
            recognizer = null;
        }
    }

    @PluginMethod
    public void done(PluginCall call) {
        main.post(() -> {
            wanted = false;
            stopping = call;
            if (recognizer != null) recognizer.stopListening();
            main.postDelayed(this::finish, 1500); // the last words can still be on their way
        });
    }

    private void finish() {
        if (stopping == null) return;
        PluginCall call = stopping;
        stopping = null;
        release();
        JSObject r = new JSObject();
        r.put("text", all());
        call.resolve(r);
    }

    @Override
    protected void handleOnDestroy() {
        wanted = false;
        release();
    }

    private class Ear implements RecognitionListener {

        @Override
        public void onRmsChanged(float db) {
            JSObject r = new JSObject();
            r.put("v", Math.max(0, Math.min(1, (db + 2) / 12)));
            notifyListeners("level", r);
        }

        @Override
        public void onPartialResults(Bundle b) {
            String s = first(b);
            if (s.isEmpty()) return;
            failures = 0;
            partial = s;
            tell();
        }

        @Override
        public void onSegmentResults(Bundle b) {
            keep(b);
        }

        @Override
        public void onEndOfSegmentedSession() {
            keep(null);
            next();
        }

        @Override
        public void onResults(Bundle b) {
            keep(b);
            next();
        }

        @Override
        public void onError(int code) {
            keep(null); // half-heard words are better than none
            if (stopping != null) {
                finish();
                return;
            }
            boolean quiet = code == SpeechRecognizer.ERROR_NO_MATCH || code == SpeechRecognizer.ERROR_SPEECH_TIMEOUT;
            boolean badLanguage = code == 12 || code == 13; // ERROR_LANGUAGE_NOT_SUPPORTED / UNAVAILABLE
            if (badLanguage && lang != null) lang = null;
            else if (!quiet) failures++;
            if (failures >= 4) {
                wanted = false;
                release();
                JSObject r = new JSObject();
                r.put("network", code == SpeechRecognizer.ERROR_NETWORK || code == SpeechRecognizer.ERROR_NETWORK_TIMEOUT);
                notifyListeners("deaf", r);
                return;
            }
            main.postDelayed(LifePlugin.this::listenAgain, quiet ? 50 : 400);
        }

        private void next() {
            failures = 0;
            if (stopping != null) finish();
            else main.post(LifePlugin.this::listenAgain);
        }

        @Override
        public void onReadyForSpeech(Bundle b) {}

        @Override
        public void onBeginningOfSpeech() {}

        @Override
        public void onBufferReceived(byte[] b) {}

        @Override
        public void onEndOfSpeech() {}

        @Override
        public void onEvent(int type, Bundle b) {}
    }
}
