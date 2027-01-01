package com.otakuhub.app;

// OTAKU_EXOPLAYER_V1
import android.app.PictureInPictureParams;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.TextUtils;
import android.util.Rational;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.VideoSize;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.PlayerView;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONObject;

public class OtakuExoPlayerActivity extends AppCompatActivity {
    public static final String EXTRA_STREAM_URL = "stream_url";
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_REFERER = "referer";
    public static final String EXTRA_SUBTITLE_URL = "subtitle_url";
    public static final String EXTRA_START_POSITION_MS = "start_position_ms";
    public static final String PREFS_STATE = "otakumod_native_player_state";
    public static final String KEY_LAST_STATE_JSON = "last_state_json";

    private static final String DEFAULT_UA =
        "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

    private ExoPlayer player;
    private PlayerView playerView;
    private LinearLayout topBar;
    private ProgressBar bufferingSpinner;
    private String streamUrl = "";
    private String displayTitle = "اوتاكو MOD";
    private String refererUrl = "";
    private String subtitleUrl = "";
    private long startPositionMs = 0L;
    private int videoWidth = 16;
    private int videoHeight = 9;
    private boolean isInPip = false;
    private boolean hasEnded = false;
    private String lastErrorMessage = "";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().getDecorView().setBackgroundColor(Color.BLACK);

        if (getIntent() != null) {
            streamUrl = safeTrim(getIntent().getStringExtra(EXTRA_STREAM_URL));
            String titleExtra = safeTrim(getIntent().getStringExtra(EXTRA_TITLE));
            if (!titleExtra.isEmpty()) displayTitle = titleExtra;
            refererUrl = safeTrim(getIntent().getStringExtra(EXTRA_REFERER));
            subtitleUrl = safeTrim(getIntent().getStringExtra(EXTRA_SUBTITLE_URL));
            startPositionMs = Math.max(0L, getIntent().getLongExtra(EXTRA_START_POSITION_MS, 0L));
        }

        if (savedInstanceState != null) {
            startPositionMs = Math.max(startPositionMs, savedInstanceState.getLong("pos_ms", 0L));
        }

        if (streamUrl.isEmpty()) {
            saveState("error", 0L, 0L, "missing_stream_url");
            Toast.makeText(this, "رابط الفيديو غير متاح للتشغيل.", Toast.LENGTH_SHORT).show();
            finish();
            return;
        }

        buildUi();
        enterImmersiveMode();
        initPlayer();
    }

    private void buildUi() {
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        root.setLayoutParams(new ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));

        playerView = new PlayerView(this);
        playerView.setBackgroundColor(Color.BLACK);
        playerView.setKeepScreenOn(true);
        playerView.setUseController(true);
        playerView.setControllerShowTimeoutMs(3500);
        playerView.setControllerAutoShow(true);
        playerView.setShowBuffering(PlayerView.SHOW_BUFFERING_NEVER);
        playerView.setControllerVisibilityListener(new PlayerView.ControllerVisibilityListener() {
            @Override
            public void onVisibilityChanged(int visibility) {
                if (topBar != null) {
                    topBar.setVisibility(isInPip ? View.GONE : visibility);
                }
            }
        });
        root.addView(playerView, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));

        bufferingSpinner = new ProgressBar(this);
        bufferingSpinner.setIndeterminate(true);
        FrameLayout.LayoutParams spinLp = new FrameLayout.LayoutParams(dp(48), dp(48));
        spinLp.gravity = Gravity.CENTER;
        root.addView(bufferingSpinner, spinLp);

        topBar = new LinearLayout(this);
        topBar.setOrientation(LinearLayout.HORIZONTAL);
        topBar.setGravity(Gravity.CENTER_VERTICAL);
        topBar.setPadding(dp(16), dp(12), dp(16), dp(12));
        GradientDrawable topGrad = new GradientDrawable(
            GradientDrawable.Orientation.TOP_BOTTOM,
            new int[] { 0xCC000000, 0x00000000 }
        );
        topBar.setBackground(topGrad);

        TextView backBtn = makePillButton("←  رجوع");
        backBtn.setOnClickListener(v -> finish());
        topBar.addView(backBtn);

        TextView titleView = new TextView(this);
        titleView.setText(displayTitle);
        titleView.setTextColor(Color.WHITE);
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        titleView.setTypeface(Typeface.DEFAULT_BOLD);
        titleView.setMaxLines(1);
        titleView.setEllipsize(TextUtils.TruncateAt.END);
        titleView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        titleLp.setMargins(dp(12), 0, dp(12), 0);
        topBar.addView(titleView, titleLp);

        if (canUsePip()) {
            TextView pipBtn = makePillButton("صورة داخل صورة");
            pipBtn.setOnClickListener(v -> enterPipSafely());
            topBar.addView(pipBtn);
        }

        FrameLayout.LayoutParams topLp = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        topLp.gravity = Gravity.TOP;
        root.addView(topBar, topLp);

        setContentView(root);
    }

    private TextView makePillButton(String label) {
        TextView btn = new TextView(this);
        btn.setText(label);
        btn.setTextColor(Color.WHITE);
        btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        btn.setTypeface(Typeface.DEFAULT_BOLD);
        btn.setPadding(dp(12), dp(7), dp(12), dp(7));
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0x9918181B);
        bg.setCornerRadius(dp(10));
        bg.setStroke(dp(1), 0x33FFFFFF);
        btn.setBackground(bg);
        return btn;
    }

    private void initPlayer() {
        DefaultHttpDataSource.Factory httpFactory = new DefaultHttpDataSource.Factory()
            .setUserAgent(DEFAULT_UA)
            .setAllowCrossProtocolRedirects(true)
            .setConnectTimeoutMs(15000)
            .setReadTimeoutMs(25000);

        if (!refererUrl.isEmpty() && (refererUrl.startsWith("http://") || refererUrl.startsWith("https://"))) {
            Map<String, String> headers = new HashMap<>();
            headers.put("Referer", refererUrl);
            try {
                Uri rUri = Uri.parse(refererUrl);
                if (rUri.getScheme() != null && rUri.getHost() != null) {
                    headers.put("Origin", rUri.getScheme() + "://" + rUri.getHost());
                }
            } catch (Throwable ignored) {}
            httpFactory.setDefaultRequestProperties(headers);
        }

        DefaultDataSource.Factory dataSourceFactory = new DefaultDataSource.Factory(this, httpFactory);
        DefaultMediaSourceFactory mediaSourceFactory = new DefaultMediaSourceFactory(dataSourceFactory);

        AudioAttributes audioAttrs = new AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
            .build();

        player = new ExoPlayer.Builder(this)
            .setMediaSourceFactory(mediaSourceFactory)
            .setAudioAttributes(audioAttrs, true)
            .build();

        player.setHandleAudioBecomingNoisy(true);
        playerView.setPlayer(player);

        MediaItem.Builder itemBuilder = new MediaItem.Builder().setUri(Uri.parse(streamUrl));
        if (streamUrl.toLowerCase().contains(".m3u8")) {
            itemBuilder.setMimeType(MimeTypes.APPLICATION_M3U8);
        }
        if (!subtitleUrl.isEmpty()) {
            String subMime = subtitleUrl.toLowerCase().contains(".srt")
                ? MimeTypes.APPLICATION_SUBRIP
                : MimeTypes.TEXT_VTT;
            List<MediaItem.SubtitleConfiguration> subs = new ArrayList<>();
            subs.add(
                new MediaItem.SubtitleConfiguration.Builder(Uri.parse(subtitleUrl))
                    .setMimeType(subMime)
                    .setLanguage("ar")
                    .setLabel("العربية")
                    .setSelectionFlags(C.SELECTION_FLAG_DEFAULT)
                    .build()
            );
            itemBuilder.setSubtitleConfigurations(subs);
        }

        player.addListener(new Player.Listener() {
            @Override
            public void onPlaybackStateChanged(int playbackState) {
                if (bufferingSpinner != null) {
                    bufferingSpinner.setVisibility(
                        playbackState == Player.STATE_BUFFERING ? View.VISIBLE : View.GONE
                    );
                }
                if (playbackState == Player.STATE_ENDED) {
                    hasEnded = true;
                    saveState("ended", player.getDuration(), player.getDuration(), "");
                }
            }

            @Override
            public void onVideoSizeChanged(@NonNull VideoSize videoSize) {
                if (videoSize.width > 0 && videoSize.height > 0) {
                    videoWidth = videoSize.width;
                    videoHeight = videoSize.height;
                }
            }

            @Override
            public void onIsPlayingChanged(boolean isPlaying) {
                if (isPlaying) {
                    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else if (!isInPip) {
                    getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            }

            @Override
            public void onPlayerError(@NonNull PlaybackException error) {
                lastErrorMessage = error.getErrorCodeName();
                saveState(
                    "error",
                    player != null ? player.getCurrentPosition() : startPositionMs,
                    player != null ? player.getDuration() : 0L,
                    lastErrorMessage
                );
                Toast.makeText(
                    OtakuExoPlayerActivity.this,
                    "تعذر التشغيل بالمشغل الأصلي، يمكنك المحاولة بمشغل السيرفر.",
                    Toast.LENGTH_LONG
                ).show();
                finish();
            }
        });

        player.setMediaItem(itemBuilder.build());
        if (startPositionMs > 0L) {
            player.seekTo(startPositionMs);
        }
        player.setPlayWhenReady(true);
        player.prepare();
    }

    private void enterImmersiveMode() {
        try {
            WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
            WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            if (controller != null) {
                controller.setSystemBarsBehavior(
                    WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                );
                controller.hide(WindowInsetsCompat.Type.systemBars());
            }
        } catch (Throwable ignored) {}
    }

    private boolean canUsePip() {
        try {
            return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE);
        } catch (Throwable ignored) {
            return false;
        }
    }

    private void enterPipSafely() {
        if (!canUsePip() || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        try {
            int safeW = Math.max(1, videoWidth);
            int safeH = Math.max(1, videoHeight);
            double ratio = (double) safeW / (double) safeH;
            if (ratio < 0.42) {
                safeW = 42;
                safeH = 100;
            } else if (ratio > 2.38) {
                safeW = 238;
                safeH = 100;
            }
            PictureInPictureParams params = new PictureInPictureParams.Builder()
                .setAspectRatio(new Rational(safeW, safeH))
                .build();
            enterPictureInPictureMode(params);
        } catch (Throwable ignored) {}
    }

    @Override
    protected void onUserLeaveHint() {
        super.onUserLeaveHint();
        if (player != null && player.isPlaying() && canUsePip()) {
            enterPipSafely();
        }
    }

    @Override
    public void onPictureInPictureModeChanged(boolean isInPictureInPictureMode, @NonNull Configuration newConfig) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig);
        isInPip = isInPictureInPictureMode;
        if (playerView != null) {
            playerView.setUseController(!isInPictureInPictureMode);
            if (isInPictureInPictureMode) {
                playerView.hideController();
            }
        }
        if (topBar != null) {
            topBar.setVisibility(isInPictureInPictureMode ? View.GONE : View.VISIBLE);
        }
        if (!isInPictureInPictureMode) {
            enterImmersiveMode();
        }
    }

    @Override
    protected void onSaveInstanceState(@NonNull Bundle outState) {
        super.onSaveInstanceState(outState);
        if (player != null) {
            outState.putLong("pos_ms", Math.max(0L, player.getCurrentPosition()));
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (player != null) {
            long pos = Math.max(0L, player.getCurrentPosition());
            long dur = Math.max(0L, player.getDuration());
            saveState(hasEnded ? "ended" : "paused", pos, dur, lastErrorMessage);
            if (!isInPip) {
                player.pause();
            }
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        enterImmersiveMode();
    }

    @Override
    protected void onDestroy() {
        if (player != null) {
            long pos = Math.max(0L, player.getCurrentPosition());
            long dur = Math.max(0L, player.getDuration());
            if (lastErrorMessage.isEmpty()) {
                saveState(hasEnded ? "ended" : "closed", pos, dur, "");
            }
            if (playerView != null) playerView.setPlayer(null);
            player.release();
            player = null;
        }
        super.onDestroy();
    }

    private void saveState(String status, long positionMs, long durationMs, String error) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("url", streamUrl);
            obj.put("status", status);
            obj.put("positionMs", Math.max(0L, positionMs));
            obj.put("durationMs", Math.max(0L, durationMs));
            obj.put("error", error == null ? "" : error);
            obj.put("updatedAt", System.currentTimeMillis());
            SharedPreferences prefs = getSharedPreferences(PREFS_STATE, Context.MODE_PRIVATE);
            prefs.edit().putString(KEY_LAST_STATE_JSON, obj.toString()).apply();
        } catch (Throwable ignored) {}
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value,
            getResources().getDisplayMetrics()
        ));
    }

    private static String safeTrim(String raw) {
        return raw == null ? "" : raw.trim();
    }
}
