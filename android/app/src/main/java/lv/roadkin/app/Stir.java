package lv.roadkin.app;

/**
 * Feels from the accelerometer whether the phone is being carried or driven, or only lies there or is
 * picked up for a moment. It says nothing about where or how fast, and nothing of it is kept.
 */
final class Stir {

    /** A change of this much (m/s²) is more than a phone at rest makes. */
    private static final double SHAKE = 0.3;
    /** Of the last ten seconds so many must have had one. */
    private static final int SECONDS = 7;

    private final double[] usual = new double[3];
    private boolean began;
    private long second;
    private boolean shook;
    /** The last ten seconds, one bit each. */
    private int seconds;

    /** One more reading (time in ms). Whether it has been moving for most of the last ten seconds. */
    boolean add(long t, double x, double y, double z) {
        double[] now = { x, y, z };
        if (!began) {
            System.arraycopy(now, 0, usual, 0, 3);
            second = t / 1000;
            began = true;
        }
        long passed = t / 1000 - second;
        if (passed > 0) {
            seconds = passed > 10 ? 0 : (((seconds << 1) | (shook ? 1 : 0)) << (passed - 1)) & 1023;
            second = t / 1000;
            shook = false;
        }
        double change = 0;
        for (int i = 0; i < 3; i++) {
            change += (now[i] - usual[i]) * (now[i] - usual[i]);
            usual[i] += (now[i] - usual[i]) * 0.3;
        }
        if (Math.sqrt(change) > SHAKE) shook = true;
        return Integer.bitCount(seconds) >= SECONDS;
    }
}
