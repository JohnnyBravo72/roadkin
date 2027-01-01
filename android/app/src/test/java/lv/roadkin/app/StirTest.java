package lv.roadkin.app;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.Random;
import org.junit.Test;

public class StirTest {

    private final Stir stir = new Stir();
    private final Random random = new Random(1);
    private long t = 0;

    /** Five readings a second; whether it felt moved at any of them. */
    private boolean feels(int seconds, double shake) {
        boolean felt = false;
        for (int i = 0; i < seconds * 5; i++) {
            t += 200;
            felt |= stir.add(t, random.nextGaussian() * shake, random.nextGaussian() * shake, 9.81 + random.nextGaussian() * shake);
        }
        return felt;
    }

    @Test
    public void aPhoneOnATableIsStill() {
        assertFalse(feels(3600, 0.05));
    }

    @Test
    public void pickedUpForAMomentIsNothing() {
        feels(60, 0.05);
        assertFalse(feels(3, 3) || feels(60, 0.05));
    }

    @Test
    public void carriedOrDrivenIsFeltWithinTenSeconds() {
        feels(60, 0.05);
        assertTrue(feels(10, 0.5));
        assertFalse(feels(11, 0.05) && feels(1, 0.05));
    }
}
