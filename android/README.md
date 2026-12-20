# AAREA Check-in for Android

The door app verifies an emailed RSVP pass, checks in the approved attendee and sends a badge with their name, company and title to the station’s printer.

## Install and configure

Version 1.5 updates the distributed 1.1–1.4 test APKs in place. Open **Station settings** and check that **Event address** shows `https://aarea.am/congress`. If a station previously saved only `https://aarea.am`, scan the conference token and tap **Save** to confirm the corrected address. Previously configured stations keep their printer settings. For the original 1.0 test APK, which used a different signing key, record the event URL, printer IP and port and have the scanner token available before removing it and installing the current version.

1. Build the debug APK from this folder using `./gradlew assembleDebug` with an Android SDK containing API 35 and Build Tools 35.0.0, plus JDK 17. Android Studio can also build the Gradle project. The APK is at `app/build/outputs/apk/debug/app-debug.apk`. For a managed rollout, sign the release build with your organization’s Android signing key.
2. Install the APK on an Android 7.0 or newer PDA. Configure the hardware scanner to output QR contents as **keystrokes**, with an **Enter key event** appended. For Zebra DataWedge, associate the profile with the package `am.aarea.checkin`, enable Barcode Input and Keystroke Output, then enable **Send ENTER key** under Basic Data Formatting. [Zebra scanner guide](https://techdocs.zebra.com/datawedge/latest/guide/output/keystroke/)
3. Connect the PDA to a network that can reach both the event website and the printer. Open **Station settings**. Focus **Event address** and scan its QR, then focus **Scanner token** and scan the second QR. A scanner configured to send Enter advances the focus automatically. Both fields also accept manual entry. Include the event path when the check-in service is mounted under one. For example, an address ending in `/congress` sends check-ins to `/congress/api/check-in`. Enter this station’s printer IPv4 address and raw TCP port (usually 9100). The station stores the token encrypted using Android Keystore.
4. Load the labels in a **203 dpi ZPL-compatible network printer**. In **Station settings → Label size**, select the stock loaded at that desk and tap **Save**. The first measurement is the width across the printhead. The second is the length along the feed.

   | Label size | Printed graphic |
   | --- | --- |
   | 40 × 30 mm (default for a new station) | 320 × 240 dots |
   | 75 × 47 mm | 600 × 376 dots |

   The app includes Noto Sans Armenian and rasterizes the attendee’s name, company and job title on the PDA. First prints and reprints use the station’s selected size. [Zebra graphic field specification](https://docs.zebra.com/us/en/printers/software/zpl-pg/c-zpl-gf.html)

## Display the setup codes on a Mac

After building the APK and installing the repository’s npm dependencies, run these commands from the repository root in zsh. Enter the token at the hidden prompt. The Wi-Fi address in this example comes from the Mac’s `en0` interface.

```zsh
read -rs 'station_token?Scanner token: '
echo
print -rn -- "$station_token" | node android/share-setup.mjs --host "$(ipconfig getifaddr en0)" --event 'https://aarea.am/congress'
unset station_token
```

Open the setup sheet address printed in the terminal on that Mac. It shows the APK download, event address and scanner token as three separate QR codes. Other devices on the Wi-Fi can download the APK. The server holds the QR images in memory and closes after two hours. Press Control-C to close it sooner.

## Test on a router without internet

Connect the Mac, PDA and printer to the same router. The printer can use Ethernet. Keep the Mac awake. The Mac needs Node 24+ and the repository’s npm dependencies installed. Build the separate test app once with `./gradlew assembleLanTest` in the Android folder, using the Android toolchain above. Once the dependencies and APK are on the Mac, test sessions work offline.

1. From the repository root run `npm run lan-test`. Open **http://127.0.0.1:4175/** on the Mac. After moving from a hotspot to the router, refresh this page. If the Mac has two connections, choose the IP on the printer’s network.
2. Scan **Set up this PDA** with the PDA camera, or enter the displayed setup address in its browser. Download and install **AAREA LAN Test**. Return to that page on the PDA and tap **Open offline station settings** to fill in the Mac’s address. For a scanner with a per-app keyboard profile, associate keystroke output and Enter with package `am.aarea.checkin.lantest`.
3. In **Offline station settings**, scan **Test scanner token** from the Mac. For manual event address entry, scan **Event address** or type the Mac’s private IP (port 4175 is the default). Enter the printer’s IP and TCP port (usually 9100), choose the label size, then tap **Save**. If the PDA reports that Wi-Fi has no internet, choose to stay connected.
4. In **Attendee pass**, scan a sample guest from the Mac. The first scan checks in the guest and sends the sticker. Scanning the same code on another PDA shows the original arrival and suppresses an extra print. **Invalid pass** produces a red decline. Refresh the QR sheet or open the [local organizer desk](http://127.0.0.1:4173/admin/) with `npm run dev` running to see the result.

All scanners in the rehearsal use the same test token. The test service admits only the sample passes issued for that batch and stores arrivals in the Mac’s local SQLite database. Restarts keep the test token, passes and timestamps. To get fresh first-scan examples, stop the test server and run `npm run lan-test -- --batch 2` (use a new batch number for later sets). For real guests, open the regular **AAREA Check-in** app with the hosted event address and its live scanner token.

## At the door

Focus the **Attendee pass** field and squeeze the PDA trigger. An operator can also paste the QR contents and tap **Verify and check in**. Green confirms a recorded arrival. The screen shows the server’s original check-in time in Yerevan, including on repeat scans. Red means the scan was declined or the scanner could not confirm the check-in.

- **Checked in · Badge sent** means the server checked the person in and the PDA sent the label to the printer. Raw TCP provides no paper-out or physical print confirmation.
- **Already checked in · No new badge** identifies a repeat scan. Use **Print badge again** when a replacement is needed.
- **Checked in · Check printer** keeps the check-in recorded. Check the output tray, stock, printer address and Wi-Fi. Correct the printer in Settings and tap **Print badge again** if the label is missing.
- **Check-in unconfirmed** means the server response was unavailable. Scan the same pass again. Its pending request ID survives an app restart. A different PDA sees an existing check-in as a duplicate.
- **Pass declined** shows an invalid pass or station credential error. The message identifies which one to check.

Use an approved test registration on the venue network to verify the actual PDA, printer language, label size, character coverage and feed alignment before admitting attendees.
