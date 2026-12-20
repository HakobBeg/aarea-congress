# AAREA Conference & Realtors’ Mega Party

This project handles registration, organizer approval and door check-in for the December 22, 2026 event at Dvin Stage in Yerevan. The public registration form supports Armenian and English. The organizer desk is at `/admin/`. The Android PDA sends stickers directly to the printer on the venue network.

For the AAREA website installation at `/congress/`, see the [self-hosting guide](deploy/README.md).
It includes the production Node service, dedicated event database, Caddy routing,
existing AAREA SMTP configuration and scanner address setup. Root hosting and
Resend remain supported.

## Try it locally

Use Node.js 24 and run these commands from the Massive.am workspace.

```sh
cd rsvp
npm ci
npm run dev
```

Open [registration](http://127.0.0.1:4173/) or the [organizer desk](http://127.0.0.1:4173/admin/). The first run creates a private `.local/credentials.json` in this project. Use its `ADMIN_PASSWORD` to sign in. Local registrations are stored in `.local/rsvp.sqlite`.

1. Register as a member or a guest. Guests must name their inviter. Each new registration triggers a receipt. A repeated submission with the same email retains the first registration and its decision.
2. In the organizer desk, review the attendee’s details and choose **Approve & send QR** or **Decline**. Both decisions trigger an email to the applicant.
3. Open **Email templates** to inspect the four bilingual designs with a sample recipient. With the default local settings, each message is marked **local preview**. Use **View QR preview** on an approved row to test its personal pass. With a verified sender configured, **sent** means the mail provider accepted the message. **Email needs attention** filters the list to messages that staff can retry.
4. At the event, a provisioned PDA scans the pass, records the arrival and sends the name, company and title to its configured printer. Refresh the guest list to see **Checked in** in green with the first check-in date and time in Yerevan. **Not checked in** appears in red. Repeat scans and badge reprints preserve the original arrival time.

## Attendance analytics

In the organizer desk, choose **Download all attendance (CSV)** for a fresh export of the full guest list, including guests who have yet to arrive. Each row includes the attendee ID, name, company, title, membership type, registration decision and attendance status. Use `checked_in_at_yerevan` to group arrivals by local date or hour. The `checked_in_at_utc` column represents the same instant in UTC. Both include seconds and milliseconds.

The server records the first successful check-in across all PDAs. Guests who have yet to check in have empty time columns. If a historical check-in contains an unreadable timestamp, its attendance status remains checked in and its time is left blank.

## Attendee emails and calendar entries

Emails are available in Armenian and English as HTML and plain text. After a successful registration, the confirmation page displays the same bilingual receipt card as the first email. All four emails can be viewed in the [sample gallery](http://127.0.0.1:4173/admin/emails/).

| Email | Trigger | What the attendee receives |
| --- | --- | --- |
| Registration received | First registration for that email | A thank-you message explaining that the QR pass will follow at the same email address |
| Approval | Organizer approves | Personal QR pass, check-in instructions and confirmed calendar entry |
| Registration declined | Organizer declines | Decision and event details for reference |
| Reminder | Organizer selects **Send reminder** or **Send reminders** | The same personal QR pass, event schedule and confirmed calendar entry |

**Send reminders** covers all approved guests who have yet to check in and have no previous reminder. It shows the recipient count before sending. Keep the desk open while it runs. You can stop after the current email and resume with the remaining recipients. Individual delivery failures can be retried from the guest row. The server checks eligibility before sending and closes reminders when the event begins.

Calendar-enabled messages include a Google Calendar link and a downloadable `.ics` attachment for Apple Calendar, Outlook and other calendar apps. The tentative hold and approved `.ics` entry share an event identifier. The calendar contains public event details only. The endpoint `/api/calendar?lang=hy` serves the Armenian version, and `lang=en` serves English. Use `tentative=1` for a pending hold.

## Set the event details

The registration page, emails and calendar use [event.json](public/event.json). The reception starts at 19:00 Yerevan time and the formal program starts at 20:00. The venue is Dvin Stage, 40 Paronyan Street, Yerevan. The published venue fields include the Armenian and English address and both map links. Set `venueConfirmed` to true to display them. Edit the English and Armenian descriptions and agenda together when the program changes. For a date or venue change, update the event facts and `calendarUpdatedAt`, increment `calendarRevision`, and keep the same `calendarUid`. Outstanding decision emails and reminders use the revised schedule when retried. Previously delivered messages are not resent automatically.

This application serves one event per database. Use a separate database for a future event so that registrations, approvals and passes remain scoped to their event.

## Deploy the web app on Vercel

1. Import the project with **Root Directory** set to `rsvp` when uploading the whole workspace, or deploy from inside this folder. Select the **Other** preset. The included [Vercel configuration](vercel.json) serves `public/` and the Node functions in `api/`. The Android project builds separately.
2. Provision a PostgreSQL database for this event. Use its pooled TLS connection URL. The database user needs permission to create the registration, email delivery and request limit tables at startup.
3. Add the following server-side environment variables to the applicable Vercel environment. Use a separate database, organizer password and scanner key for preview deployments if you enable them.

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection URL for this event |
| `RESEND_API_KEY` | Resend send-email API key |
| `EMAIL_FROM` | Sender address on your verified Resend domain |
| `PUBLIC_EVENT_URL` | Optional public HTTPS origin, used for calendar download links. Defaults to the deployment URL supplied by Vercel. |
| `ADMIN_PASSWORD` | Organizer desk password, at least 12 characters |
| `SCANNER_TOKEN` | Distinct, random PDA credential, at least 24 characters |
| `SESSION_SECRET` | Random session-signing secret, at least 32 characters |

4. Deploy the registration service at the event address. For this conference, set the PDA’s **Event address** to `https://aarea.am/congress`. The PDA sends check-ins to `https://aarea.am/congress/api/check-in`. Approve a test registration at an inbox you control, scan its emailed QR on the venue network and check the label for sizing and legibility. A second scan should show **Already checked in**.

[Vercel static build settings](https://vercel.com/docs/builds/configure-a-build) · [Resend domain verification](https://resend.com/docs/dashboard/domains/introduction)

## Configure a PDA

To rehearse with a printer and a router that has no internet, use the [offline scanner test](android/README.md#test-on-a-router-without-internet). The Mac hosts the test API and QR sheet, and the sample guests appear in the local organizer desk.

In **Station settings**, scan the event’s HTTPS address and scanner token from the Mac setup sheet. Enter this desk’s printer IPv4 address and port, and choose **40 × 30 mm** or **75 × 47 mm** for the labels loaded. The app supports Android 7+, a QR reader sending keystrokes followed by Enter, and a 203 dpi ZPL printer over raw TCP (default port 9100). The PDA needs connectivity to the event service to verify passes and local network access to its printer. See the [Android installation and operator guide](android/README.md) for the setup sheet, APK build, scanner profile and print recovery.

## Verification

Run `npm test` in this folder to exercise the four email triggers, retry behavior and legacy approvals, calendar downloads, QR image decoding, scanner authentication and simultaneous check-ins. Supply `RSVP_TEST_DATABASE_URL` pointing to a disposable PostgreSQL database to exercise the PostgreSQL adapter as well.
