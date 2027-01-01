package lv.roadkin.app;

import java.util.ArrayList;
import java.util.List;

/**
 * Tells riding from walking, one GPS reading at a time (D97, changed 1 Jan 2027): a walk during a
 * stop, however long, is no ride. How far someone got in how many seconds is used in here and goes
 * nowhere else: it is never written down, sent or shown (RK-150).
 */
final class Riding {

    /** What is compared lies this far apart, or further when readings are rare. */
    private static final long SPAN_MS = 10_000;
    /** In ten seconds 35 m: more than anyone walks. */
    private static final double FASTER_THAN_WALKING = 3.5;
    /** In ten seconds 45 m, twice in a row: clearly riding, also in slow town traffic. */
    private static final double RIDING = 4.5;
    /** Twice in a row it must also lead somewhere (a corner does): GPS that jumps comes back. */
    private static final double STRAIGHT = 0.7;
    /** In ten seconds 700 m is a GPS jump (track.ts, maxJumpMps). */
    private static final double JUMP = 70;
    /** A red light doesn't make it a new start. */
    private static final long PAUSE_MS = 90_000;
    /** The start is never looked for further back than this. */
    private static final long BACK_MS = 5 * 60_000;
    /** So long without a reading, and then so far away: ridden, though nobody heard it. */
    private static final long UNHEARD_MS = 90_000;
    private static final double UNHEARD_M = 300;
    private static final double UNHEARD_FAR_M = 1000;
    private static final double UNHEARD_FASTER_THAN = 2;
    private static final int UNHEARD_READINGS = 3;

    private static final class Reading {

        final long t;
        final double lat;
        final double lon;
        final float accuracy;

        Reading(long t, double lat, double lon, float accuracy) {
            this.t = t;
            this.lat = lat;
            this.lon = lon;
            this.accuracy = accuracy;
        }
    }

    private final List<Reading> recent = new ArrayList<>();
    private long began;
    private long fastAt;
    private Reading before;
    private int beyond;

    /** One more reading (time in ms). Whether the rider is clearly riding now. */
    boolean add(long t, double lat, double lon, float accuracy) {
        Reading now = new Reading(t, lat, lon, accuracy);
        Reading last = recent.isEmpty() ? null : recent.get(recent.size() - 1);
        if (last != null && t <= last.t) return false;
        recent.add(now);
        if (last != null && unheard(last, now)) return true;

        int b = upTo(t - SPAN_MS);
        if (b < 0) return false;
        Reading middle = recent.get(b);
        int a = upTo(middle.t - SPAN_MS);
        Reading first = a < 0 ? null : recent.get(a);
        if (a > 0) recent.subList(0, a).clear();
        if (!faster(middle, now, FASTER_THAN_WALKING)) return false;
        if (fastAt == 0 || middle.t - fastAt > PAUSE_MS || t - began > BACK_MS) began = middle.t;
        fastAt = t;
        return (
            first != null &&
            faster(first, middle, RIDING) &&
            faster(middle, now, RIDING) &&
            metres(first, now) >= ((STRAIGHT * RIDING) * (now.t - first.t)) / 1000
        );
    }

    /** When the riding began that add() just told of: the time of a reading. */
    long began() {
        return began;
    }

    /** When someone was last faster than walking; 0: never. */
    long fastAt() {
        return fastAt;
    }

    /** A time without readings that only a ride explains. A few readings must agree on the new place. */
    private boolean unheard(Reading last, Reading now) {
        if (before == null && now.t - last.t > UNHEARD_MS) {
            double away = metres(last, now);
            boolean ridden = away > UNHEARD_M && (away / (now.t - last.t)) * 1000 > UNHEARD_FASTER_THAN;
            if (ridden || away > UNHEARD_FAR_M) {
                before = last;
                beyond = 0;
            }
        }
        if (before == null) return false;
        if (metres(before, now) <= UNHEARD_M) {
            before = null;
            return false;
        }
        if (++beyond < UNHEARD_READINGS) return false;
        began = before.t;
        fastAt = now.t;
        before = null;
        return true;
    }

    private int upTo(long t) {
        for (int i = recent.size() - 1; i >= 0; i--) if (recent.get(i).t <= t) return i;
        return -1;
    }

    private static boolean faster(Reading a, Reading b, double than) {
        double metres = metres(a, b);
        double each = (metres / (b.t - a.t)) * 1000;
        // Two inaccurate readings of one place can lie this far apart.
        return each >= than && each <= JUMP && metres > a.accuracy + b.accuracy;
    }

    /** Good enough for a few kilometres. */
    private static double metres(Reading a, Reading b) {
        double north = (b.lat - a.lat) * 111_195;
        double east = (b.lon - a.lon) * 111_195 * Math.cos(Math.toRadians(a.lat));
        return Math.hypot(north, east);
    }
}
