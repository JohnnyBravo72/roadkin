package lv.roadkin.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** Made-up ways in the sea off Kurzeme, never a real one. */
public class RidingTest {

    private final Riding riding = new Riding();
    private long s = 0;
    private double north = 0;
    private double east = 0;
    /** When it first said riding, in seconds; -1: never. */
    private long toldAt = -1;

    private void hear(float accuracy) {
        // GPS that is never quite still: 3 m to and fro.
        double off = (s % 7) - 3;
        boolean rides = riding.add(
            s * 1000,
            56.5 + (north + off) / 111_195,
            20.5 + (east - off) / (111_195 * Math.cos(Math.toRadians(56.5))),
            accuracy
        );
        if (rides && toldAt < 0) toldAt = s;
    }

    /** For so many seconds, so many metres each, a reading every so many seconds. */
    private void go(int seconds, double metres, int every) {
        for (int i = 1; i <= seconds; i++) {
            s++;
            north += metres;
            if (i % every == 0) hear(8);
        }
    }

    @Test
    public void aLongWalkAndBackIsNoRide() {
        go(600, 0, 60);
        go(1500, 1.5, 1);
        go(300, 0, 60);
        go(1500, -1.5, 1);
        go(300, 1.9, 60);
        assertEquals(-1, toldAt);
        assertEquals(0, riding.fastAt());
    }

    @Test
    public void aWalkAndThenRidingOnBeginsWhereTheRidingBegan() {
        go(900, 1.5, 1);
        go(30, 0, 1);
        long left = s;
        go(40, 12, 1);
        assertTrue("told after " + (toldAt - left), toldAt - left <= 25);
        assertTrue("began " + (riding.began() / 1000 - left), Math.abs(riding.began() / 1000 - left) <= 10);
    }

    @Test
    public void slowRidingInTownCountsFromTheFirstStreet() {
        go(600, 0, 60);
        go(20, 0, 1);
        long left = s;
        // 15 seconds to a red light, a minute there, and on round a corner.
        go(15, 5, 1);
        go(60, 0, 1);
        go(10, 5, 1);
        for (int i = 0; i < 20; i++) {
            s++;
            east += 5;
            hear(8);
        }
        assertTrue(toldAt > 0);
        assertTrue("began " + (riding.began() / 1000 - left), Math.abs(riding.began() / 1000 - left) <= 10);
    }

    @Test
    public void aDriveHeardOnlyOnceAMinuteBeginsAtTheLastReadingBefore() {
        go(600, 0, 60);
        long left = s;
        go(60, 10, 60);
        go(20, 10, 1);
        assertTrue(toldAt > 0);
        assertEquals(left, riding.began() / 1000);
    }

    @Test
    public void jumpsOfGpsAreNoRide() {
        go(100, 0, 1);
        for (int i = 0; i < 20; i++) {
            // Somewhere else for some seconds, and back.
            north += 150;
            go(12 + i % 5, 0, 1);
            north -= 150;
            go(25, 0, 1);
        }
        assertEquals(-1, toldAt);
    }

    @Test
    public void riddenWhileNobodyHeardIt() {
        go(600, 0, 60);
        long last = s;
        // 40 minutes without GPS, and 5 km away.
        go(2400, 5000 / 2400.0, 2400);
        assertEquals(-1, toldAt);
        go(5, 0, 1);
        assertTrue(toldAt > 0);
        assertEquals(last, riding.began() / 1000);
    }

    @Test
    public void walkedWhileNobodyHeardIt() {
        go(600, 0, 60);
        go(600, 1.3, 600);
        go(60, 0, 1);
        assertEquals(-1, toldAt);
    }

    @Test
    public void tooInaccurateToTell() {
        for (int i = 0; i < 120; i++) {
            s++;
            north += i % 20 < 10 ? 4 : -4;
            hear(45);
        }
        assertFalse(toldAt > 0);
    }
}
