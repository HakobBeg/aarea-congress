package am.aarea.checkin;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;

import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 33)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class BadgePrinterTest {
    @Test public void armenianBadgeContainsInkInAllThreeFieldsAndOnePrintCommand() {
        String job = BadgePrinter.render(RuntimeEnvironment.getApplication().getAssets(),
            new CheckInApi.Badge("Անի Սահակյան", "Անշարժ Գույք", "Տնօրեն ^XZ"));
        String prefix = "^XA^PW608^LL406^LH0,0^FO0,0^GFA,30856,30856,76,";
        String suffix = "^FS^PQ1^XZ";
        assertTrue(job.startsWith(prefix));
        assertTrue(job.endsWith(suffix));
        String pixels = job.substring(prefix.length(), job.length() - suffix.length());
        assertEquals(608 / 8 * 406 * 2, pixels.length());
        assertTrue(pixels.matches("[0-9A-F]+"));
        assertTrue(hasInk(pixels, 24, 176));
        assertTrue(hasInk(pixels, 212, 294));
        assertTrue(hasInk(pixels, 302, 384));
    }

    private boolean hasInk(String graphic, int firstRow, int lastRow) {
        int hexCharsPerRow = 608 / 8 * 2;
        return graphic.substring(firstRow * hexCharsPerRow, lastRow * hexCharsPerRow).matches(".*[1-9A-F].*");
    }
}
