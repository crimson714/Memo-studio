package com.memostudio.app;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.ArrayList;
import java.util.Locale;

@CapacitorPlugin(
    name = "MemoSpeech",
    permissions = {
        @Permission(
            alias = "microphone",
            strings = { Manifest.permission.RECORD_AUDIO }
        )
    }
)
public class MemoSpeechPlugin extends Plugin {

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private SpeechRecognizer speechRecognizer;
    private boolean shouldListen = false;
    private String currentLang = "en-US";
    private PluginCall pendingStopCall = null;
    private Runnable pendingStopTimeout = null;
    private Runnable pendingRestartRunnable = null;

    @PluginMethod
    public void getSpeechAvailability(PluginCall call) {
        boolean available = getContext() != null && SpeechRecognizer.isRecognitionAvailable(getContext());
        PermissionState perm = getPermissionState("microphone");
        JSObject ret = new JSObject();
        ret.put("available", available);
        ret.put("permission", perm != null ? perm.toString().toLowerCase(Locale.US) : "prompt");
        call.resolve(ret);
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        if (getActivity() == null) {
            call.reject("Activity unavailable.");
            return;
        }
        Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
        intent.setData(Uri.fromParts("package", getActivity().getPackageName(), null));
        getActivity().startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void startListening(PluginCall call) {
        currentLang = call.getString("lang", Locale.getDefault().toLanguageTag());
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "micPermsCallback");
            return;
        }
        startRecognizerInternal(call);
    }

    @PermissionCallback
    private void micPermsCallback(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            startRecognizerInternal(call);
        } else {
            call.reject("Microphone permission denied.", "permission_denied");
        }
    }

    private void startRecognizerInternal(PluginCall call) {
        if (getActivity() == null) {
            call.reject("Activity unavailable.");
            return;
        }
        getActivity().runOnUiThread(() -> {
            if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
                call.reject("Speech recognition service unavailable on this device.", "unavailable");
                return;
            }
            cancelPendingTimers();
            pendingStopCall = null;
            shouldListen = true;
            destroyRecognizer();
            beginRecognizerSession();
            JSObject ret = new JSObject();
            ret.put("started", true);
            call.resolve(ret);
        });
    }

    private void beginRecognizerSession() {
        if (getActivity() == null || !shouldListen) return;

        speechRecognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
        speechRecognizer.setRecognitionListener(new RecognitionListener() {
            @Override
            public void onReadyForSpeech(Bundle params) {}

            @Override
            public void onBeginningOfSpeech() {}

            @Override
            public void onRmsChanged(float rmsdB) {}

            @Override
            public void onBufferReceived(byte[] buffer) {}

            @Override
            public void onEndOfSpeech() {}

            @Override
            public void onError(int error) {
                if (pendingStopCall != null) {
                    resolvePendingStop("");
                    return;
                }
                if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
                    if (shouldListen && getActivity() != null) {
                        scheduleRecognizerRestart(150);
                    }
                    return;
                }
                shouldListen = false;
                destroyRecognizer();
                JSObject ev = new JSObject();
                ev.put("code", error);
                ev.put("message", mapSpeechError(error));
                notifyListeners("speechError", ev);
            }

            @Override
            public void onResults(Bundle results) {
                ArrayList<String> matches = results != null
                    ? results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    : null;
                String text = (matches != null && !matches.isEmpty() && matches.get(0) != null)
                    ? matches.get(0)
                    : "";

                if (!text.isEmpty()) {
                    JSObject ev = new JSObject();
                    ev.put("text", text);
                    ev.put("isFinal", true);
                    notifyListeners("speechTranscript", ev);
                }

                if (pendingStopCall != null) {
                    resolvePendingStop(text);
                    return;
                }

                if (shouldListen && getActivity() != null) {
                    scheduleRecognizerRestart(120);
                }
            }

            @Override
            public void onPartialResults(Bundle partialResults) {
                ArrayList<String> matches = partialResults != null
                    ? partialResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    : null;
                if (matches != null && !matches.isEmpty() && matches.get(0) != null) {
                    JSObject ev = new JSObject();
                    ev.put("text", matches.get(0));
                    ev.put("isFinal", false);
                    notifyListeners("speechTranscript", ev);
                }
            }

            @Override
            public void onEvent(int eventType, Bundle params) {}
        });

        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, currentLang);
        intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        speechRecognizer.startListening(intent);
    }

    private void scheduleRecognizerRestart(long delayMs) {
        if (pendingRestartRunnable != null) {
            mainHandler.removeCallbacks(pendingRestartRunnable);
        }
        pendingRestartRunnable = () -> {
            pendingRestartRunnable = null;
            if (shouldListen && getActivity() != null) {
                destroyRecognizer();
                beginRecognizerSession();
            }
        };
        mainHandler.postDelayed(pendingRestartRunnable, delayMs);
    }

    private void resolvePendingStop(String finalText) {
        if (pendingStopTimeout != null) {
            mainHandler.removeCallbacks(pendingStopTimeout);
            pendingStopTimeout = null;
        }
        PluginCall callToResolve = pendingStopCall;
        pendingStopCall = null;
        destroyRecognizer();
        if (callToResolve != null) {
            JSObject ret = new JSObject();
            ret.put("finalText", finalText != null ? finalText : "");
            callToResolve.resolve(ret);
        }
    }

    @PluginMethod
    public void stopListening(PluginCall call) {
        shouldListen = false;
        if (pendingRestartRunnable != null) {
            mainHandler.removeCallbacks(pendingRestartRunnable);
            pendingRestartRunnable = null;
        }
        if (getActivity() == null) {
            JSObject ret = new JSObject();
            ret.put("finalText", "");
            call.resolve(ret);
            return;
        }

        getActivity().runOnUiThread(() -> {
            if (speechRecognizer == null) {
                JSObject ret = new JSObject();
                ret.put("finalText", "");
                call.resolve(ret);
                return;
            }
            if (pendingStopCall != null) {
                resolvePendingStop("");
            }
            pendingStopCall = call;
            try {
                speechRecognizer.stopListening();
            } catch (Exception ignored) {
                resolvePendingStop("");
                return;
            }
            pendingStopTimeout = () -> resolvePendingStop("");
            mainHandler.postDelayed(pendingStopTimeout, 750);
        });
    }

    @PluginMethod
    public void dictateOnce(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "dictatePermsCallback");
            return;
        }
        launchDictateActivity(call);
    }

    @PermissionCallback
    private void dictatePermsCallback(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            launchDictateActivity(call);
        } else {
            call.reject("Microphone permission denied.", "permission_denied");
        }
    }

    private void launchDictateActivity(PluginCall call) {
        String lang = call.getString("lang", Locale.getDefault().toLanguageTag());
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
        intent.putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak your memo");
        try {
            startActivityForResult(call, intent, "dictateResult");
        } catch (Exception ex) {
            call.reject("Voice dictation is unavailable on this device: " + ex.getMessage());
        }
    }

    @ActivityCallback
    private void dictateResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
            ArrayList<String> matches = result.getData().getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            String text = (matches != null && !matches.isEmpty()) ? matches.get(0) : "";
            JSObject ret = new JSObject();
            ret.put("text", text);
            call.resolve(ret);
        } else {
            JSObject ret = new JSObject();
            ret.put("text", "");
            ret.put("cancelled", true);
            call.resolve(ret);
        }
    }

    private void cancelPendingTimers() {
        if (pendingRestartRunnable != null) {
            mainHandler.removeCallbacks(pendingRestartRunnable);
            pendingRestartRunnable = null;
        }
        if (pendingStopTimeout != null) {
            mainHandler.removeCallbacks(pendingStopTimeout);
            pendingStopTimeout = null;
        }
    }

    private void destroyRecognizer() {
        if (speechRecognizer != null) {
            try {
                speechRecognizer.cancel();
            } catch (Exception ignored) {}
            try {
                speechRecognizer.destroy();
            } catch (Exception ignored) {}
            speechRecognizer = null;
        }
    }

    private String mapSpeechError(int code) {
        switch (code) {
            case SpeechRecognizer.ERROR_AUDIO:
                return "Audio capture error while recording. Tap Live transcription to dictate directly.";
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                return "Microphone permission is required for speech transcription.";
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
                return "Network error during speech transcription.";
            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY:
                return "Speech recognizer is busy. Tap Live transcription to dictate.";
            case SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED:
            case SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE:
                return "Selected speech language is unavailable offline on this device.";
            default:
                return "Speech recognition stopped (code " + code + ").";
        }
    }
}
