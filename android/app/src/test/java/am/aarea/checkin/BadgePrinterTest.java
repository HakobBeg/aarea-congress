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
    private static final CheckInApi.Badge SHORT_BADGE =
        new CheckInApi.Badge("Անի Սահակյան", "Անշարժ Գույք", "Տնօրեն ^XZ");

    @Test public void largeStockRetainsAllFieldsAndMargins() {
        String pixels = raster(SHORT_BADGE, LabelSize.LARGE, 600, 376);
        assertMargins(pixels, 600, 376, 24, 24);
        assertTrue(inkRows(pixels, 600, 24, 164) >= 28);
        assertTrue(inkRows(pixels, 600, 196, 272) >= 20);
        assertTrue(inkRows(pixels, 600, 280, 352) >= 16);
    }

    @Test public void smallStockHasThreeLegibleFieldsWithClearSeparation() {
        String pixels = raster(SHORT_BADGE, LabelSize.SMALL, 320, 240);
        assertMargins(pixels, 320, 240, 12, 12);
        assertTrue(inkRows(pixels, 320, 12, 100) >= 20);
        assertEquals(0, inkRows(pixels, 320, 100, 110));
        assertEquals(3, inkRows(pixels, 320, 110, 113));
        assertEquals(0, inkRows(pixels, 320, 113, 123));
        assertTrue(inkRows(pixels, 320, 123, 170) >= 15);
        assertEquals(0, inkRows(pixels, 320, 170, 177));
        assertTrue(inkRows(pixels, 320, 177, 228) >= 12);
    }

    @Test public void lastCharactersOfLongMultilingualFieldsStillPrintOnSmallStock() {
        String name = "Մարիամ Ալեքսանդրա Հովհաննիսյան-Մկրտչյան";
        String company = "Հայաստանի անշարժ գույքի գործակալությունների և խորհրդատուների ասոցիացիա";
        String title = "Senior Director of International Partnerships and Property Development";
        String first = raster(new CheckInApi.Badge(name + " Ա", company + " Ա", title + " H"), LabelSize.SMALL, 320, 240);
        String second = raster(new CheckInApi.Badge(name + " Բ", company + " Բ", title + " X"), LabelSize.SMALL, 320, 240);
        assertMargins(first, 320, 240, 12, 12);
        for (int[] field : new int[][] {{12, 100}, {123, 170}, {177, 228}}) {
            String firstField = rows(first, 320, field[0], field[1]);
            assertNotEquals(firstField, rows(second, 320, field[0], field[1]));
        }
    }

    private static String raster(CheckInApi.Badge badge, LabelSize size, int width, int height) {
        String job = BadgePrinter.render(RuntimeEnvironment.getApplication().getAssets(), badge, size);
        int stride = width / 8;
        int bytes = stride * height;
        String prefix = "^XA^PW" + width + "^LL" + height + "^LH0,0^FO0,0^GFA," + bytes + "," + bytes + "," + stride + ",";
        String suffix = "^FS^PQ1^XZ";
        assertTrue(job.startsWith(prefix));
        assertTrue(job.endsWith(suffix));
        String pixels = job.substring(prefix.length(), job.length() - suffix.length());
        assertEquals(bytes * 2, pixels.length());
        assertTrue(pixels.matches("[0-9A-F]+"));
        return pixels;
    }

    private static void assertMargins(String pixels, int width, int height, int horizontal, int vertical) {
        assertEquals(0, inkRows(pixels, width, 0, vertical));
        assertEquals(0, inkRows(pixels, width, height - vertical, height));
        for (int y = 0; y < height; y++) {
            String row = rows(pixels, width, y, y + 1);
            assertTrue(row.substring(0, horizontal / 4).matches("0+"));
            assertTrue(row.substring(row.length() - horizontal / 4).matches("0+"));
        }
    }

    private static int inkRows(String pixels, int width, int start, int end) {
        int count = 0;
        for (int y = start; y < end; y++) {
            if (!rows(pixels, width, y, y + 1).matches("0+")) count++;
        }
        return count;
    }

    private static String rows(String pixels, int width, int start, int end) {
        int hexCharsPerRow = width / 4;
        return pixels.substring(start * hexCharsPerRow, end * hexCharsPerRow);
    }
}
