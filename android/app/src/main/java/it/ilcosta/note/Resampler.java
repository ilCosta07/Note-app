package it.ilcosta.note;

/**
 * Resampling to 16 kHz, keeping state between blocks (from Registratore Lezioni). Going down from
 * 44.1/48 kHz a low-pass filter comes first (windowed sinc, ~7 kHz): without it the high sounds
 * (s, z, f) fold into the speech band as noise and Whisper makes more mistakes.
 */
final class Resampler {
    static final int RATE = 16000;
    private double pos = 0;
    private float last = 0;
    private int rate = 0;
    private float[] taps = new float[0];
    private float[] hist = new float[0];

    float[] process(float[] in, int src) {
        if (src == RATE) return in;
        if (src < RATE) return linear(in, src);
        if (src != rate) setup(src);
        int n = taps.length;
        float[] buf = new float[n + in.length];
        System.arraycopy(hist, 0, buf, 0, n);
        System.arraycopy(in, 0, buf, n, in.length);
        double step = (double) src / RATE;
        float[] out = new float[(int) Math.max(0, (in.length - pos) / step) + 2];
        int count = 0;
        while (pos < in.length - 1) {
            int i = (int) Math.floor(pos);
            float frac = (float) (pos - i);
            float a = filtered(buf, i + n);
            float b = frac == 0f ? a : filtered(buf, i + 1 + n);
            out[count++] = a + (b - a) * frac;
            pos += step;
        }
        pos -= in.length;
        System.arraycopy(buf, buf.length - n, hist, 0, n);
        if (count == out.length) return out;
        float[] r = new float[count];
        System.arraycopy(out, 0, r, 0, count);
        return r;
    }

    private float filtered(float[] buf, int j) {
        float s = 0f;
        for (int k = 0; k < taps.length; k++) s += taps[k] * buf[j - k];
        return s;
    }

    private void setup(int src) {
        rate = src;
        int n = 32 * (int) Math.ceil(src / (double) RATE) + 1;
        double fc = 7000.0 / src, m = (n - 1) / 2.0, sum = 0;
        double[] h = new double[n];
        for (int k = 0; k < n; k++) {
            double x = k - m;
            double sinc = x == 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * x) / (Math.PI * x);
            double w = 0.42 - 0.5 * Math.cos(2 * Math.PI * k / (n - 1)) + 0.08 * Math.cos(4 * Math.PI * k / (n - 1));
            h[k] = sinc * w;
            sum += h[k];
        }
        taps = new float[n];
        for (int k = 0; k < n; k++) taps[k] = (float) (h[k] / sum);
        hist = new float[n];
        pos = 0;
    }

    private float[] linear(float[] in, int src) {
        double step = (double) src / RATE;
        float[] out = new float[(int) (in.length / step) + 3];
        int count = 0;
        while (pos < in.length - 1) {
            int i = (int) Math.floor(pos);
            float frac = (float) (pos - i);
            float a = i < 0 ? last : in[i];
            float b = in[i + 1];
            out[count++] = a + (b - a) * frac;
            pos += step;
        }
        pos -= in.length;
        if (in.length > 0) last = in[in.length - 1];
        float[] r = new float[count];
        System.arraycopy(out, 0, r, 0, count);
        return r;
    }
}
