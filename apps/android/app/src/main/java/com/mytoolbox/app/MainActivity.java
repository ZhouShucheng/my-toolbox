package com.mytoolbox.app;

import android.Manifest;
import android.app.DownloadManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicInteger;

public class MainActivity extends android.app.Activity {
    private static final String TAG = "MyToolboxApp";
    private static final int NOTIFICATION_REQUEST = 1;
    private static final String LOCAL_ORIGIN = "http://127.0.0.1:" + NodeService.PORT;
    private static final String DOWNLOAD_CHANNEL_ID = "toolbox-download";
    private static final AtomicInteger DOWNLOAD_NOTIFICATION_ID = new AtomicInteger(1000);

    private WebView webView;
    private TextView loading;
    private volatile boolean pageLoaded = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        createDownloadChannel();

        FrameLayout root = new FrameLayout(this);
        webView = new WebView(this);
        loading = new TextView(this);
        loading.setText("正在启动内置解析服务…");
        loading.setTextSize(15);
        loading.setGravity(android.view.Gravity.CENTER);
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        root.addView(loading, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        setContentView(root);

        configureWebView();
        requestNotificationPermission();

        Intent service = new Intent(this, NodeService.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(service);
        } else {
            startService(service);
        }

        waitForServer();
    }

    private void configureWebView() {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String host = uri.getHost();
                if ("127.0.0.1".equals(host) || "localhost".equals(host)) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception error) {
                    Log.w(TAG, "cannot open external url", error);
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                pageLoaded = true;
                loading.setVisibility(View.GONE);
            }
        });

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition,
                                        String mimeType, long contentLength) {
                enqueueDownload(url, userAgent, contentDisposition, mimeType);
            }
        });

        webView.addJavascriptInterface(new NativeBridge(), "ToolboxNative");
    }

    private void enqueueDownload(String url, String userAgent, String contentDisposition, String mimeType) {
        enqueueDownload(url, userAgent, contentDisposition, mimeType, null);
    }

    private void enqueueDownload(String url, String userAgent, String contentDisposition,
                                 String mimeType, String forcedFileName) {
        if (url == null || url.startsWith("blob:") || url.startsWith("data:")) {
            Log.w(TAG, "unsupported download url: " + url);
            return;
        }
        try {
            String fileName = forcedFileName != null && !forcedFileName.isEmpty()
                    ? sanitizeFileName(forcedFileName)
                    : downloadFileName(url, contentDisposition, mimeType);
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            if (mimeType != null && !mimeType.isEmpty()) request.setMimeType(mimeType);
            request.setTitle(fileName);
            request.setDescription("工具箱下载");
            request.setNotificationVisibility(
                    DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED
            );
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName);
            request.setAllowedOverMetered(true);
            request.setAllowedOverRoaming(true);
            if (userAgent != null) request.addRequestHeader("User-Agent", userAgent);
            DownloadManager manager = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
            if (manager != null) manager.enqueue(request);
        } catch (Exception error) {
            Log.e(TAG, "download failed", error);
        }
    }

    /** Prefer the server's RFC 5987 filename* so localized names survive WebView downloads. */
    private static String downloadFileName(String url, String disposition, String mimeType) {
        String fromUrl = Uri.parse(url).getQueryParameter("name");
        if (fromUrl != null && !fromUrl.isEmpty()) return sanitizeFileName(fromUrl);
        String fromHeader = fileNameFromDisposition(disposition);
        if (fromHeader == null) return URLUtil.guessFileName(url, disposition, mimeType);
        return sanitizeFileName(fromHeader);
    }

    private static String fileNameFromDisposition(String disposition) {
        if (disposition == null || disposition.isEmpty()) return null;
        String lower = disposition.toLowerCase(Locale.ROOT);

        int star = lower.indexOf("filename*=");
        if (star >= 0) {
            int start = star + "filename*=".length();
            while (start < disposition.length() && Character.isWhitespace(disposition.charAt(start))) {
                start += 1;
            }
            int marker = disposition.indexOf("''", start);
            if (marker >= 0) {
                int end = marker + 2;
                while (end < disposition.length() && disposition.charAt(end) != ';') {
                    end += 1;
                }
                String encoded = disposition.substring(marker + 2, end).trim().replace("+", "%2B");
                try {
                    return URLDecoder.decode(encoded, "UTF-8");
                } catch (Exception ignored) {
                    /* fall through to plain filename */
                }
            }
        }

        int plain = lower.indexOf("filename=");
        if (plain >= 0) {
            int start = plain + "filename=".length();
            while (start < disposition.length() && Character.isWhitespace(disposition.charAt(start))) {
                start += 1;
            }
            int end = disposition.length();
            if (start < disposition.length() && disposition.charAt(start) == '"') {
                start += 1;
                int quote = disposition.indexOf('"', start);
                if (quote >= 0) end = quote;
            } else {
                int semicolon = disposition.indexOf(';', start);
                if (semicolon >= 0) end = semicolon;
            }
            String value = disposition.substring(start, end).trim();
            if (!value.isEmpty()) return value;
        }
        return null;
    }

    private static String sanitizeFileName(String name) {
        String base = name.replace('\\', '/');
        base = new File(base).getName();
        base = base.replaceAll("[\\/:*?\"<>|\r\n\t]", "_").replaceAll("\\s+", " ").trim();
        if (base.isEmpty() || base.equals(".") || base.equals("..")) return "download";
        if (base.length() > 200) base = base.substring(0, 200);
        return base;
    }

    private void waitForServer() {
        new Thread(() -> {
            String token = "";
            for (int attempt = 0; attempt < 90; attempt++) {
                if (isHealthy()) {
                    token = NodeService.readToken(this);
                    if (!token.isEmpty()) break;
                }
                try {
                    Thread.sleep(500);
                } catch (InterruptedException error) {
                    return;
                }
            }
            final String finalToken = token;
            new Handler(Looper.getMainLooper()).post(() -> {
                if (finalToken.isEmpty()) {
                    showStartupError();
                    return;
                }
                try {
                    String encoded = URLEncoder.encode(finalToken, StandardCharsets.UTF_8.name());
                    webView.loadUrl(LOCAL_ORIGIN + "/bootstrap?token=" + encoded);
                } catch (Exception error) {
                    showStartupError();
                }
            });
        }, "toolbox-health").start();
    }

    private boolean isHealthy() {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(LOCAL_ORIGIN + "/health").openConnection();
            connection.setConnectTimeout(1200);
            connection.setReadTimeout(1200);
            return connection.getResponseCode() == 200;
        } catch (Exception error) {
            return false;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private void showStartupError() {
        String detail = NodeService.readLastError(this);
        if (detail.length() > 900) detail = detail.substring(0, 900);
        loading.setText(
                "解析服务启动失败\n" +
                        (detail.isEmpty() ? "请退出后重新打开 App" : detail)
        );
        loading.setVisibility(View.VISIBLE);
    }

    private void requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33 &&
                checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIFICATION_REQUEST);
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    /** Blob downloads cannot go through DownloadManager; the ZIP path uses this. */
    private final class NativeBridge {
        /** Stream the local media URL straight to Downloads with the exact server filename. */
        @JavascriptInterface
        public void saveUrl(String url, String fileName) {
            final String safeName = sanitizeFileName(fileName);
            new Thread(() -> saveUrlStream(url, safeName)).start();
        }

        @JavascriptInterface
        public void saveBase64(String fileName, String mimeType, String data) {
            try {
                int comma = data.indexOf(',');
                String payload = comma >= 0 ? data.substring(comma + 1) : data;
                byte[] bytes = Base64.decode(payload, Base64.DEFAULT);
                saveBytes(fileName, mimeType, bytes);
            } catch (Exception error) {
                Log.e(TAG, "saveBase64 failed", error);
            }
        }
    }

    private void saveUrlStream(String url, String fileName) {
        final int notificationId = DOWNLOAD_NOTIFICATION_ID.incrementAndGet();
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(url).openConnection();
            connection.setConnectTimeout(15_000);
            connection.setReadTimeout(30_000);
            connection.setInstanceFollowRedirects(true);
            int status = connection.getResponseCode();
            if (status < 200 || status >= 300) throw new IOException("HTTP " + status);

            long total = connection.getContentLengthLong();
            showDownloadNotification(notificationId, "正在下载", fileName, true, total, 0);

            OutputStream out = openOutput(fileName, mimeForFileName(fileName));
            if (out == null) {
                showFinalDownloadNotification(notificationId, "下载失败", fileName);
                return;
            }
            long loaded = 0;
            long lastUpdate = 0;
            try (InputStream in = connection.getInputStream(); OutputStream stream = out) {
                byte[] buffer = new byte[64 * 1024];
                int read;
                while ((read = in.read(buffer)) != -1) {
                    stream.write(buffer, 0, read);
                    loaded += read;
                    long now = System.currentTimeMillis();
                    if (now - lastUpdate > 200) {
                        showDownloadNotification(
                                notificationId, "正在下载", fileName, true, total, loaded
                        );
                        lastUpdate = now;
                    }
                }
            }
            showFinalDownloadNotification(notificationId, "下载完成", fileName);
            Log.i(TAG, "saved " + fileName);
        } catch (Exception error) {
            Log.e(TAG, "saveUrl failed: " + fileName, error);
            showFinalDownloadNotification(notificationId, "下载失败", fileName);
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private void createDownloadChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(
                DOWNLOAD_CHANNEL_ID,
                "媒体下载",
                NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription("本机流式保存视频、音频和图片的进度");
        manager.createNotificationChannel(channel);
    }

    private Notification buildDownloadNotification(
            String title, String text, boolean ongoing, long total, long loaded
    ) {
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent content = PendingIntent.getActivity(
                this,
                0,
                open,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, DOWNLOAD_CHANNEL_ID)
                : new Notification.Builder(this);
        builder.setContentTitle(title)
                .setContentText(text)
                .setSmallIcon(android.R.drawable.stat_sys_download)
                .setContentIntent(content)
                .setOngoing(ongoing);
        if (ongoing && total > 0) {
            builder.setProgress(
                    (int) Math.min(total, Integer.MAX_VALUE),
                    (int) Math.min(loaded, Integer.MAX_VALUE),
                    false
            );
        } else if (ongoing) {
            builder.setProgress(0, 0, true);
        }
        return builder.build();
    }

    private void showDownloadNotification(
            int id, String title, String text, boolean ongoing, long total, long loaded
    ) {
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) return;
        manager.notify(id, buildDownloadNotification(title, text, ongoing, total, loaded));
    }

    private void showFinalDownloadNotification(int id, String title, String text) {
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) return;
        Notification notification = buildDownloadNotification(title, text, false, 0, 0);
        notification.flags |= Notification.FLAG_AUTO_CANCEL;
        manager.notify(id, notification);
        new Handler(Looper.getMainLooper()).postDelayed(() -> manager.cancel(id), 5000);
    }

    private void saveBytes(String fileName, String mimeType, byte[] bytes) {
        OutputStream out = openOutput(fileName, mimeType);
        if (out == null) return;
        try (OutputStream stream = out) {
            stream.write(bytes);
        } catch (Exception error) {
            Log.e(TAG, "write downloads failed", error);
        }
    }

    private OutputStream openOutput(String fileName, String mimeType) {
        if (Build.VERSION.SDK_INT >= 29) {
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
            values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
            values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
            ContentResolver resolver = getContentResolver();
            Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (uri == null) return null;
            try {
                return resolver.openOutputStream(uri);
            } catch (Exception error) {
                Log.e(TAG, "open media store output failed", error);
                return null;
            }
        }
        File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
        if (!dir.isDirectory()) dir.mkdirs();
        try {
            return new FileOutputStream(new File(dir, fileName));
        } catch (Exception error) {
            Log.e(TAG, "open downloads output failed", error);
            return null;
        }
    }

    private static String mimeForFileName(String fileName) {
        String lower = fileName.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".mp4")) return "video/mp4";
        if (lower.endsWith(".m4a")) return "audio/mp4";
        if (lower.endsWith(".aac")) return "audio/aac";
        if (lower.endsWith(".mp3")) return "audio/mpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".zip")) return "application/zip";
        return "application/octet-stream";
    }
}