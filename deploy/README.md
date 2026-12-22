# AAREA congress hosting

This checkout includes areg06/aarea through commit `1d310d0` (December 22, 2026).
It retains the upstream registration, organizer review, email and QR check-in workflows.
The self-hosted entry point serves those pages and APIs under `/congress`.

## Addresses

- Registration: https://aarea.am/congress/
- Organizer desk: https://aarea.am/congress/admin/
- Email previews: https://aarea.am/congress/admin/emails/
- Scanner API: https://aarea.am/congress/api/check-in
- Health: https://aarea.am/congress/healthz

The organizer desk retains its own event password. It does not use the AAREA CMS login.
Add `/congress` through the existing AAREA navigation editor when the service is live.

## Local development

Use Node.js 24 and install the dependencies using the existing package-lock.json:

```sh
npm ci
BASE_PATH=/congress npm run dev
```

Open http://127.0.0.1:4173/congress/. Local development uses `.local/rsvp.sqlite` and
generates separate development credentials in `.local/credentials.json`. Leave the
mail settings empty to use email previews without sending messages.

For a combined local preview, start the AAREA frontend normally in the neighboring
`aarea-frontend` checkout. Its development proxy forwards `/congress` to port 4173.
Do not set PUBLIC_EVENT_URL to production while testing on a local HTTP origin.

## Production configuration

Place this checkout at `/home/aarea/aarea-congress`. Copy `.env.example` to
`.env.local` with mode 600, and provide these event-specific values:

- `CONGRESS_POSTGRES_PASSWORD`: random hexadecimal database password, for example from `openssl rand -hex 24`.
- `ADMIN_PASSWORD`: event organizer password, at least 12 characters.
- `SCANNER_TOKEN`: separate scanner credential, at least 24 characters.
- `SESSION_SECRET`: random secret, at least 32 characters.
- `MAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and
  `SMTP_FROM`: use the same current SMTP configuration as AAREA. Store only these
  mail values in the congress environment; do not copy the main app's other secrets.

To switch providers later, set `MAIL_TRANSPORT=resend`, `RESEND_API_KEY` and
`EMAIL_FROM`, then recreate the congress service. SMTP and Resend use the same
templates, QR attachments, calendar files and stored email retry records.
An SMTP acceptance means that the sender's mail server accepted the message;
inbox delivery still depends on that mail service. SMTP does not provide Resend's
idempotency guarantee after an ambiguous network timeout; per-message database
leases prevent concurrent sends, and retries use the same Message-ID.

`compose.yaml` sets the production URL, base path, database connection and proxy
mode. It provisions a separate PostgreSQL database and persistent Docker volume
for this event. The primary AAREA database is not used by the congress service.
If registrations already exist in another deployment, migrate that event database
instead of starting with an empty one; preserve pass tokens and email records.

The service joins the existing `aarea_default` Docker network so Caddy can resolve
`congress:4173`. Override `AAREA_DOCKER_NETWORK` if the live network has another name.
The service and database have no publicly mapped ports.

For the existing AAREA server, `bash deploy/deploy.sh` creates the private
environment using only the backend's SMTP values, generates independent event
credentials, starts the containers and validates/reloads the congress route.
The first run saves organizer/scanner access in `.local/production-access.txt`.
Later runs preserve the existing environment and database password.

```sh
cd /home/aarea/aarea-congress
docker compose --env-file .env.local config --quiet
docker compose --env-file .env.local up -d --build --wait
```

Use the supplied `deploy/Caddyfile` as a reviewed routing update to the current
`/home/aarea/Caddyfile`. It routes `/congress` and `/congress/*` before the Angular
SPA fallback. Keep the prefix on forwarded requests; do not use `handle_path`.
Preserve any server changes made after this file was prepared.

The live Caddyfile is mounted into its container. Update that file in place after
making a backup, validate it and then reload it:

```sh
docker exec aarea-caddy-1 caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
docker exec aarea-caddy-1 caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
```

Confirm that `/`, `/members`, `/congress/`, `/congress/admin/` and both existing
subdomains still load. Test one registration using an inbox you control, approve
it, check its emailed QR and scan it twice. Normal local tests stub all email delivery.

## Scanner

Authorized scanners use `GET /congress/api/check-in` to download approved guests
and pass hashes. A scanner can include the original UTC `scannedAt` time and a
unique `requestId` when it uploads an offline scan by POST. A repeated request
preserves the first accepted arrival. Older scanners can continue to use POST
without a scan time.

The Android station settings now accept an HTTPS URL with a path. Build the updated
APK and set its event address to `https://aarea.am/congress` with the event's scanner
credential. The upstream APK only accepts origins and needs this update for subpath hosting.

## Updates and rollback

The congress service is deployed separately from the public Angular frontend. Pull
the reviewed congress changes and rerun Docker Compose to update it. Existing
registrations remain in `congress_pgdata`. Do not use `docker compose down -v`.

To disable congress, remove its Caddy matcher/handle and reload the validated
configuration, then stop the congress service. Keep the database volume for recovery.
