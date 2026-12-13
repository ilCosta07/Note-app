package it.ilcosta.note;

/** JNI binding to whisper.cpp (src/main/cpp/whisper_jni.cpp, from Registratore Lezioni). */
final class WhisperLib {
    private static boolean loaded = false;

    static synchronized void load(String backendsDir) {
        if (loaded) return;
        System.loadLibrary("whisper_jni");
        initBackends(backendsDir);
        loaded = true;
    }

    static native void initBackends(String dir);
    static native long initContext(String modelPath);
    static native void freeContext(long ptr);
    static native void requestAbort(boolean value);
    static native int transcribe(long ptr, float[] samples, String language, String prompt, int threads, int beamSize, String vadModel, int audioCtx);
    static native long segmentT0(long ptr, int i);
    static native long segmentT1(long ptr, int i);
    static native byte[] segmentText(long ptr, int i);
    static native int progress();
    static native String systemInfo();
}
