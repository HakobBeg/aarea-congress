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

    @Test public void newStationDefaultsToSmall() {
        assertEquals(LabelSize.SMALL, station.labelSize());
    }

    @Test public void legacyStationRetainsLargeUntilNewSizeIsSaved() throws Exception {
        String origin = "https://event.example.com";
        String address = "192.168.1.50";
        prefs.edit().putString("origin", origin).putString("printer", address)
            .putInt("port", 9100).putString("key", "saved-encrypted-key").commit();
        String pendingRequest = station.requestFor("test-pass");
        Station.PrinterSettings inFlight = station.printerSettings();
        assertEquals(LabelSize.LARGE, inFlight.size());

        station.save(origin, "", "192.168.1.51", "9200", LabelSize.SMALL);
        Station reopened = new Station(context);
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
