package ar.vikarg.survtools;

import android.content.ComponentName;
import android.os.Handler;
import android.os.Looper;
import androidx.core.content.ContextCompat;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.session.MediaController;
import androidx.media3.session.SessionToken;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.common.util.concurrent.ListenableFuture;
import java.util.function.Consumer;

/**
 * La app maneja la radio nativa (RadioService) con esto: `play`, `stop` y `getState`, y el evento `state` con lo que suena
 * ({ key, name, status: loading | playing | error | null }). El controlador de Media3 se usa siempre en el hilo principal.
 */
@CapacitorPlugin(name = "RadioPlayer")
public class RadioPlayerPlugin extends Plugin {
    private final Handler main = new Handler(Looper.getMainLooper());
    private ListenableFuture<MediaController> future;
    private MediaController controller;
    private boolean failed;

    private final Player.Listener listener = new Player.Listener() {
        @Override
        public void onEvents(Player player, Player.Events events) {
            notifyListeners("state", state());
        }

        @Override
        public void onPlayerError(PlaybackException error) {
            failed = true;
            notifyListeners("state", state());
        }
    };

    private JSObject state() {
        JSObject o = new JSObject();
        MediaController c = controller;
        MediaItem item = c == null ? null : c.getCurrentMediaItem();
        if (item == null) return o;
        o.put("key", item.mediaId);
        o.put("name", item.mediaMetadata.title == null ? "" : item.mediaMetadata.title.toString());
        if (failed) o.put("status", "error");
        else if (c.isPlaying()) o.put("status", "playing");
        else if (c.getPlayWhenReady() && c.getPlaybackState() != Player.STATE_IDLE && c.getPlaybackState() != Player.STATE_ENDED) o.put("status", "loading");
        // Pausada desde la notificación o parada: no suena (sin `status`).
        return o;
    }

    private void withController(PluginCall call, Consumer<MediaController> f) {
        main.post(() -> {
            if (controller != null && controller.isConnected()) {
                f.accept(controller);
                return;
            }
            if (future == null) {
                SessionToken token = new SessionToken(getContext(), new ComponentName(getContext(), RadioService.class));
                future = new MediaController.Builder(getContext(), token).buildAsync();
            }
            ListenableFuture<MediaController> mine = future;
            mine.addListener(() -> {
                try {
                    if (controller == null) {
                        controller = mine.get();
                        controller.addListener(listener);
                    }
                    f.accept(controller);
                } catch (Exception e) {
                    future = null;
                    controller = null;
                    call.reject("radio-unavailable");
                }
            }, ContextCompat.getMainExecutor(getContext()));
        });
    }

    @PluginMethod
    public void play(PluginCall call) {
        String url = call.getString("url");
        String key = call.getString("key");
        String name = call.getString("name", "");
        if (url == null || key == null) {
            call.reject("missing-url");
            return;
        }
        withController(call, c -> {
            failed = false;
            MediaItem.Builder item = new MediaItem.Builder()
                .setUri(url)
                .setMediaId(key)
                .setMediaMetadata(new MediaMetadata.Builder().setTitle(name).setArtist("Radio AM/FM").build());
            // HLS (Brasil): por la extensión, como en la web.
            if (url.matches("(?i).*\\.m3u8(\\?.*)?$")) item.setMimeType(MimeTypes.APPLICATION_M3U8);
            c.setMediaItem(item.build());
            c.prepare();
            c.play();
            call.resolve();
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        withController(call, c -> {
            failed = false;
            c.stop();
            c.clearMediaItems();
            notifyListeners("state", state());
            call.resolve();
        });
    }

    /** Lo que suena ahora (al volver a abrir la app con la radio sonando). */
    @PluginMethod
    public void getState(PluginCall call) {
        withController(call, c -> call.resolve(state()));
    }

    @Override
    protected void handleOnDestroy() {
        main.post(() -> {
            if (controller != null) controller.removeListener(listener);
            if (future != null) MediaController.releaseFuture(future);
            future = null;
            controller = null;
        });
    }
}
