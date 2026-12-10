package am.aarea.checkin;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputFilter;
import android.text.InputType;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;
import java.security.GeneralSecurityException;
import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class CheckInActivity extends Activity {
    private static final int INK = Color.rgb(24, 49, 58);
    private static final int TEAL = Color.rgb(0, 81, 110);
    private static final int MUTED = Color.rgb(76, 97, 101);
    private static final int CHECKED_IN = Color.rgb(22, 101, 52);
    private static final int ERROR = Color.rgb(180, 35, 24);
    private static final int WARNING = Color.rgb(141, 64, 12);
    private static final Pattern ARRIVAL_TIMESTAMP = Pattern.compile(
        "(\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2})(?:\\.\\d{1,9})?(Z|[+-]\\d{2}:\\d{2})");
    // Serialize station work even if Android recreates an activity during a network operation.
    private static final ExecutorService worker = Executors.newSingleThreadExecutor();
    private Station station;
    private EditText scan;
    private Button submit;
    private Button reprint;
    private Button settings;
    private TextView result;
    private TextView detail;
    private CheckInApi.Result lastCheckIn;
    private boolean busy;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        station = new Station(this);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        ScrollView page = new ScrollView(this);
        page.setBackgroundColor(Color.rgb(244, 248, 248));
        if (android.os.Build.VERSION.SDK_INT >= 35) {
            page.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets edges = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                return insets;
            });
        }
        LinearLayout body = column(20);
        page.addView(body);
        setContentView(page);
        LinearLayout brand = new LinearLayout(this);
        brand.setGravity(android.view.Gravity.CENTER_VERTICAL);
        ImageView mark = new ImageView(this);
        mark.setImageResource(R.drawable.association_mark);
        brand.addView(mark, new LinearLayout.LayoutParams(dp(28), dp(28)));
        TextView association = label("AAREA", 15, TEAL, true);
        association.setPadding(dp(8), 0, 0, 0);
        brand.addView(association);
        body.addView(brand);
        body.addView(label(BuildConfig.LAN_TEST ? "LAN test check-in" : "Event check-in", 34, INK, true));
        add(body, label("Scan an attendee’s QR pass with the PDA trigger.", 17, MUTED, false), 6);

        LinearLayout card = column(18);
        GradientDrawable panel = new GradientDrawable();
        panel.setColor(Color.WHITE);
        panel.setCornerRadius(dp(16));
        card.setBackground(panel);
        add(body, card, 24);
        TextView scanLabel = label("Attendee pass", 17, INK, true);
        card.addView(scanLabel);
        scan = field("", "Scan or enter pass", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        scan.setId(View.generateViewId());
        scanLabel.setLabelFor(scan.getId());
        scan.setFilters(new InputFilter[] {new InputFilter.LengthFilter(600)});
        scan.setImeOptions(EditorInfo.IME_ACTION_GO);
        scan.setOnEditorActionListener((view, action, event) -> {
            if (event != null && event.getKeyCode() == KeyEvent.KEYCODE_ENTER) {
                if (event.getAction() == KeyEvent.ACTION_DOWN) submitScan();
                return true;
            }
            if (action == EditorInfo.IME_ACTION_GO || action == EditorInfo.IME_ACTION_DONE || action == EditorInfo.IME_NULL) {
                submitScan();
                return true;
            }
            return false;
        });
        add(card, scan, 4);
        submit = button("Verify and check in", true);
        submit.setOnClickListener(v -> submitScan());
        add(card, submit, 10);

        result = label("", 23, INK, true);
        result.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        add(body, result, 24);
        detail = label("", 16, MUTED, false);
        detail.setTextIsSelectable(true);
        add(body, detail, 5);
        reprint = button("Print badge again", false);
        reprint.setOnClickListener(v -> confirmReprint());
        add(body, reprint, 12);
        settings = button("Station settings", false);
        settings.setOnClickListener(v -> editSettings());
        add(body, settings, 16);
        ready();
        Intent intent = getIntent();
        if (BuildConfig.LAN_TEST && Intent.ACTION_VIEW.equals(intent.getAction())) {
            Uri data = intent.getData();
            if (data != null && "aarea-lan".equals(data.getScheme()) && "station".equals(data.getEncodedAuthority())
                    && "/setup".equals(data.getEncodedPath())) {
                String address = data.getQueryParameter("address");
                String suggested = null;
                if (address != null) {
                    try {
                        suggested = Station.normalizeEventAddress(address);
                    } catch (IllegalArgumentException ignored) {
                        // Leave an invalid link for the operator to correct manually.
                    }
                }
                editSettings(suggested);
            }
        }
    }

    private void ready() {
        setStatus(station.configured() ? "Ready to scan" : "Set up this station",
            station.configured() ? "New check-ins print one badge automatically." : "Confirm the event address, scanner token and printer in Station settings.",
            INK, null);
    }

    private void submitScan() {
        if (busy) return;
        if (!station.configured()) {
            scan.setText("");
            editSettings();
            return;
        }
        String token = scan.getText().toString().trim();
        if (token.isEmpty()) return;
        scan.setText("");
        if (!token.startsWith("aarea1.")) {
            setStatus("Unrecognized pass", "Scan the QR code in the attendee’s approval email.", ERROR, null);
            return;
        }
        lock(true);
        setStatus("Verifying pass…", "", INK, null);
        Station.PrinterSettings printer = station.printerSettings();
        worker.execute(() -> {
            try {
                String key = station.accessKey();
                CheckInApi.Result checked = CheckInApi.check(station.origin(), key, token, station.requestFor(token));
                station.finishRequest();
                showCheckInResult(checked, printer);
            } catch (CheckInApi.Denied e) {
                finishWork("Pass declined", e.getMessage(), null);
            } catch (GeneralSecurityException e) {
                finishWork("Scanner token unavailable", "Scan or enter the token again in Station settings.", null);
            } catch (Exception e) {
                finishWork("Check-in unconfirmed", "Check the network and event address, then scan the same pass again.", null);
            }
        });
    }

    void showCheckInResult(CheckInApi.Result checked, Station.PrinterSettings printer) {
        if (checked.duplicate) {
            finishWork(withNotice("Already checked in", "No new badge"), checkInDetails(checked) + "\n\nUse Print badge again if a replacement is needed.", checked);
        } else {
            printBadge(checked, printer);
        }
    }

    private CharSequence withNotice(String status, String notice) {
        return new SpannableStringBuilder(status + " · ")
            .append(notice, new ForegroundColorSpan(WARNING), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
    }

    private void printBadge(CheckInApi.Result checked, Station.PrinterSettings printer) {
        try {
            BadgePrinter.send(getAssets(), printer.address(), printer.port(), checked.badge, printer.size());
            finishWork("Checked in · Badge sent", checkInDetails(checked), checked);
        } catch (Exception e) {
            finishWork(withNotice("Checked in", "Check printer"), checkInDetails(checked) + "\n\nCheck the label tray, printer address and Wi-Fi. If the badge is missing, tap Print badge again.", checked);
        }
    }

    static String checkInDetails(CheckInApi.Result checked) {
        CheckInApi.Badge badge = checked.badge;
        String person = badge.name + "\n" + badge.company + "\n" + badge.title;
        if (checked.checkedInAt == null) return person;
        Matcher timestamp = ARRIVAL_TIMESTAMP.matcher(checked.checkedInAt);
        if (!timestamp.matches()) return person;
        SimpleDateFormat iso = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssXXX", Locale.US);
        iso.setLenient(false);
        try {
            Date arrival = iso.parse(timestamp.group(1) + timestamp.group(2));
            SimpleDateFormat local = new SimpleDateFormat("d MMM yyyy, HH:mm:ss", Locale.US);
            local.setTimeZone(TimeZone.getTimeZone("Asia/Yerevan"));
            return person + "\n\nFirst check-in · " + local.format(arrival) + " (Yerevan)";
        } catch (ParseException invalidTime) {
            return person;
        }
    }

    private void confirmReprint() {
        CheckInApi.Result checked = lastCheckIn;
        if (busy || checked == null) return;
        new AlertDialog.Builder(this)
            .setTitle("Print another badge?")
            .setMessage(checkInDetails(checked))
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Print badge", (dialog, which) -> {
                lock(true);
                setStatus("Sending badge…", checkInDetails(checked), INK, null);
                Station.PrinterSettings printer = station.printerSettings();
                worker.execute(() -> printBadge(checked, printer));
            }).show();
    }

    private void finishWork(CharSequence title, String message, CheckInApi.Result checked) {
        runOnUiThread(() -> {
            if (isDestroyed() || isFinishing()) return;
            setStatus(title, message, checked == null ? ERROR : CHECKED_IN, checked);
            lock(false);
        });
    }

    private void lock(boolean locked) {
        busy = locked;
        scan.setEnabled(!locked);
        submit.setEnabled(!locked);
        reprint.setEnabled(!locked);
        settings.setEnabled(!locked);
        if (!locked) scan.requestFocus();
    }

    private void setStatus(CharSequence title, String message, int color, CheckInApi.Result checked) {
        result.setText(title);
        result.setTextColor(color);
        detail.setText(message);
        lastCheckIn = checked;
        reprint.setVisibility(checked == null ? View.GONE : View.VISIBLE);
    }

    private void editSettings() {
        editSettings(null);
    }

    private void editSettings(String suggestedAddress) {
        LinearLayout form = column(18);
        ScrollView scroll = new ScrollView(this);
        scroll.addView(form);
        String addressHint = BuildConfig.LAN_TEST ? "Mac’s router IP" : Station.CONGRESS_ADDRESS;
        EditText address = formField(form, "Event address", suggestedAddress == null ? station.addressForSettings() : suggestedAddress,
            addressHint, InputType.TYPE_CLASS_TEXT | (BuildConfig.LAN_TEST ? InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS : InputType.TYPE_TEXT_VARIATION_URI));
        if (BuildConfig.LAN_TEST) add(form, label("Scan Event address from the Mac or enter its router IP. The default port is 4175.", 14, MUTED, false), 2);
        EditText key = formField(form, "Scanner token", "", station.configured() ? "Leave blank to keep this event’s token" : "Scan or enter the token", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        if (android.os.Build.VERSION.SDK_INT >= 26) key.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        EditText ip = formField(form, "Printer IPv4 address", station.printer(), "192.168.1.50", InputType.TYPE_CLASS_PHONE);
        prepareSetupField(address, key);
        prepareSetupField(key, ip);
        EditText port = formField(form, "Printer TCP port", String.valueOf(station.port()), "9100", InputType.TYPE_CLASS_NUMBER);
        TextView sizeLabel = label("Label size", 14, INK, true);
        add(form, sizeLabel, 10);
        Spinner sizes = new Spinner(this);
        sizes.setId(View.generateViewId());
        sizeLabel.setLabelFor(sizes.getId());
        sizes.setMinimumHeight(dp(48));
        ArrayAdapter<LabelSize> options = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, LabelSize.values());
        options.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        sizes.setAdapter(options);
        sizes.setSelection(options.getPosition(station.labelSize()));
        form.addView(sizes);
        add(form, label("ZPL printer · 203 dpi", 14, MUTED, false), 6);
        TextView error = label("", 15, WARNING, false);
        error.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        add(form, error, 6);
        String settingsTitle = BuildConfig.LAN_TEST ? "Offline station settings" : "Station settings";
        AlertDialog dialog = new AlertDialog.Builder(this).setTitle(settingsTitle + " · " + BuildConfig.VERSION_NAME)
            .setView(scroll).setNegativeButton("Cancel", null).setPositiveButton("Save", null).create();
        dialog.setOnKeyListener((ignored, code, event) -> {
            if (code != KeyEvent.KEYCODE_ENTER && code != KeyEvent.KEYCODE_NUMPAD_ENTER) return false;
            View focused = dialog.getCurrentFocus();
            if (focused != address && focused != key) return false;
            // Consume both halves of the scanner suffix in the settings window.
            if (event.getAction() == KeyEvent.ACTION_UP && !event.isCanceled()) {
                (focused == address ? key : ip).requestFocus();
            }
            return true;
        });
        dialog.setOnShowListener(shown -> dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
            try {
                String previousOrigin = station.origin();
                station.save(address.getText().toString(), key.getText().toString(), ip.getText().toString(),
                    port.getText().toString(), (LabelSize) sizes.getSelectedItem());
                dialog.dismiss();
                if (lastCheckIn == null || !previousOrigin.equals(station.origin())) ready();
            } catch (IllegalArgumentException e) {
                error.setText(e.getMessage());
            } catch (Exception e) {
                error.setText("Could not save settings. Check device storage and try again.");
            }
        }));
        dialog.setOnDismissListener(d -> scan.requestFocus());
        dialog.show();
        if (suggestedAddress != null) {
            key.requestFocus();
        } else {
            address.requestFocus();
            address.selectAll();
        }
    }

    private void prepareSetupField(EditText input, EditText next) {
        input.setSelectAllOnFocus(true);
        input.setOnClickListener(view -> input.selectAll());
        input.setImeOptions(EditorInfo.IME_ACTION_NEXT);
        input.setNextFocusForwardId(next.getId());
    }

    private EditText formField(LinearLayout form, String title, String value, String hint, int type) {
        TextView label = label(title, 14, INK, true);
        add(form, label, 10);
        EditText input = field(value, hint, type);
        input.setId(View.generateViewId());
        label.setLabelFor(input.getId());
        form.addView(input);
        return input;
    }

    private EditText field(String value, String hint, int type) {
        EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setInputType(type);
        input.setSaveEnabled(false);
        input.setHint(hint);
        input.setText(value);
        input.setTextColor(INK);
        input.setTextSize(16);
        return input;
    }

    private Button button(String title, boolean primary) {
        Button button = new Button(this);
        button.setText(title);
        button.setTextSize(16);
        button.setAllCaps(false);
        button.setMinHeight(dp(48));
        button.setTextColor(primary ? Color.WHITE : TEAL);
        button.setBackgroundTintList(ColorStateList.valueOf(primary ? TEAL : Color.rgb(222, 237, 240)));
        return button;
    }

    private TextView label(String text, int size, int color, boolean bold) {
        TextView label = new TextView(this);
        label.setText(text);
        label.setTextSize(size);
        label.setTextColor(color);
        if (bold) label.setTypeface(Typeface.create("sans-serif", Typeface.BOLD));
        return label;
    }

    private LinearLayout column(int pad) {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setPadding(dp(pad), dp(pad), dp(pad), dp(pad));
        return layout;
    }

    private void add(LinearLayout parent, View child, int margin) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
        params.topMargin = dp(margin);
        parent.addView(child, params);
    }

    private int dp(int value) { return Math.round(getResources().getDisplayMetrics().density * value); }

}
