package com.mytoolbox.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.os.Build;
import android.os.IBinder;
import android.util.Base64;
import android.util.Log;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.security.SecureRandom;

/**
 * Owns the bundled Node.js process. The Node server serves both /api/* and the
 * PWA static files on 127.0.0.1:8787, so the WebView stays same-origin.
 */
public class NodeService extends Service {
    public static final String CHANNEL_ID = "toolbox-node";
    public static final int NOTIFICATION_ID = 1;
    public static final int PORT = 18787;

    private static final String TAG = "MyToolboxNode";
    private static final String PREFS = "toolbox";
    private static final String KEY_ERROR = "lastError";
    private static final String SERVER_ASSET = "server/server.mjs";
    private static final String WEB_ASSET = "web";

    private volatile boolean started = false;
    private String token = "";

    static File dataDir(android.content.Context context) {
        return new File(context.getFilesDir(), "data");
    }

    static File tokenFile(android.content.Context context) {
        return new File(dataDir(context), "token.txt");
    }

    /** Read the token written by the service; empty when not prepared yet. */
    public static String readToken(android.content.Context context) {
        File file = tokenFile(context);
        if (!file.isFile()) return "";
        try (FileInputStream in = new FileInputStream(file)) {
            byte[] buffer = new byte[(int) file.length()];
            int read = in.read(buffer);
            if (read <= 0) return "";
            return new String(buffer, 0, read, "UTF-8").trim();
        } catch (IOException error) {
            return "";
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        createChannel();
        token = ensureToken();
        startForeground(NOTIFICATION_ID, buildNotification());
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        startForeground(NOTIFICATION_ID, buildNotification());
        if (!started) {
            started = true;
            Thread worker = new Thread(this::startNode, "toolbox-node-start");
            worker.start();
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        stopForeground(true);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void startNode() {
        try {
            File appDir = new File(getFilesDir(), "app");
            File webDir = new File(appDir, "web");
            File serverFile = new File(appDir, "server.mjs");
            copyWebAssets(webDir);
            copyAsset(SERVER_ASSET, serverFile);

            File dataDir = dataDir(this);
            if (!dataDir.isDirectory() && !dataDir.mkdirs()) {
                throw new IOException("无法创建数据目录");
            }

            NodeRunner.setEnv("HOST", "127.0.0.1");
            NodeRunner.setEnv("PORT", String.valueOf(PORT));
            NodeRunner.setEnv("DATA_DIR", dataDir.getAbsolutePath());
            NodeRunner.setEnv("WEB_DIR", webDir.getAbsolutePath());
            NodeRunner.setEnv("APP_MODE", "1");
            NodeRunner.setEnv("ALLOW_SERVER_DOWNLOAD", "1");
            NodeRunner.setEnv("APP_DOWNLOAD_URL", "");
            NodeRunner.setEnv("NODE_ENV", "production");
            NodeRunner.setEnv("TMPDIR", getCacheDir().getAbsolutePath());
            NodeRunner.setEnv("HOME", getFilesDir().getAbsolutePath());
            String nativeLibDir = getApplicationInfo().nativeLibraryDir;
            NodeRunner.setEnv("FFMPEG_PATH", nativeLibDir + "/libffmpeg.so");
            NodeRunner.setEnv("FFPROBE_PATH", nativeLibDir + "/libffprobe.so");
            NodeRunner.registerNodeDataDirPath(getFilesDir().getAbsolutePath());

            Log.i(TAG, "starting bundled Node server");
            String[] args = {"node", serverFile.getAbsolutePath()};
            int exitCode = NodeRunner.startNodeWithArguments(args, appDir.getAbsolutePath(), true);
            Log.i(TAG, "Node exited with " + exitCode);
            if (exitCode != 0) recordError("Node exited with " + exitCode);
        } catch (Throwable error) {
            Log.e(TAG, "failed to start Node", error);
            recordError(error);
            stopSelf();
        }
    }

    private void recordError(Throwable error) {
        recordError(Log.getStackTraceString(error));
    }

    private void recordError(String message) {
        getSharedPreferences(PREFS, MODE_PRIVATE)
                .edit()
                .putString(KEY_ERROR, message)
                .apply();
    }

    public static String readLastError(android.content.Context context) {
        String message = context.getSharedPreferences(PREFS, android.content.Context.MODE_PRIVATE)
                .getString(KEY_ERROR, "");
        return message == null ? "" : message;
    }

    private String ensureToken() {
        File dir = dataDir(this);
        if (!dir.isDirectory()) dir.mkdirs();
        File file = tokenFile(this);
        String existing = readToken(this);
        if (!existing.isEmpty()) return existing;

        byte[] random = new byte[32];
        new SecureRandom().nextBytes(random);
        String value = Base64.encodeToString(
                random,
                Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING
        );
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write((value + "\n").getBytes("UTF-8"));
        } catch (IOException error) {
            Log.e(TAG, "failed to write token", error);
        }
        return value;
    }

    private void copyWebAssets(File destination) throws IOException {
        deleteRecursively(destination);
        copyAssetTree(WEB_ASSET, destination);
    }

    private void copyAssetTree(String assetPath, File destination) throws IOException {
        String[] children = getAssets().list(assetPath);
        if (children == null || children.length == 0) {
            copyAsset(assetPath, destination);
            return;
        }
        if (!destination.isDirectory() && !destination.mkdirs()) {
            throw new IOException("无法创建目录 " + destination);
        }
        for (String child : children) {
            copyAssetTree(assetPath + "/" + child, new File(destination, child));
        }
    }

    private void copyAsset(String assetPath, File destination) throws IOException {
        File parent = destination.getParentFile();
        if (parent != null && !parent.isDirectory() && !parent.mkdirs()) {
            throw new IOException("无法创建目录 " + parent);
        }
        try (InputStream in = getAssets().open(assetPath);
             OutputStream out = new FileOutputStream(destination)) {
            byte[] buffer = new byte[64 * 1024];
            int read;
            while ((read = in.read(buffer)) > 0) {
                out.write(buffer, 0, read);
            }
        }
    }

    private static void deleteRecursively(File file) {
        if (!file.exists()) return;
        if (file.isDirectory()) {
            File[] children = file.listFiles();
            if (children != null) {
                for (File child : children) deleteRecursively(child);
            }
        }
        file.delete();
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "解析服务",
                NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription("内置解析与下载服务运行状态");
        manager.createNotificationChannel(channel);
    }

    private Notification buildNotification() {
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent content = PendingIntent.getActivity(
                this,
                0,
                open,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);
        return builder
                .setContentTitle("工具箱")
                .setContentText("解析服务运行中")
                .setSmallIcon(android.R.drawable.stat_sys_download)
                .setContentIntent(content)
                .setOngoing(true)
                .build();
    }
}