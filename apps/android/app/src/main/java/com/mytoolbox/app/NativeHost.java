package com.mytoolbox.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;
import android.webkit.JavascriptInterface;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.zip.GZIPInputStream;

/**
 * WebView 里运行解析 bundle，Java 只提供最小原语：HTTP、下载、哈希、状态、
 * 凭据、文件与 ffmpeg。所有方法都返回很快；耗时的 HTTP/下载在后台线程执行，
 * JS 通过轮询状态拿到结果和进度，不阻塞界面。
 */
public final class NativeHost {
    private static final String TAG = "MyToolboxHost";
    private static final String PREFS = "toolbox-native";
    private static final int MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
    private static final String MOBILE_UA =
            "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 " +
                    "(KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

    private final Context context;
    private final SharedPreferences prefs;
    private final File mediaDir;
    private final AtomicInteger sequence = new AtomicInteger();
    private final Map<String, HttpTask> httpTasks = new ConcurrentHashMap<>();
    private final Map<String, DownloadTask> downloadTasks = new ConcurrentHashMap<>();

    public NativeHost(Context context) {
        this.context = context.getApplicationContext();
        this.prefs = this.context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        this.mediaDir = new File(this.context.getFilesDir(), "media");
    }

    File mediaDir() {
        return mediaDir;
    }

    // ------------------------------------------------------------ 网络

    @JavascriptInterface
    public String httpStart(
            String method,
            String url,
            String headersJson,
            String body,
            boolean manualRedirect,
            int timeoutMs
    ) {
        String id = "h" + sequence.incrementAndGet();
        HttpTask task = new HttpTask();
        httpTasks.put(id, task);
        Thread worker = new Thread(() -> runHttp(task, method, url, headersJson, body, manualRedirect, timeoutMs),
                "toolbox-http");
        worker.start();
        return id;
    }

    @JavascriptInterface
    public String httpStatus(String id) {
        HttpTask task = httpTasks.get(id);
        if (task == null) return errorJson("请求不存在");
        synchronized (task) {
            JSONObject result = new JSONObject();
            try {
                result.put("state", task.state);
                if (task.state.equals("done")) {
                    result.put("status", task.status);
                    result.put("ok", task.ok);
                    result.put("url", task.url);
                    result.put("body", task.body);
                    JSONObject headers = new JSONObject();
                    for (Map.Entry<String, String> entry : task.headers.entrySet()) {
                        headers.put(entry.getKey(), entry.getValue());
                    }
                    result.put("headers", headers);
                    JSONArray cookies = new JSONArray();
                    for (String cookie : task.setCookies) cookies.put(cookie);
                    result.put("setCookies", cookies);
                } else if (task.state.equals("error")) {
                    result.put("error", task.error);
                }
            } catch (Exception error) {
                return errorJson(error.getMessage());
            }
            if (task.state.equals("done") || task.state.equals("error")) {
                httpTasks.remove(id);
            }
            return result.toString();
        }
    }

    @JavascriptInterface
    public void httpAbort(String id) {
        HttpTask task = httpTasks.get(id);
        if (task != null) task.cancel();
    }

    private void runHttp(
            HttpTask task,
            String method,
            String url,
            String headersJson,
            String body,
            boolean manualRedirect,
            int timeoutMs
    ) {
        HttpURLConnection connection = null;
        try {
            connection = openConnection(url, headersJson, timeoutMs);
            task.connection = connection;
            connection.setRequestMethod(method == null || method.isEmpty() ? "GET" : method);
            connection.setInstanceFollowRedirects(!manualRedirect);
            if (body != null && !body.isEmpty()) {
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                try (OutputStream out = connection.getOutputStream()) {
                    out.write(body.getBytes(StandardCharsets.UTF_8));
                }
            }
            int status = connection.getResponseCode();
            String finalUrl = connection.getURL().toString();
            Map<String, String> headers = readHeaders(connection);
            List<String> setCookies = readSetCookies(connection);
            String text = "";
            if (!(manualRedirect && status >= 300 && status < 400)) {
                InputStream stream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
                text = readText(stream, connection.getContentEncoding());
            }
            synchronized (task) {
                task.status = status;
                task.ok = status >= 200 && status < 300;
                task.url = finalUrl;
                task.body = text;
                task.headers.putAll(headers);
                task.setCookies.addAll(setCookies);
                task.state = "done";
                task.connection = null;
            }
        } catch (Exception error) {
            synchronized (task) {
                task.state = "error";
                task.error = error.getClass().getSimpleName() + ": " + error.getMessage();
                task.connection = null;
            }
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    // ------------------------------------------------------------ 下载

    @JavascriptInterface
    public String downloadStart(String url, String headersJson, String relativePath, int timeoutMs) {
        String id = "d" + sequence.incrementAndGet();
        DownloadTask task = new DownloadTask();
        downloadTasks.put(id, task);
        Thread worker = new Thread(
                () -> runDownload(task, url, headersJson, relativePath, timeoutMs),
                "toolbox-download"
        );
        worker.start();
        return id;
    }

    @JavascriptInterface
    public String downloadStatus(String id) {
        DownloadTask task = downloadTasks.get(id);
        if (task == null) return errorJson("下载不存在");
        JSONObject result = new JSONObject();
        try {
            result.put("state", task.state);
            result.put("loaded", task.loaded.get());
            result.put("total", task.total);
            result.put("path", task.relativePath);
            if (task.state.equals("error")) result.put("error", task.error);
            if (task.state.equals("done")) result.put("size", task.size);
        } catch (Exception error) {
            return errorJson(error.getMessage());
        }
        if (task.state.equals("done") || task.state.equals("error")) {
            downloadTasks.remove(id);
        }
        return result.toString();
    }

    @JavascriptInterface
    public void downloadCancel(String id) {
        DownloadTask task = downloadTasks.get(id);
        if (task != null) task.cancel();
    }

    private void runDownload(
            DownloadTask task,
            String url,
            String headersJson,
            String relativePath,
            int timeoutMs
    ) {
        HttpURLConnection connection = null;
        File output = null;
        try {
            output = safeFile(relativePath);
            File parent = output.getParentFile();
            if (parent != null && !parent.isDirectory() && !parent.mkdirs()) {
                throw new IOException("无法创建下载目录");
            }
            connection = openConnection(url, headersJson, timeoutMs);
            task.connection = connection;
            connection.setRequestProperty("Accept-Encoding", "identity");
            int status = connection.getResponseCode();
            if (status < 200 || status >= 300) throw new IOException("HTTP " + status);
            task.total = connection.getContentLengthLong();
            task.relativePath = relativePath;
            try (InputStream in = connection.getInputStream();
                 OutputStream out = new FileOutputStream(output)) {
                byte[] buffer = new byte[64 * 1024];
                int read;
                long loaded = 0;
                while ((read = in.read(buffer)) != -1) {
                    if (task.canceled) throw new IOException("已取消");
                    out.write(buffer, 0, read);
                    loaded += read;
                    task.loaded.set(loaded);
                }
                task.size = output.length();
                task.state = "done";
            }
        } catch (Exception error) {
            if (output != null) output.delete();
            task.state = "error";
            task.error = task.canceled ? "已取消" : error.getClass().getSimpleName() + ": " + error.getMessage();
        } finally {
            if (connection != null) connection.disconnect();
            task.connection = null;
        }
    }

    // ------------------------------------------------------------ ffmpeg / 文件

    @JavascriptInterface
    public String ffmpeg(String argsJson) {
        JSONObject result = new JSONObject();
        Process process = null;
        try {
            JSONArray args = new JSONArray(argsJson);
            String binary = context.getApplicationInfo().nativeLibraryDir + "/libffmpeg.so";
            List<String> command = new ArrayList<>();
            command.add(binary);
            for (int index = 0; index < args.length(); index += 1) {
                command.add(args.getString(index));
            }
            ProcessBuilder builder = new ProcessBuilder(command);
            builder.redirectErrorStream(true);
            process = builder.start();
            String output = readText(process.getInputStream(), null);
            int code = process.waitFor();
            result.put("code", code);
            result.put("output", output.length() > 4000 ? output.substring(output.length() - 4000) : output);
        } catch (Exception error) {
            try {
                result.put("code", -1);
                result.put("output", error.getClass().getSimpleName() + ": " + error.getMessage());
            } catch (Exception ignored) {
                return "{\"code\":-1,\"output\":\"ffmpeg failed\"}";
            }
        } finally {
            if (process != null) process.destroy();
        }
        return result.toString();
    }

    @JavascriptInterface
    public String videoSize(String relativePath) {
        File file = safeFile(relativePath);
        if (!file.isFile()) return "";
        Process process = null;
        try {
            String binary = context.getApplicationInfo().nativeLibraryDir + "/libffprobe.so";
            ProcessBuilder builder = new ProcessBuilder(
                    binary,
                    "-v", "error",
                    "-select_streams", "v:0",
                    "-show_entries", "stream=width,height",
                    "-of", "csv=p=0",
                    file.getAbsolutePath()
            );
            builder.redirectErrorStream(true);
            process = builder.start();
            String output = readText(process.getInputStream(), null).trim();
            if (process.waitFor() != 0) return "";
            String line = output.contains("\n")
                    ? output.substring(output.lastIndexOf('\n') + 1).trim()
                    : output;
            return line.matches("\\d+,\\d+") ? line : "";
        } catch (Exception error) {
            return "";
        } finally {
            if (process != null) process.destroy();
        }
    }

    @JavascriptInterface
    public String absolutePath(String relativePath) {
        return safeFile(relativePath).getAbsolutePath();
    }

    @JavascriptInterface
    public boolean fileExists(String relativePath) {
        return safeFile(relativePath).isFile();
    }

    @JavascriptInterface
    public long fileSize(String relativePath) {
        File file = safeFile(relativePath);
        return file.isFile() ? file.length() : 0;
    }

    @JavascriptInterface
    public boolean fileMove(String from, String to) {
        File source = safeFile(from);
        File target = safeFile(to);
        File parent = target.getParentFile();
        if (parent != null && !parent.isDirectory() && !parent.mkdirs()) return false;
        if (target.exists()) target.delete();
        return source.renameTo(target);
    }

    @JavascriptInterface
    public void fileDelete(String relativePath) {
        File file = safeFile(relativePath);
        if (file.exists()) file.delete();
    }

    @JavascriptInterface
    public void fileDeleteDir(String relativePath) {
        deleteRecursively(safeFile(relativePath));
    }

    @JavascriptInterface
    public boolean fileWriteText(String relativePath, String text) {
        File file = safeFile(relativePath);
        File parent = file.getParentFile();
        if (parent != null && !parent.isDirectory() && !parent.mkdirs()) return false;
        try (OutputStream out = new FileOutputStream(file)) {
            out.write(text.getBytes(StandardCharsets.UTF_8));
            return true;
        } catch (IOException error) {
            return false;
        }
    }

    @JavascriptInterface
    public String fileList(String relativeDir) {
        File dir = safeFile(relativeDir);
        JSONArray list = new JSONArray();
        File[] children = dir.isDirectory() ? dir.listFiles() : null;
        if (children != null) {
            for (File child : children) list.put(child.getName());
        }
        return list.toString();
    }

    // ------------------------------------------------------------ 状态 / 凭据 / 第三方

    @JavascriptInterface
    public String stateGet(String key) {
        return prefs.getString("state:" + key, "");
    }

    @JavascriptInterface
    public void stateSet(String key, String value) {
        prefs.edit().putString("state:" + key, value).commit();
    }

    @JavascriptInterface
    public String credentialGet(String platform) {
        if (!isPlatform(platform)) return "";
        String raw = prefs.getString("credential:" + platform, "");
        return raw == null ? "" : raw;
    }

    @JavascriptInterface
    public String credentialList() {
        JSONArray list = new JSONArray();
        for (String platform : new String[]{"douyin", "kuaishou", "bilibili"}) {
            JSONObject entry = new JSONObject();
            try {
                String raw = prefs.getString("credential:" + platform, "");
                JSONObject stored = raw != null && !raw.isEmpty() ? new JSONObject(raw) : null;
                entry.put("platform", platform);
                entry.put("configured", stored != null);
                entry.put("updatedAt", stored != null ? stored.optLong("updatedAt", 0) : 0);
                entry.put("source", stored != null ? "file" : JSONObject.NULL);
            } catch (Exception error) {
                continue;
            }
            list.put(entry);
        }
        return list.toString();
    }

    @JavascriptInterface
    public boolean credentialSave(String platform, String cookie) {
        if (!isPlatform(platform)) return false;
        String clean = cookie == null ? "" : cookie.trim();
        if (clean.isEmpty() || clean.length() > 16384) return false;
        JSONObject stored = new JSONObject();
        try {
            stored.put("cookie", clean);
            stored.put("updatedAt", System.currentTimeMillis());
        } catch (Exception error) {
            return false;
        }
        return prefs.edit().putString("credential:" + platform, stored.toString()).commit();
    }

    @JavascriptInterface
    public void credentialDelete(String platform) {
        if (!isPlatform(platform)) return;
        prefs.edit().remove("credential:" + platform).commit();
    }

    @JavascriptInterface
    public String thirdPartyGet() {
        String raw = prefs.getString("third-party", "");
        if (raw == null || raw.isEmpty()) return "";
        try {
            JSONObject stored = new JSONObject(raw);
            JSONObject config = new JSONObject();
            config.put("enabled", stored.optBoolean("enabled", false));
            config.put("baseUrl", stored.optString("baseUrl", ""));
            config.put("apiKey", stored.optString("apiKey", ""));
            return config.toString();
        } catch (Exception error) {
            return "";
        }
    }

    @JavascriptInterface
    public String thirdPartyInfo() {
        JSONObject info = new JSONObject();
        try {
            String raw = prefs.getString("third-party", "");
            JSONObject stored = raw != null && !raw.isEmpty() ? new JSONObject(raw) : null;
            boolean configured = stored != null
                    && !stored.optString("baseUrl", "").isEmpty()
                    && !stored.optString("apiKey", "").isEmpty();
            info.put("configured", configured);
            info.put("enabled", configured && stored.optBoolean("enabled", false));
            info.put("ack", stored != null && stored.optBoolean("ack", false));
            info.put("host", configured ? hostOf(stored.optString("baseUrl", "")) : JSONObject.NULL);
            info.put("updatedAt", stored != null ? stored.optLong("updatedAt", 0) : JSONObject.NULL);
            info.put("source", stored != null ? "file" : JSONObject.NULL);
        } catch (Exception error) {
            return "{\"configured\":false,\"enabled\":false,\"ack\":false,\"host\":null,\"updatedAt\":null,\"source\":null}";
        }
        return info.toString();
    }

    @JavascriptInterface
    public boolean thirdPartySave(String inputJson) {
        try {
            JSONObject input = new JSONObject(inputJson);
            String previous = prefs.getString("third-party", "");
            JSONObject storedPrev = previous != null && !previous.isEmpty()
                    ? new JSONObject(previous)
                    : new JSONObject();
            String baseUrl = input.optString("baseUrl", "").trim();
            if (baseUrl.isEmpty()) baseUrl = storedPrev.optString("baseUrl", "");
            String apiKey = input.optString("apiKey", "").trim();
            if (apiKey.isEmpty()) apiKey = storedPrev.optString("apiKey", "");
            boolean enabled = input.optBoolean("enabled", false);
            boolean ack = input.optBoolean("ack", false);
            if (!validBaseUrl(baseUrl) || apiKey.isEmpty()) return false;
            if (enabled && !ack) return false;
            JSONObject stored = new JSONObject();
            stored.put("baseUrl", baseUrl);
            stored.put("apiKey", apiKey);
            stored.put("enabled", enabled);
            stored.put("ack", ack);
            stored.put("updatedAt", System.currentTimeMillis());
            return prefs.edit().putString("third-party", stored.toString()).commit();
        } catch (Exception error) {
            return false;
        }
    }

    @JavascriptInterface
    public void thirdPartyDelete() {
        prefs.edit().remove("third-party").commit();
    }

    // ------------------------------------------------------------ 其它

    @JavascriptInterface
    public String hash(String algorithm, String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("MD5".equalsIgnoreCase(algorithm) ? "MD5" : "SHA-256");
            byte[] bytes = digest.digest(value.getBytes(StandardCharsets.UTF_8));
            StringBuilder builder = new StringBuilder(bytes.length * 2);
            for (byte item : bytes) builder.append(String.format("%02x", item));
            return builder.toString();
        } catch (Exception error) {
            return "";
        }
    }

    @JavascriptInterface
    public long now() {
        return System.currentTimeMillis();
    }

    @JavascriptInterface
    public void log(String message) {
        Log.i(TAG, message == null ? "" : message);
    }

    // ------------------------------------------------------------ 内部

    private HttpURLConnection openConnection(String url, String headersJson, int timeoutMs)
            throws IOException {
        URL parsed = new URL(url);
        if (!"http".equalsIgnoreCase(parsed.getProtocol()) &&
                !"https".equalsIgnoreCase(parsed.getProtocol())) {
            throw new IOException("只允许 http(s) 地址");
        }
        HttpURLConnection connection = (HttpURLConnection) parsed.openConnection();
        int timeout = Math.max(2000, timeoutMs);
        connection.setConnectTimeout(Math.min(timeout, 15_000));
        connection.setReadTimeout(timeout);
        connection.setRequestProperty("User-Agent", MOBILE_UA);
        if (headersJson != null && !headersJson.isEmpty()) {
            try {
                JSONObject headers = new JSONObject(headersJson);
                Iterator<String> iterator = headers.keys();
                while (iterator.hasNext()) {
                    String key = iterator.next();
                    connection.setRequestProperty(key, headers.optString(key, ""));
                }
            } catch (Exception error) {
                throw new IOException("请求头不是合法 JSON");
            }
        }
        return connection;
    }

    private static Map<String, String> readHeaders(HttpURLConnection connection) {
        Map<String, String> headers = new LinkedHashMap<>();
        for (Map.Entry<String, List<String>> entry : connection.getHeaderFields().entrySet()) {
            String key = entry.getKey();
            if (key == null || "Set-Cookie".equalsIgnoreCase(key) || entry.getValue() == null
                    || entry.getValue().isEmpty()) {
                continue;
            }
            headers.put(key, entry.getValue().get(entry.getValue().size() - 1));
        }
        return headers;
    }

    private static List<String> readSetCookies(HttpURLConnection connection) {
        for (Map.Entry<String, List<String>> entry : connection.getHeaderFields().entrySet()) {
            if (entry.getKey() != null && "Set-Cookie".equalsIgnoreCase(entry.getKey())) {
                return entry.getValue() == null ? Collections.emptyList() : entry.getValue();
            }
        }
        return Collections.emptyList();
    }

    private static String readText(InputStream stream, String encoding) throws IOException {
        if (stream == null) return "";
        if (encoding != null && encoding.toLowerCase().contains("gzip")) {
            stream = new GZIPInputStream(stream);
        }
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        try (InputStream input = stream) {
            byte[] chunk = new byte[32 * 1024];
            int read;
            int total = 0;
            while ((read = input.read(chunk)) != -1) {
                total += read;
                if (total > MAX_RESPONSE_BYTES) throw new IOException("响应超过 8 MB");
                buffer.write(chunk, 0, read);
            }
        }
        return buffer.toString("UTF-8");
    }

    private File safeFile(String relativePath) {
        String clean = relativePath == null ? "" : relativePath.replace('\\', '/');
        while (clean.startsWith("/")) clean = clean.substring(1);
        if (clean.contains("..")) throw new IllegalArgumentException("非法路径");
        File file = new File(mediaDir, clean);
        try {
            if (!file.getCanonicalPath().startsWith(mediaDir.getCanonicalPath())) {
                throw new IllegalArgumentException("非法路径");
            }
        } catch (IOException error) {
            throw new IllegalArgumentException("非法路径");
        }
        return file;
    }

    private static void deleteRecursively(File file) {
        if (file == null || !file.exists()) return;
        if (file.isDirectory()) {
            File[] children = file.listFiles();
            if (children != null) {
                for (File child : children) deleteRecursively(child);
            }
        }
        file.delete();
    }

    private static boolean isPlatform(String platform) {
        return "douyin".equals(platform) || "kuaishou".equals(platform) || "bilibili".equals(platform);
    }

    private static boolean validBaseUrl(String value) {
        try {
            URL url = new URL(value);
            if (url.getUserInfo() != null) return false;
            if ("https".equalsIgnoreCase(url.getProtocol())) return true;
            return "http".equalsIgnoreCase(url.getProtocol())
                    && ("127.0.0.1".equals(url.getHost()) || "localhost".equals(url.getHost()));
        } catch (Exception error) {
            return false;
        }
    }

    private static String hostOf(String value) {
        try {
            return new URL(value).getHost().toLowerCase();
        } catch (Exception error) {
            return null;
        }
    }

    private static String errorJson(String message) {
        return "{\"state\":\"error\",\"error\":\"" + escape(message) + "\"}";
    }

    private static String escape(String value) {
        return value == null ? "" : value.replace("\\", "\\\\").replace("\"", "\\\"");
    }

    private static final class HttpTask {
        volatile String state = "pending";
        volatile int status = 0;
        volatile boolean ok = false;
        volatile String url = "";
        volatile String body = "";
        volatile String error = "";
        final Map<String, String> headers = new LinkedHashMap<>();
        final List<String> setCookies = new ArrayList<>();
        volatile HttpURLConnection connection;

        void cancel() {
            HttpURLConnection current = connection;
            if (current != null) current.disconnect();
        }
    }

    private static final class DownloadTask {
        volatile String state = "pending";
        volatile long total = 0;
        volatile String relativePath = "";
        volatile String error = "";
        volatile long size = 0;
        final AtomicLong loaded = new AtomicLong();
        volatile boolean canceled = false;
        volatile HttpURLConnection connection;

        void cancel() {
            canceled = true;
            HttpURLConnection current = connection;
            if (current != null) current.disconnect();
        }
    }
}