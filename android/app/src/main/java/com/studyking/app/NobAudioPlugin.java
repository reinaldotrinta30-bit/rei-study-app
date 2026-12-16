package com.studyking.app;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import androidx.core.content.ContextCompat;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "NobAudio")
public class NobAudioPlugin extends Plugin {

    private AudioFocusRequest mediaFocusRequest;

    private final AudioManager.OnAudioFocusChangeListener focusListener = focusChange -> {
        // Mantém resiliência a notificações curtas sem derrubar a sessão ativa do NOB
    };

    private AudioManager getAudioManager() {
        Context ctx = getContext();
        if (ctx == null) return null;
        return (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
    }

    private void lockVolumeStreamToMusic() {
        Activity activity = getActivity();
        if (activity != null) {
            activity.runOnUiThread(() -> activity.setVolumeControlStream(AudioManager.STREAM_MUSIC));
        }
    }

    @PluginMethod
    @SuppressWarnings("deprecation")
    public void resetAudioRoute(PluginCall call) {
        AudioManager am = getAudioManager();
        if (am != null) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    am.clearCommunicationDevice();
                }
            } catch (Exception ignored) {}

            try {
                if (am.isBluetoothScoOn()) {
                    am.stopBluetoothSco();
                    am.setBluetoothScoOn(false);
                }
            } catch (Exception ignored) {}

            try {
                if (am.getMode() != AudioManager.MODE_NORMAL) {
                    am.setMode(AudioManager.MODE_NORMAL);
                }
            } catch (Exception ignored) {}
        }

        lockVolumeStreamToMusic();

        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void prepareVoiceAudio(PluginCall call) {
        AudioManager am = getAudioManager();
        if (am != null) {
            requestFocusInternal(am, AudioAttributes.USAGE_MEDIA, AudioAttributes.CONTENT_TYPE_SPEECH);
        }
        lockVolumeStreamToMusic();

        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestMediaFocus(PluginCall call) {
        AudioManager am = getAudioManager();
        if (am != null) {
            requestFocusInternal(am, AudioAttributes.USAGE_MEDIA, AudioAttributes.CONTENT_TYPE_SPEECH);
        }
        lockVolumeStreamToMusic();

        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    @SuppressWarnings("deprecation")
    public void abandonAudioFocus(PluginCall call) {
        AudioManager am = getAudioManager();
        if (am != null) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && mediaFocusRequest != null) {
                    am.abandonAudioFocusRequest(mediaFocusRequest);
                    mediaFocusRequest = null;
                } else {
                    am.abandonAudioFocus(focusListener);
                }
            } catch (Exception ignored) {}
        }

        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void startBackgroundSession(PluginCall call) {
        Context ctx = getContext();
        if (ctx == null) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            call.resolve(ret);
            return;
        }

        String title = call.getString("title", "NOB Voz ativo");
        String subtitle = call.getString("subtitle", "Treino em andamento • Controle pelo fone Bluetooth");

        try {
            Intent serviceIntent = new Intent(ctx, NobAudioForegroundService.class);
            serviceIntent.setAction(
                NobAudioForegroundService.isRunning()
                    ? NobAudioForegroundService.ACTION_UPDATE
                    : NobAudioForegroundService.ACTION_START
            );
            serviceIntent.putExtra(NobAudioForegroundService.EXTRA_TITLE, title);
            serviceIntent.putExtra(NobAudioForegroundService.EXTRA_SUBTITLE, subtitle);

            if (NobAudioForegroundService.isRunning()) {
                ctx.startService(serviceIntent);
            } else {
                ContextCompat.startForegroundService(ctx, serviceIntent);
            }

            lockVolumeStreamToMusic();

            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("error", e.getMessage());
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void stopBackgroundSession(PluginCall call) {
        Context ctx = getContext();
        if (ctx != null && NobAudioForegroundService.isRunning()) {
            try {
                Intent stopIntent = new Intent(ctx, NobAudioForegroundService.class);
                stopIntent.setAction(NobAudioForegroundService.ACTION_STOP);
                ctx.startService(stopIntent);
            } catch (Exception ignored) {}
        }

        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @SuppressWarnings("deprecation")
    private void requestFocusInternal(AudioManager am, int usage, int contentType) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(usage)
                    .setContentType(contentType)
                    .build();
                mediaFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                    .setAudioAttributes(attrs)
                    .setWillPauseWhenDucked(false)
                    .setAcceptsDelayedFocusGain(true)
                    .setOnAudioFocusChangeListener(focusListener)
                    .build();
                am.requestAudioFocus(mediaFocusRequest);
            } else {
                am.requestAudioFocus(
                    focusListener,
                    AudioManager.STREAM_MUSIC,
                    AudioManager.AUDIOFOCUS_GAIN
                );
            }
        } catch (Exception ignored) {}
    }
}