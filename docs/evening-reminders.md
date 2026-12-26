# Evening Check-In Reminders

ClearPth stays available at any time. Signed-in users can opt in under
**Settings > Reminders** to one check-in notification per device at **6 PM** in
that device's last reported local time zone. There are no morning reminders,
separate journal reminders, or changes to check-in limits.

## Activate Background Delivery

1. Apply `supabase/migrations/20261203_check_in_reminders.sql` in Supabase's SQL
   Editor. It adds only the opt-in device table and restricted functions; existing
   check-ins, journals, and account records are untouched.
2. Run `npx web-push generate-vapid-keys --json` locally. Generate keys only once.
   Keep the private key secret and reuse this pair across deployments.
3. Add the following server environment variables locally and in Vercel, then
   redeploy:

   ```text
   WEB_PUSH_PUBLIC_KEY=<publicKey from the generated pair>
   WEB_PUSH_PRIVATE_KEY=<privateKey from the generated pair>
   WEB_PUSH_SUBJECT=https://www.clearpth.io
   CHECK_IN_REMINDERS_CRON_SECRET=<a separate long random secret>
   SUPABASE_SECRET_KEY=<existing Supabase server key>
   ```

   An existing `SUPABASE_SERVICE_ROLE_KEY` works in place of `SUPABASE_SECRET_KEY`.
   Never prefix private variables with `NEXT_PUBLIC_`. Only the public VAPID key
   is returned to an authenticated browser.
4. In Supabase Vault, add `clearpth_check_in_reminders_cron_secret` with the same
   cron secret. Keep or add `clearpth_site_url` as `https://www.clearpth.io`.
5. Run `supabase/schedules/check_in_reminders.sql`. The named Supabase Cron job
   calls the authenticated delivery route every minute. Re-running this schedule
   updates the existing named job, rather than creating a second reminder stream.
6. Open the live site, sign in, and turn on **Settings > Reminders > Daily
   check-in**. Notification permission is requested only after this tap.

Until the keys and migration are ready, the switch stays off and Settings says
reminders are not available. No keys or live database changes are made by merely
running this app locally.

## iPhone

Use iOS 16.4 or newer. In Safari, choose **Share > Add to Home Screen**, launch
ClearPth from that icon, sign in, and enable the reminder there. A regular Safari
tab cannot opt in to iPhone Web Push. The manifest and existing emblem PNG exports
support this installation; the service worker caches no pages or private data.

## Scheduling And Privacy

- The server claims reminders from 18:00 until 19:00 local time, with a short
  retry lease and per-device/date delivery marker. Supabase/PostgreSQL time-zone
  rules handle DST. Devices update their time zone when the signed-in app opens.
- A completed check-in for the account suppresses the reminder. This respects the
  existing **4 AM** reflection-day boundary, so a 1 AM entry belongs to the previous
  evening. Changing goals does not create another reminder that evening.
- Claims use row locks and tokens. Duplicate visible notifications are collapsed
  by a stable date tag. As with any external push service, an accepted send followed
  by a database outage can be retried; exactly-once network delivery is not promised.
- Messages expire after an hour. Push delivery can be delayed or silenced by
  connectivity, Focus modes, battery settings, or the operating system. This is
  a gentle reminder, not an exact-time alarm.
- Text is generic: no scores, goals, journals, or chat content appear on the Lock
  Screen. A tap opens `/check-in` through the app's usual authentication flow.
- Disabling reminders removes the account's device row and unsubscribes the browser.
  Signing out also attempts both. Browser unsubscribe works even if the server is
  unreachable; expired endpoints are removed after a 404/410 delivery response.
  Another account on the device must opt in separately.
- The MVP claims up to 100 devices per scheduler run. Monitor cron request history
  and delivery failures before increasing usage significantly. No external paid
  notification service is introduced.

## Verification

Automated tests use synthetic subscriptions and fake delivery services; they do
not send notifications to users. See `tests/check-in-reminders.test.mjs` for
validation, authenticated routes, delivery, permission, device ownership, and
service-worker behavior. For an end-to-end check, use a dedicated test account
after configuring the live scheduler, grant permission, close the app before
6 PM, and verify that tapping the notification opens Check In. Repeat after a
completed check-in and after sign-out to confirm suppression.

The implementation was also checked against an isolated PostgreSQL-compatible
engine for repeatable migration, RLS, cross-account ownership, local scheduling,
retry leases, duplicate prevention, the 4 AM boundary, and DST. No production
records were used. Mobile browser checks covered 320, 390, 768, and 1440-pixel
layouts with mocked notification services. A physical iPhone notification has
not been verified. The existing dependency audit reports 20 advisories in older
app/tooling dependencies; the newly added notification packages introduce no
additional audited package findings. Those unrelated upgrades remain separate.

Official platform references:
[WebKit's iPhone Web Push requirements](https://webkit.org/blog/13878/),
[web-push configuration](https://github.com/web-push-libs/web-push).
