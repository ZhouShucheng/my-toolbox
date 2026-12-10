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
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLDecoder;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicInteger;

public class MainActivity extends android.app.Activity {
    private static final String TAG = "MyToolboxApp";
    private static final int NOTIFICATION_REQUEST = 1;
    private static final int FILE_CHOOSER_REQUEST = 0x2c01;
    private static final String LOCAL_ORIGIN = "http://127.0.0.1:18787";
    private static final String DOWNLOAD_CHANNEL_ID = "toolbox-download";
    private static final AtomicInteger DOWNLOAD_NOTIFICATION_ID = new AtomicInteger(1000);

    private WebView webView;
    private TextView loading;
    private NativeHost host;
    private StaticServer server;
    private volatile boolean pageLoaded = false;
    private ValueCallback<Uri[]> pendingFileChooser;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        host = new NativeHost(this);
        createDownloadChannel();

        FrameLayout root = new FrameLayout(this);
        webView = new WebView(this);
        loading = new TextView(this);
        loading.setText("正在启动本地解析引擎…");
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

        Intent service = new Intent(this, MediaService.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(service);
        } else {
            startService(service);
        }

        startServer();
    }

    private void startServer() {
        try {
            server = new StaticServer(this);
            server.start();
            loadLocalPage();
        } catch (Exception error) {
            server = null;
            Log.e(TAG, "cannot start local static server", error);
            showStartupError();
        }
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

        webView.setWebChromeClient(new WebChromeClient() {
            /** 主题包安装、书签导入、JSON 导入都走 <input type="file">，必须接住。 */
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (pendingFileChooser != null) {
                    pendingFileChooser.onReceiveValue(null);
                    pendingFileChooser = null;
                }
                pendingFileChooser = callback;
                try {
                    Intent intent;
                    try {
                        intent = params.createIntent();
                    } catch (Exception ignored) {
                        intent = null;
                    }
                    if (intent == null) {
                        intent = new Intent(Intent.ACTION_GET_CONTENT);
                        intent.addCategory(Intent.CATEGORY_OPENABLE);
                        intent.setType("*/*");
                    }
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    startActivityForResult(Intent.createChooser(intent, "选择文件"), FILE_CHOOSER_REQUEST);
                    return true;
                } catch (Exception error) {
                    Log.w(TAG, "cannot open file chooser", error);
                    pendingFileChooser = null;
                    callback.onReceiveValue(null);
                    return false;
                }
            }
        });
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String hostName = uri.getHost();
                if ("127.0.0.1".equals(hostName) || "localhost".equals(hostName)) return false;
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

        webView.addJavascriptInterface(host, "ToolboxHost");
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

    private void loadLocalPage() {
        webView.loadUrl(LOCAL_ORIGIN + "/");
    }

    private static File findIndexedFile(File dir, String index) {
        File[] files = dir.isDirectory() ? dir.listFiles() : null;
        if (files == null) return null;
        for (File file : files) {
            if (file.isFile() && file.getName().startsWith(index + ".")) return file;
        }
        return null;
    }

    private static File findPrefixedFile(File dir, String prefix) {
        File[] files = dir.isDirectory() ? dir.listFiles() : null;
        if (files == null) return null;
        for (File file : files) {
            if (file.isFile() && file.getName().startsWith(prefix)) return file;
        }
        return null;
    }

    private void showStartupError() {
        loading.setText("本地页面加载失败\n请退出后重新打开 App");
        loading.setVisibility(View.VISIBLE);
    }

    private void requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33 &&
                checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIFICATION_REQUEST);
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_CHOOSER_REQUEST) {
            if (pendingFileChooser != null) {
                pendingFileChooser.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
                pendingFileChooser = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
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
        if (pendingFileChooser != null) {
            pendingFileChooser.onReceiveValue(null);
            pendingFileChooser = null;
        }
        if (server != null) {
            server.stop();
            server = null;
        }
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
            final int notificationId = DOWNLOAD_NOTIFICATION_ID.incrementAndGet();
            try {
                int comma = data.indexOf(',');
                String payload = comma >= 0 ? data.substring(comma + 1) : data;
                byte[] bytes = Base64.decode(payload, Base64.DEFAULT);
                Uri uri = saveBytes(fileName, mimeType, bytes);
                if (uri != null) {
                    notifyFinal(
                            notificationId, "下载完成", fileName, uri, mimeType
                    );
                } else {
                    notifyFinal(
                            notificationId, "下载失败", fileName, null, null
                    );
                }
            } catch (Exception error) {
                Log.e(TAG, "saveBase64 failed", error);
                notifyFinal(notificationId, "下载失败", fileName, null, null);
            }
        }
    }

    private void saveUrlStream(String url, String fileName) {
        final int notificationId = DOWNLOAD_NOTIFICATION_ID.incrementAndGet();
        final String mimeType = mimeForFileName(fileName);
        Uri parsed = Uri.parse(url);
        String hostName = parsed.getHost();
        String path = parsed.getPath();
        boolean localFile = ("127.0.0.1".equals(hostName) || "localhost".equals(hostName))
                && path != null
                && (path.startsWith("/media/") || path.startsWith("/cover/"));
        if (localFile) {
            File source = localFileForUrl(parsed);
            if (source == null) {
                notifyFinal(notificationId, "下载失败", fileName, null, null);
                return;
            }
            saveLocalFile(source, fileName, mimeType, notificationId);
            return;
        }
        HttpURLConnection connection = null;
        boolean saved = false;
        try {
            connection = (HttpURLConnection) new URL(url).openConnection();
            connection.setConnectTimeout(15_000);
            connection.setReadTimeout(30_000);
            connection.setInstanceFollowRedirects(true);
            int status = connection.getResponseCode();
            if (status < 200 || status >= 300) throw new IOException("HTTP " + status);

            long total = connection.getContentLengthLong();
            notifyProgress(notificationId, fileName, total, 0);

            Uri uri = createOutput(fileName, mimeType);
            OutputStream out = uri == null ? null : openOutput(uri);
            if (out == null) {
                notifyFinal(notificationId, "下载失败", fileName, null, null);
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
                        notifyProgress(notificationId, fileName, total, loaded);
                        lastUpdate = now;
                    }
                }
            }
            saved = true;
            notifyFinal(notificationId, "下载完成", fileName, uri, mimeType);
            Log.i(TAG, "saved " + fileName);
        } catch (Exception error) {
            Log.e(TAG, "saveUrl failed: " + fileName, error);
            if (!saved) notifyFinal(notificationId, "下载失败", fileName, null, null);
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private File localFileForUrl(Uri uri) {
        String path = uri.getPath();
        if (path == null) return null;
        String[] parts = path.split("/");
        if (parts.length < 3) return null;
        String job = Uri.decode(parts[2]);
        File dir = new File(host.mediaDir(), job);
        if ("media".equals(parts[1]) && parts.length >= 4) {
            return findIndexedFile(dir, Uri.decode(parts[3]));
        }
        if ("cover".equals(parts[1])) return findPrefixedFile(dir, "cover.");
        return null;
    }

    private void saveLocalFile(File source, String fileName, String mimeType, int notificationId) {
        boolean saved = false;
        try {
            long total = source.length();
            notifyProgress(notificationId, fileName, total, 0);
            Uri target = createOutput(fileName, mimeType);
            OutputStream out = target == null ? null : openOutput(target);
            if (out == null) {
                notifyFinal(notificationId, "下载失败", fileName, null, null);
                return;
            }
            long loaded = 0;
            long lastUpdate = 0;
            try (InputStream in = new FileInputStream(source); OutputStream stream = out) {
                byte[] buffer = new byte[64 * 1024];
                int read;
                while ((read = in.read(buffer)) != -1) {
                    stream.write(buffer, 0, read);
                    loaded += read;
                    long now = System.currentTimeMillis();
                    if (now - lastUpdate > 200) {
                        notifyProgress(notificationId, fileName, total, loaded);
                        lastUpdate = now;
                    }
                }
            }
            saved = true;
            notifyFinal(notificationId, "下载完成", fileName, target, mimeType);
        } catch (Exception error) {
            Log.e(TAG, "save local file failed: " + fileName, error);
            if (!saved) notifyFinal(notificationId, "下载失败", fileName, null, null);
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

    private Notification.Builder baseNotificationBuilder(String title, String text) {
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, DOWNLOAD_CHANNEL_ID)
                : new Notification.Builder(this);
        return builder.setContentTitle(title)
                .setContentText(text)
                .setSmallIcon(android.R.drawable.stat_sys_download)
                .setOngoing(false);
    }

    private void showDownloadNotification(int id, String fileName, long total, long loaded) {
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) return;
        Notification.Builder builder = baseNotificationBuilder("正在下载", fileName)
                .setContentIntent(openAppIntent(id * 2));
        if (total > 0) {
            builder.setProgress(
                    (int) Math.min(total, Integer.MAX_VALUE),
                    (int) Math.min(loaded, Integer.MAX_VALUE),
                    false
            );
        } else {
            builder.setProgress(0, 0, true);
        }
        manager.notify(id, builder.build());
    }

    private void notifyProgress(int id, String fileName, long total, long loaded) {
        try {
            showDownloadNotification(id, fileName, total, loaded);
        } catch (Exception error) {
            Log.w(TAG, "progress notification failed", error);
        }
    }

    /** Notification failures must never turn a saved file into a failure report. */
    private void notifyFinal(int id, String title, String fileName, Uri uri, String mimeType) {
        try {
            showFinalDownloadNotification(id, title, fileName, uri, mimeType);
            return;
        } catch (Exception error) {
            Log.e(TAG, "completion notification failed", error);
        }
        try {
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.notify(
                        id,
                        baseNotificationBuilder(title, fileName)
                                .setContentIntent(openAppIntent(id * 2))
                                .build()
                );
            }
        } catch (Exception ignored) {
            /* best effort */
        }
    }

    /** Completion notification stays until the user swipes it away. */
    private void showFinalDownloadNotification(
            int id, String title, String fileName, Uri uri, String mimeType
    ) {
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) return;
        Notification.Builder builder = baseNotificationBuilder(title, fileName);

        PendingIntent content = null;
        if (uri != null) {
            try {
                content = openFileIntent(id * 2, uri, mimeType);
            } catch (Exception error) {
                Log.w(TAG, "open-file intent failed", error);
            }
        }
        if (content == null) {
            try {
                content = downloadsIntent(id * 2);
            } catch (Exception error) {
                Log.w(TAG, "downloads intent failed", error);
                content = openAppIntent(id * 2);
            }
        }
        builder.setContentIntent(content);

        if (uri != null) {
            try {
                builder.addAction(
                        android.R.drawable.stat_sys_download,
                        "下载目录",
                        downloadsIntent(id * 2 + 1)
                );
            } catch (Exception error) {
                Log.w(TAG, "downloads action failed", error);
            }
        }
        manager.notify(id, builder.build());
    }

    private int pendingFlags() {
        return PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT;
    }

    private PendingIntent openAppIntent(int requestCode) {
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(this, requestCode, open, pendingFlags());
    }

    private PendingIntent downloadsIntent(int requestCode) {
        Intent folder = new Intent(DownloadManager.ACTION_VIEW_DOWNLOADS);
        folder.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(this, requestCode, folder, pendingFlags());
    }

    /** Media files open directly in the player / gallery; other files open the Downloads list. */
    private PendingIntent openFileIntent(int requestCode, Uri uri, String mimeType) {
        Intent open;
        if (mimeType != null && (mimeType.startsWith("video/")
                || mimeType.startsWith("audio/")
                || mimeType.startsWith("image/"))) {
            open = new Intent(Intent.ACTION_VIEW);
            open.setDataAndType(uri, mimeType);
            open.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        } else {
            open = new Intent(DownloadManager.ACTION_VIEW_DOWNLOADS);
            open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        }
        return PendingIntent.getActivity(this, requestCode, open, pendingFlags());
    }

    private Uri saveBytes(String fileName, String mimeType, byte[] bytes) {
        Uri uri = createOutput(fileName, mimeType);
        if (uri == null) return null;
        OutputStream out = openOutput(uri);
        if (out == null) return null;
        try (OutputStream stream = out) {
            stream.write(bytes);
            return uri;
        } catch (Exception error) {
            Log.e(TAG, "write downloads failed", error);
            return null;
        }
    }

    private Uri createOutput(String fileName, String mimeType) {
        if (Build.VERSION.SDK_INT >= 29) {
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
            values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
            values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
            ContentResolver resolver = getContentResolver();
            if (resolver == null) return null;
            return resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        }
        File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
        if (!dir.isDirectory()) dir.mkdirs();
        return Uri.fromFile(new File(dir, fileName));
    }

    private OutputStream openOutput(Uri uri) {
        if (Build.VERSION.SDK_INT >= 29) {
            ContentResolver resolver = getContentResolver();
            if (resolver == null) return null;
            try {
                return resolver.openOutputStream(uri);
            } catch (Exception error) {
                Log.e(TAG, "open media store output failed", error);
                return null;
            }
        }
        try {
            return new FileOutputStream(new File(uri.getPath()));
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