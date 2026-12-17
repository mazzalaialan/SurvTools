package ar.vikarg.survtools;

import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Intent;
import android.net.Uri;
import androidx.annotation.Nullable;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.session.MediaSession;
import androidx.media3.session.MediaSessionService;

/**
 * Radio AM/FM, etapa 3 (pedido del dueño, 2026-12-17): las emisoras por internet suenan desde acá y no desde el WebView, así siguen con la
 * pantalla apagada o la app en segundo plano. Media3 se encarga del servicio en primer plano, de la notificación con los controles (también
 * en la pantalla bloqueada y en los auriculares Bluetooth), de callarse en una llamada o cuando otra app pone audio (foco de audio) y de pausar
 * al desconectar los auriculares. La app lo maneja con RadioPlayerPlugin.
 */
public class RadioService extends MediaSessionService {
    private MediaSession session;

    @Override
    public void onCreate() {
        super.onCreate();
        // Identificador propio: con el de Android por defecto («Dalvik/2.1.0 (Linux; U; Android 14; …)») StreamTheWorld (La 100, Mitre y
        // otras) contesta 403 (probado el 2026-12-17). Y seguir redirecciones de http a https y al revés, comunes en estas radios.
        DefaultHttpDataSource.Factory http = new DefaultHttpDataSource.Factory()
            .setUserAgent("SurvTools/1.0 (Android)")
            .setAllowCrossProtocolRedirects(true);
        ExoPlayer player = new ExoPlayer.Builder(this)
            .setMediaSourceFactory(new DefaultMediaSourceFactory(new DefaultDataSource.Factory(this, http)))
            .setAudioAttributes(new AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(), true)
            .setHandleAudioBecomingNoisy(true)
            // Mantiene la CPU y el Wi-Fi despiertos mientras suena (pantalla apagada).
            .setWakeMode(C.WAKE_MODE_NETWORK)
            .build();
        // Tocar la notificación abre Radio AM/FM.
        // Como el aviso del grupo (GroupLinkService): la dirección de la app con la pantalla, que abre MainActivity.
        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse(GroupLinkService.APP_URL + "#/comms/radio-am-fm"))
            .setComponent(new ComponentName(this, MainActivity.class))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        session = new MediaSession.Builder(this, player).setSessionActivity(pi).build();
    }

    @Nullable
    @Override
    public MediaSession onGetSession(MediaSession.ControllerInfo controllerInfo) {
        return session;
    }

    @Override
    public void onDestroy() {
        if (session != null) {
            session.getPlayer().release();
            session.release();
            session = null;
        }
        super.onDestroy();
    }
}
