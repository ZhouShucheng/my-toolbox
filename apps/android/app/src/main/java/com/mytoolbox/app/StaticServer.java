package com.mytoolbox.app;

import android.content.Context;
import android.util.Log;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 127.0.0.1 上的极简静态文件服务。只提供前端资源与本地媒体，
 * 不处理 /api/*；那些请求由 local-api.js 在 WebView 里拦截。
 */
public final class StaticServer implements Runnable {
    public static final int PORT = 18787;
    private static final String TAG = "MyToolboxStatic";
    private static final String INJECTION =
            "<script src=\"/parse-bundle.js\"></script>" +
                    "<script src=\"/local-api.js\"></script>";

    private final Context context;
    private final File mediaDir;
    private final ExecutorService clients = Executors.newFixedThreadPool(4);
    private volatile ServerSocket server;
    private volatile boolean closed = false;

    public StaticServer(Context context) {
        this.context = context.getApplicationContext();
        this.mediaDir = new File(this.context.getFilesDir(), "media");
    }

    public void start() throws IOException {
        server = new ServerSocket();
        server.setReuseAddress(true);
        server.bind(new java.net.InetSocketAddress(InetAddress.getByName("127.0.0.1"), PORT), 50);
        Thread thread = new Thread(this, "toolbox-static");
        thread.start();
    }

    public void stop() {
        closed = true;
        ServerSocket current = server;
        if (current != null) {
            try {
                current.close();
            } catch (IOException ignored) {
                // 已关闭
            }
        }
        clients.shutdownNow();
    }

    @Override
    public void run() {
        while (!closed) {
            try {
                Socket client = server.accept();
                clients.execute(() -> handle(client));
            } catch (IOException error) {
                if (!closed) Log.w(TAG, "accept failed", error);
            }
        }
    }

    private void handle(Socket client) {
        try (Socket socket = client) {
            InputStream in = new BufferedInputStream(socket.getInputStream());
            String requestLine = readLine(in);
            if (requestLine == null || requestLine.isEmpty()) return;
            String[] parts = requestLine.split(" ");
            if (parts.length < 2) return;
            String method = parts[0];
            String path = parts[1];
            int query = path.indexOf('?');
            if (query >= 0) path = path.substring(0, query);
            path = URLDecoder.decode(path, StandardCharsets.UTF_8.name());
            if (path.contains("..")) {
                respond(socket, 404, "text/plain; charset=utf-8", bytes("Not Found"), false);
                return;
            }
            // 读掉请求头
            String line;
            do {
                line = readLine(in);
            } while (line != null && !line.isEmpty());

            if (!"GET".equalsIgnoreCase(method) && !"HEAD".equalsIgnoreCase(method)) {
                respond(socket, 405, "text/plain; charset=utf-8", bytes("Method Not Allowed"), false);
                return;
            }
            serve(socket, path, "HEAD".equalsIgnoreCase(method));
        } catch (Exception error) {
            Log.w(TAG, "request failed", error);
        }
    }

    private void serve(Socket socket, String path, boolean headOnly) throws IOException {
        if (path.equals("/") || path.equals("/index.html")) {
            String html = readAsset("web/index.html");
            if (html == null) {
                respond(socket, 404, "text/plain; charset=utf-8", bytes("Not Found"), headOnly);
                return;
            }
            int index = html.indexOf("</head>");
            html = index >= 0
                    ? html.substring(0, index) + INJECTION + html.substring(index)
                    : INJECTION + html;
            respond(socket, 200, "text/html; charset=utf-8", bytes(html), headOnly);
            return;
        }

        String[] segments = path.split("/");
        if (segments.length >= 4 && "media".equals(segments[1])) {
            File file = findIndexedFile(new File(mediaDir, segments[2]), segments[3]);
            if (file != null) {
                respondFile(socket, file, headOnly);
                return;
            }
        }
        if (segments.length >= 3 && "cover".equals(segments[1])) {
            File file = findPrefixedFile(new File(mediaDir, segments[2]), "cover.");
            if (file != null) {
                respondFile(socket, file, headOnly);
                return;
            }
        }

        if (path.startsWith("/assets/") || path.equals("/parse-bundle.js")
                || path.equals("/local-api.js") || path.equals("/favicon.svg")
                || path.equals("/manifest.webmanifest") || path.equals("/apple-touch-icon.png")) {
            InputStream asset = openAsset("web" + path);
            if (asset != null) {
                try (InputStream stream = asset) {
                    respond(socket, 200, mimeForName(path), readAll(stream), headOnly);
                }
                return;
            }
        }

        respond(socket, 404, "application/json; charset=utf-8",
                bytes("{\"error\":{\"code\":\"NOT_FOUND\",\"message\":\"未找到\"}}"), headOnly);
    }

    private void respondFile(Socket socket, File file, boolean headOnly) throws IOException {
        try (InputStream in = new FileInputStream(file)) {
            respond(socket, 200, mimeForName(file.getName()), readAll(in), headOnly);
        }
    }

    private void respond(Socket socket, int status, String mime, byte[] body, boolean headOnly)
            throws IOException {
        OutputStream out = socket.getOutputStream();
        String reason = status == 200 ? "OK" : status == 404 ? "Not Found" : "Error";
        String headers = "HTTP/1.1 " + status + " " + reason + "\r\n"
                + "Content-Type: " + mime + "\r\n"
                + "Content-Length: " + body.length + "\r\n"
                + "Cache-Control: no-store\r\n"
                + "Connection: close\r\n\r\n";
        out.write(headers.getBytes(StandardCharsets.UTF_8));
        if (!headOnly) out.write(body);
        out.flush();
    }

    private String readAsset(String assetPath) throws IOException {
        InputStream stream = openAsset(assetPath);
        if (stream == null) return null;
        try (InputStream in = stream) {
            return new String(readAll(in), StandardCharsets.UTF_8);
        }
    }

    private InputStream openAsset(String assetPath) {
        try {
            return context.getAssets().open(assetPath);
        } catch (IOException error) {
            return null;
        }
    }

    private static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        byte[] chunk = new byte[32 * 1024];
        int read;
        while ((read = in.read(chunk)) != -1) buffer.write(chunk, 0, read);
        return buffer.toByteArray();
    }

    private static byte[] bytes(String text) {
        return text.getBytes(StandardCharsets.UTF_8);
    }

    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        int value;
        while ((value = in.read()) != -1) {
            if (value == '\n') break;
            if (value != '\r') buffer.write(value);
        }
        if (value == -1 && buffer.size() == 0) return null;
        return buffer.toString("UTF-8");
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

    private static String mimeForName(String name) {
        String lower = name.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".html")) return "text/html; charset=utf-8";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript; charset=utf-8";
        if (lower.endsWith(".css")) return "text/css; charset=utf-8";
        if (lower.endsWith(".json") || lower.endsWith(".webmanifest")) return "application/json; charset=utf-8";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".ico")) return "image/x-icon";
        if (lower.endsWith(".mp4")) return "video/mp4";
        if (lower.endsWith(".m4a")) return "audio/mp4";
        return "application/octet-stream";
    }
}