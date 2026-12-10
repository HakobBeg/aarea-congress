package am.aarea.checkin;

import android.app.AlertDialog;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Looper;
import android.text.method.PasswordTransformationMethod;
import android.view.KeyEvent;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.widget.EditText;
import android.widget.TextView;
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
    @Test public void scanningBothSettingsReplacesAddressAndWaitsForExplicitSave() {
        String oldAddress = "https://old.example.com";
        String eventAddress = "https://event.example.com/congress";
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

    private static void pressEnter(AlertDialog dialog, EditText field) {
        assertTrue(dialog.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_ENTER)));
        assertSame(field, dialog.getCurrentFocus());
        assertTrue(dialog.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_ENTER)));
    }

    private static View viewWithText(View root, String text) {
        ArrayList<View> matches = new ArrayList<>();
        root.findViewsWithText(matches, text, View.FIND_VIEWS_WITH_TEXT);
        matches.removeIf(view -> !(view instanceof TextView) || !text.contentEquals(((TextView) view).getText()));
        assertEquals(1, matches.size());
        return matches.get(0);
    }
}
