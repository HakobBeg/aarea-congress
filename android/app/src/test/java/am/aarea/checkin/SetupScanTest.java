package am.aarea.checkin;

import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Looper;
import android.text.Spanned;
import android.text.method.PasswordTransformationMethod;
import android.text.style.ForegroundColorSpan;
import android.view.KeyEvent;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.widget.EditText;
import android.widget.TextView;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.util.ArrayList;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowAlertDialog;

import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 33)
public class SetupScanTest {
    @Test public void offlineInstallerOpensDraftSettingsForTheSelectedMac() {
        org.junit.Assume.assumeTrue(BuildConfig.LAN_TEST);
        String origin = "http://192.168.4.22:4175";
        Uri link = Uri.parse("aarea-lan://station/setup").buildUpon().appendQueryParameter("address", origin).build();
        Intent intent = new Intent(Intent.ACTION_VIEW, link).addCategory(Intent.CATEGORY_BROWSABLE);
        Context context = RuntimeEnvironment.getApplication();
        assertNotNull(intent.resolveActivity(context.getPackageManager()));
        SharedPreferences prefs = context.getSharedPreferences("station", Context.MODE_PRIVATE);
        prefs.edit().clear().commit();
        Robolectric.buildActivity(CheckInActivity.class, intent).setup();
        AlertDialog dialog = ShadowAlertDialog.getLatestAlertDialog();
        View form = dialog.getWindow().getDecorView();
        EditText address = form.findViewById(viewWithText(form, "Event address").getLabelFor());
        EditText token = form.findViewById(viewWithText(form, "Scanner token").getLabelFor());
        assertEquals(origin, address.getText().toString());
        assertSame(token, dialog.getCurrentFocus());
        assertFalse(prefs.contains("origin"));
        assertFalse(prefs.contains("key"));
    }

    @Test public void scanningBothSettingsReplacesAddressAndWaitsForExplicitSave() {
        String oldAddress = "https://old.example.com";
        String eventAddress = BuildConfig.LAN_TEST ? "http://192.168.1.10:4175" : "https://event.example.com/congress";
        SharedPreferences settings = RuntimeEnvironment.getApplication()
            .getSharedPreferences("station", Context.MODE_PRIVATE);
        settings.edit().clear().putString("origin", oldAddress).commit();
        CheckInActivity activity = Robolectric.buildActivity(CheckInActivity.class).setup().get();
        View screen = activity.findViewById(android.R.id.content);
        viewWithText(screen, "Station settings").performClick();
        AlertDialog dialog = ShadowAlertDialog.getLatestAlertDialog();
        View form = dialog.getWindow().getDecorView();
        EditText address = form.findViewById(viewWithText(form, "Event address").getLabelFor());
        EditText token = form.findViewById(viewWithText(form, "Scanner token").getLabelFor());
        EditText printer = form.findViewById(viewWithText(form, "Printer IPv4 address").getLabelFor());

        assertSame(address, dialog.getCurrentFocus());
        address.performClick();
        address.onCreateInputConnection(new EditorInfo()).commitText(eventAddress, 1);
        assertEquals(eventAddress, address.getText().toString());
        pressEnter(dialog, address);
        assertSame(token, dialog.getCurrentFocus());
        assertTrue(token.getTransformationMethod() instanceof PasswordTransformationMethod);
        token.onCreateInputConnection(new EditorInfo()).commitText("test-token", 1);
        pressEnter(dialog, token);
        assertSame(printer, dialog.getCurrentFocus());
        assertEquals("test-token", token.getText().toString());
        assertTrue(dialog.isShowing());
        assertEquals(oldAddress, settings.getString("origin", ""));
        assertFalse(settings.contains("key"));
    }

    @Test public void attendeeScanOnLegacyAssociationStationOpensCorrectedSetup() {
        org.junit.Assume.assumeFalse(BuildConfig.LAN_TEST);
        SharedPreferences settings = RuntimeEnvironment.getApplication()
            .getSharedPreferences("station", Context.MODE_PRIVATE);
        settings.edit().clear().putString("origin", "https://aarea.am").putString("printer", "192.168.1.50")
            .putString("key", "old-credential").commit();
        CheckInActivity activity = Robolectric.buildActivity(CheckInActivity.class).setup().get();
        View screen = activity.findViewById(android.R.id.content);
        EditText pass = screen.findViewById(viewWithText(screen, "Attendee pass").getLabelFor());
        pass.setText("aarea1.test-token");
        viewWithText(screen, "Verify and check in").performClick();

        AlertDialog dialog = ShadowAlertDialog.getLatestAlertDialog();
        assertTrue(dialog.isShowing());
        View form = dialog.getWindow().getDecorView();
        EditText address = form.findViewById(viewWithText(form, "Event address").getLabelFor());
        EditText token = form.findViewById(viewWithText(form, "Scanner token").getLabelFor());
        assertEquals("https://aarea.am/congress", address.getText().toString());
        assertEquals("Scan or enter the token", token.getHint().toString());
        assertEquals("", pass.getText().toString());

        Shadows.shadowOf(Looper.getMainLooper()).idle();
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).performClick();
        assertTrue(dialog.isShowing());
        assertNotNull(viewWithText(form, "Enter the scanner token for this event address."));
        assertEquals("https://aarea.am", settings.getString("origin", ""));
        assertFalse(settings.contains("requestId"));
    }

    @Test public void checkInFeedbackDistinguishesAttendanceFromBadgePrinting() throws Exception {
        RuntimeEnvironment.getApplication().getSharedPreferences("station", Context.MODE_PRIVATE).edit().clear()
            .putString("origin", "https://event.example.com").putString("printer", "127.0.0.1")
            .putString("key", "unused-test-key").commit();
        CheckInActivity activity = Robolectric.buildActivity(CheckInActivity.class).setup().get();
        View screen = activity.findViewById(android.R.id.content);
        CheckInApi.Badge badge = new CheckInApi.Badge("Test Attendee", "Test Company", "Manager");
        String firstArrival = "2026-12-17T20:15:42.396Z";
        String personAndTime = "Test Attendee\nTest Company\nManager\n\nFirst check-in · 18 Dec 2026, 00:15:42 (Yerevan)";
        CheckInApi.Result checked = new CheckInApi.Result(badge, false, firstArrival);
        int green = Color.rgb(22, 101, 52);
        int red = Color.rgb(180, 35, 24);
        assertNotEquals(red, viewWithText(screen, "Ready to scan").getCurrentTextColor());
        try (ServerSocket printer = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"))) {
            Station.PrinterSettings network = new Station.PrinterSettings("127.0.0.1", printer.getLocalPort(), LabelSize.SMALL);
            Thread job = new Thread(() -> activity.showCheckInResult(checked, network));
            job.start();
            job.join(10000);
            assertFalse(job.isAlive());
            Shadows.shadowOf(Looper.getMainLooper()).idle();
            assertEquals(green, viewWithText(screen, "Checked in · Badge sent").getCurrentTextColor());
            assertNotNull(viewWithText(screen, personAndTime));
        }

        Station.PrinterSettings unavailable = new Station.PrinterSettings("127.0.0.1", -1, LabelSize.SMALL);
        activity.showCheckInResult(checked, unavailable);
        assertCheckInNotice(screen, "Checked in · Check printer", "Check printer", green);
        activity.showCheckInResult(new CheckInApi.Result(badge, true, firstArrival), unavailable);
        assertCheckInNotice(screen, "Already checked in · No new badge", "No new badge", green);
        assertNotNull(viewWithText(screen, personAndTime + "\n\nUse Print badge again if a replacement is needed."));

        View reprint = viewWithText(screen, "Print badge again");
        reprint.performClick();
        AlertDialog confirmation = ShadowAlertDialog.getLatestAlertDialog();
        assertNotNull(viewWithText(confirmation.getWindow().getDecorView(), personAndTime));
        confirmation.dismiss();
        EditText pass = screen.findViewById(viewWithText(screen, "Attendee pass").getLabelFor());
        pass.setText("invalid-pass");
        viewWithText(screen, "Verify and check in").performClick();
        assertEquals(red, viewWithText(screen, "Unrecognized pass").getCurrentTextColor());
        assertEquals(View.GONE, reprint.getVisibility());
    }

    @Test public void arrivalUsesServerOffsetAndSkipsMissingOrInvalidTimes() {
        CheckInApi.Badge badge = new CheckInApi.Badge("Name", "Company", "Title");
        String person = "Name\nCompany\nTitle";
        assertEquals(person + "\n\nFirst check-in · 18 Dec 2026, 00:15:42 (Yerevan)",
            CheckInActivity.checkInDetails(new CheckInApi.Result(badge, true, "2026-12-17T22:15:42+02:00")));
        for (String invalid : new String[] {null, "", "null", "2026-02-30T15:00:00.000Z", "2026-12-17T20:15:42"}) {
            assertEquals(person, CheckInActivity.checkInDetails(new CheckInApi.Result(badge, false, invalid)));
        }
    }

    private static void assertCheckInNotice(View screen, String title, String notice, int green) {
        TextView result = viewWithText(screen, title);
        assertEquals(green, result.getCurrentTextColor());
        Spanned text = (Spanned) result.getText();
        ForegroundColorSpan[] spans = text.getSpans(0, text.length(), ForegroundColorSpan.class);
        assertEquals(1, spans.length);
        assertEquals(notice, text.subSequence(text.getSpanStart(spans[0]), text.getSpanEnd(spans[0])).toString());
        assertEquals(Color.rgb(141, 64, 12), spans[0].getForegroundColor());
    }

    private static void pressEnter(AlertDialog dialog, EditText field) {
        assertTrue(dialog.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_ENTER)));
        assertSame(field, dialog.getCurrentFocus());
        assertTrue(dialog.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_ENTER)));
    }

    private static TextView viewWithText(View root, String text) {
        ArrayList<View> matches = new ArrayList<>();
        root.findViewsWithText(matches, text, View.FIND_VIEWS_WITH_TEXT);
        matches.removeIf(view -> !(view instanceof TextView) || !text.contentEquals(((TextView) view).getText()));
        assertEquals(1, matches.size());
        return (TextView) matches.get(0);
    }
}
