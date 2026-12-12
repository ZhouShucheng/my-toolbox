package com.mytoolbox.toolbox_app

import android.content.ContentValues
import android.os.Environment
import android.provider.MediaStore
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.File
import java.util.Locale
import java.util.concurrent.Executors

/**
 * 原生文件能力：把应用目录里的产物写进系统「下载」。
 *
 * 只处理自己下载的文件：源路径必须在 filesDir / cacheDir 下，拒绝任意路径。
 * 拷贝在单线程池里做，避免大文件阻塞 UI；结果回到主线程再回给 Dart。
 */
class MainActivity : FlutterActivity() {
    private val executor = Executors.newSingleThreadExecutor()

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "toolbox/files")
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "saveToDownloads" -> {
                        val path = call.argument<String>("path")
                        val fileName = call.argument<String>("fileName")
                        if (path.isNullOrBlank() || fileName.isNullOrBlank()) {
                            result.error("BAD_ARGS", "缺少文件路径或文件名", null)
                            return@setMethodCallHandler
                        }
                        executor.execute {
                            try {
                                val saved = saveToDownloads(path, fileName)
                                runOnUiThread { result.success(saved) }
                            } catch (error: Exception) {
                                runOnUiThread {
                                    result.error(
                                        "SAVE_FAILED",
                                        error.message ?: "保存到下载失败",
                                        null
                                    )
                                }
                            }
                        }
                    }
                    else -> result.notImplemented()
                }
            }
    }

    override fun onDestroy() {
        executor.shutdownNow()
        super.onDestroy()
    }

    private fun saveToDownloads(sourcePath: String, fileName: String): String {
        val source = File(sourcePath)
        if (!source.isFile) throw IllegalStateException("源文件不存在")

        // 只允许保存应用自己产生的文件
        val canonical = source.canonicalPath
        val allowed =
            canonical.startsWith(filesDir.canonicalPath) ||
                canonical.startsWith(cacheDir.canonicalPath)
        if (!allowed) throw SecurityException("不允许的文件路径")

        val values = ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, fileName)
            put(MediaStore.MediaColumns.MIME_TYPE, mimeForFileName(fileName))
            put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
            put(MediaStore.MediaColumns.IS_PENDING, 1)
        }
        val resolver = contentResolver
        val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
            ?: throw IllegalStateException("无法创建下载条目")

        try {
            val output = resolver.openOutputStream(uri)
                ?: throw IllegalStateException("无法打开输出流")
            output.use { out ->
                source.inputStream().use { input -> input.copyTo(out, 64 * 1024) }
            }
            val done = ContentValues().apply {
                put(MediaStore.MediaColumns.IS_PENDING, 0)
            }
            resolver.update(uri, done, null, null)
            val displayName = resolver
                .query(
                    uri,
                    arrayOf(MediaStore.MediaColumns.DISPLAY_NAME),
                    null,
                    null,
                    null
                )
                ?.use { cursor ->
                    if (cursor.moveToFirst()) cursor.getString(0) else null
                }
                ?: fileName
            return "Download/$displayName"
        } catch (error: Exception) {
            resolver.delete(uri, null, null)
            throw error
        }
    }

    private fun mimeForFileName(fileName: String): String {
        val lower = fileName.lowercase(Locale.ROOT)
        return when {
            lower.endsWith(".mp4") || lower.endsWith(".m4v") -> "video/mp4"
            lower.endsWith(".m4a") -> "audio/mp4"
            lower.endsWith(".aac") -> "audio/aac"
            lower.endsWith(".mp3") -> "audio/mpeg"
            lower.endsWith(".jpg") || lower.endsWith(".jpeg") -> "image/jpeg"
            lower.endsWith(".png") -> "image/png"
            lower.endsWith(".webp") -> "image/webp"
            lower.endsWith(".gif") -> "image/gif"
            else -> "application/octet-stream"
        }
    }
}