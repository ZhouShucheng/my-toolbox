package com.mytoolbox.app;

import android.util.Log;

/**
 * JNI bridge into the bundled Node.js runtime (nodejs-mobile libnode).
 * The native side is compiled from cpp/native-lib.cpp + bridge.cpp.
 */
public final class NodeRunner {
    private static final String TAG = "MyToolboxNode";

    static {
        System.loadLibrary("c++_shared");
        System.loadLibrary("node");
        System.loadLibrary("node_bridge");
    }

    private NodeRunner() {}

    public static native int startNodeWithArguments(String[] args, String nodePath, boolean redirect);

    public static native void sendMessageToNodeChannel(String channel, String message);

    public static native void registerNodeDataDirPath(String path);

    public static native void setEnv(String key, String value);

    /** Called from the Node bridge for messages sent back to Java. */
    public static void onMessageReceived(String channel, String message) {
        Log.i(TAG, channel + ": " + message);
    }
}