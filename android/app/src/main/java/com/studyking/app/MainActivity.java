package com.studyking.app;

import android.content.Intent;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.view.Window;
import android.view.WindowManager;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NobAudioPlugin.class);
        super.onCreate(savedInstanceState);

        setVolumeControlStream(AudioManager.STREAM_MUSIC);

        Window w = getWindow();

        // 1. Ordem Suprema: Ignorar os limites da tela (Faz o app ir até o vidro)
        w.setFlags(
            WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS
        );

        // 2. Ordem Suprema 2: Invadir o buraco da Câmera (Notch / Cutout)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            w.getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
    }

    @Override
    public void onPause() {
        super.onPause();
        // Enquanto o NOB Voz / Podcast estiver ativo em primeiro plano, mantém os timers da WebView
        // rodando para o WebSocket, o microfone e os botões do fone Bluetooth responderem com a tela apagada.
        if (NobAudioForegroundService.isRunning()
                && getBridge() != null
                && getBridge().getWebView() != null) {
            getBridge().getWebView().resumeTimers();
        }
    }

    @Override
    public void onDestroy() {
        if (NobAudioForegroundService.isRunning()) {
            try {
                Intent stopIntent = new Intent(this, NobAudioForegroundService.class);
                stopIntent.setAction(NobAudioForegroundService.ACTION_STOP);
                startService(stopIntent);
            } catch (Exception ignored) {}
        }
        super.onDestroy();
    }
}