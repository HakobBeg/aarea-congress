package am.aarea.checkin;

import android.content.Context;
import android.content.SharedPreferences;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 33)
public class StationTest {
    private Context context;
    private SharedPreferences prefs;
    private Station station;

    @Before public void setUp() {
        context = RuntimeEnvironment.getApplication();
        prefs = context.getSharedPreferences("station", Context.MODE_PRIVATE);
        prefs.edit().clear().commit();
        station = new Station(context);
    }

    @Test public void checkInTransportIsScopedToTheInstalledApp() throws Exception {
        String local = "http://172.20.10.2:4175";
        if (BuildConfig.LAN_TEST) {
            assertEquals(local + "/api/check-in", CheckInApi.checkInUrl(local).toString());
            assertEquals("http://192.168.1.10:4175", Station.normalizeEventAddress("192.168.1.10:4175/"));
            assertEquals("http://192.168.1.10:4175", Station.normalizeEventAddress("192.168.1.10"));
            assertEquals("http://10.0.1.2:4175", Station.normalizeEventAddress("http://10.0.1.2/"));
            assertEquals("http://10.0.1.2:8000", Station.normalizeEventAddress("10.0.1.2:8000"));
            for (String address : new String[] {"https://aarea.am/congress", "http://10.0.0.1.example.com:4175",
                    "192.168.1.10:", "10.0.0.2:zero", "10.0.0.2:0", "169.254.0.1", "8.8.8.8",
                    "http://172.32.0.1:4175", "http://192.168.1.3:4175/private", "http://127.0.0.1:4175",
                    "http://192.168.1.3:4175?test", "http://10.0.0.1@8.8.8.8:4175"}) {
                assertThrows(IllegalArgumentException.class, () -> CheckInApi.checkInUrl(address));
            }
        } else {
            assertThrows(IllegalArgumentException.class, () -> CheckInApi.checkInUrl(local));
        }
    }

    @Test public void newStationDefaultsToSmall() {
        assertEquals(LabelSize.SMALL, station.labelSize());
        assertEquals(BuildConfig.LAN_TEST ? "" : "https://aarea.am/congress", station.addressForSettings());
        assertFalse(station.configured());
    }

    @Test public void savedAssociationHomepageRequiresExplicitCongressSetup() throws Exception {
        org.junit.Assume.assumeFalse(BuildConfig.LAN_TEST);
        String printer = "192.168.1.50";
        prefs.edit().putString("origin", "https://aarea.am").putString("printer", printer)
            .putString("key", "old-credential").commit();
        String pending = station.requestFor("old-pass");
        assertEquals("https://aarea.am/congress", station.addressForSettings());
        assertFalse(station.configured());
        assertEquals(LabelSize.LARGE, station.labelSize());

        IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
            () -> station.save("aarea.am/congress", "", printer, "9100", LabelSize.LARGE));
        assertTrue(error.getMessage().contains("scanner token"));
        assertEquals("https://aarea.am", station.origin());
        assertEquals("old-credential", prefs.getString("key", ""));
        assertEquals(pending, station.requestFor("old-pass"));
    }

    @Test public void congressAddressCanBeTypedWithoutScheme() throws Exception {
        org.junit.Assume.assumeFalse(BuildConfig.LAN_TEST);
        String event = "https://aarea.am/congress";
        String printer = "192.168.1.50";
        prefs.edit().putString("origin", event).putString("printer", printer)
            .putString("key", "saved-credential").commit();
        for (String input : new String[] {"aarea.am/congress", "aarea.am/congress/", "aarea.am", event}) {
            station.save(input, "", printer, "9100", LabelSize.SMALL);
            assertTrue(station.configured());
            assertEquals(event, station.origin());
            assertEquals(event + "/api/check-in", CheckInApi.checkInUrl(station.origin()).toExternalForm());
        }
        for (String invalid : new String[] {"http://aarea.am/congress", "file://aarea.am/congress",
                "/congress", "//aarea.am/congress", "aarea.am/congress?ticket=1"}) {
            IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
                () -> station.save(invalid, "", printer, "9100", LabelSize.SMALL));
            assertTrue(error.getMessage().contains(event));
            assertEquals(event, station.origin());
        }
    }

    @Test public void scannedEventAddressWithPathPersistsAndRoutesCheckIn() throws Exception {
        String event = BuildConfig.LAN_TEST ? "http://192.168.1.10:4175" : "https://example.test/congress";
        String printer = "192.168.1.50";
        prefs.edit().putString("origin", event).putString("printer", printer)
            .putString("key", "saved-encrypted-key").commit();
        String pending = station.requestFor("test-pass");

        station.save(event + "/", "", printer, "9100", LabelSize.SMALL);
        Station reopened = new Station(context);
        assertEquals(event, reopened.origin());
        assertEquals(event, reopened.addressForSettings());
        assertEquals(event + "/api/check-in", CheckInApi.checkInUrl(reopened.origin()).toExternalForm());
        assertEquals(pending, reopened.requestFor("test-pass"));

        assertThrows(IllegalArgumentException.class,
            () -> reopened.save("https://example.test/next", "", printer, "9100", LabelSize.SMALL));
        assertEquals(event, reopened.origin());
        assertEquals(pending, reopened.requestFor("test-pass"));
    }

    @Test public void legacyStationRetainsLargeUntilNewSizeIsSaved() throws Exception {
        String origin = BuildConfig.LAN_TEST ? "http://192.168.1.10:4175" : "https://event.example.com";
        String address = "192.168.1.50";
        prefs.edit().putString("origin", origin).putString("printer", address)
            .putInt("port", 9100).putString("key", "saved-encrypted-key").commit();
        String pendingRequest = station.requestFor("test-pass");
        Station.PrinterSettings inFlight = station.printerSettings();
        assertEquals(LabelSize.LARGE, inFlight.size());

        station.save(origin, "", "192.168.1.51", "9200", LabelSize.SMALL);
        Station reopened = new Station(context);
        assertTrue(reopened.configured());
        assertEquals(origin, reopened.addressForSettings());
        assertEquals(origin + "/api/check-in", CheckInApi.checkInUrl(reopened.origin()).toExternalForm());
        Station.PrinterSettings current = reopened.printerSettings();
        assertEquals(LabelSize.SMALL, current.size());
        assertEquals("192.168.1.51", current.address());
        assertEquals(9200, current.port());
        assertEquals("saved-encrypted-key", prefs.getString("key", ""));
        assertEquals(pendingRequest, reopened.requestFor("test-pass"));
        assertEquals(address, inFlight.address());
        assertEquals(9100, inFlight.port());
        assertEquals(LabelSize.LARGE, inFlight.size());

        reopened.save(origin, "", address, "9100", LabelSize.LARGE);
        assertEquals(LabelSize.LARGE, new Station(context).labelSize());
    }
}
