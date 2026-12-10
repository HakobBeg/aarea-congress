# AAREA Check-in for Android

The door app verifies an emailed RSVP pass, checks in the approved attendee and sends a badge with their name, company and title to the station’s printer.

## Install and configure

Version 1.2 updates the distributed 1.1 test APK in place. A configured 1.1 station keeps its 75 × 47 mm label setting until you choose another size. For the original 1.0 test APK, which used a different signing key, record the event URL, printer IP and port and have the scanner key available before removing it and installing the current version.

1. Build the debug APK from this folder using `./gradlew assembleDebug` with an Android SDK containing API 35 and Build Tools 35.0.0, plus JDK 17. Android Studio can also build the Gradle project. The APK is at `app/build/outputs/apk/debug/app-debug.apk`. For a managed rollout, sign the release build with your organization’s Android signing key.
2. Install the APK on an Android 7.0 or newer PDA. Configure the hardware scanner to output QR contents as **keystrokes**, with an **Enter key event** appended. For Zebra DataWedge, associate the profile with the package `am.aarea.checkin`, enable Barcode Input and Keystroke Output, then enable **Send ENTER key** under Basic Data Formatting. [Zebra scanner guide](https://techdocs.zebra.com/datawedge/latest/guide/output/keystroke/)
3. Connect the PDA to a network that can reach both the event website and the printer. In **Station settings**, enter the event’s HTTPS origin, its scanner access key, the printer’s IPv4 address and the raw TCP port (usually 9100). The station stores the access key encrypted using Android Keystore.
4. Load the labels in a **203 dpi ZPL-compatible network printer**. In **Station settings → Label size**, select the stock loaded at that desk and tap **Save**. The first measurement is the width across the printhead. The second is the length along the feed.

   | Label size | Printed graphic |
   | --- | --- |
   | 40 × 30 mm (default for a new station) | 320 × 240 dots |
   | 75 × 47 mm | 600 × 376 dots |

   The app includes Noto Sans Armenian and rasterizes the attendee’s name, company and job title on the PDA. First prints and reprints use the station’s selected size. [Zebra graphic field specification](https://docs.zebra.com/us/en/printers/software/zpl-pg/c-zpl-gf.html)

## At the door

Focus the **Attendee pass** field and squeeze the PDA trigger. An operator can also paste the QR contents and tap **Verify and check in**.

- **Checked in · Badge sent** means the server checked the person in and the PDA sent the label to the printer. Raw TCP provides no paper-out or physical print confirmation.
- **Already checked in** shows the attendee’s badge information without automatically printing a second copy. Use **Print badge again** when a replacement is needed.
- **Checked in · Check printer** keeps the check-in recorded. Check the output tray, stock, printer address and Wi-Fi. Correct the printer in Settings and tap **Print badge again** if the label is missing.
- **Check-in unconfirmed** means the server response was unavailable. Scan the same pass again. Its pending request ID survives an app restart. A different PDA sees an existing check-in as a duplicate.
- **Pass declined** shows an invalid pass or station credential error. The message identifies which one to check.

Use an approved test registration on the venue network to verify the actual PDA, printer language, label size, character coverage and feed alignment before admitting attendees.
