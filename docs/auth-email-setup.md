# ClearPth Signup And Password Reset Email

The owner requested **sending authentication emails only**, not a paid receiving
mailbox. No new email API is needed in the app: Supabase Auth sends the
signup/recovery messages through the configured SMTP provider.

## Current Status

- Resend shows the existing `clearpth.io` sending domain as **Verified**.
- Vercel has the provider-supplied DKIM TXT record at `resend._domainkey`,
  SPF TXT record at `send`, and bounce-handling MX record at `send` (priority 10).
  Website DNS records were not edited.
- The key named `ClearPth Supabase Auth` has **Sending access** limited to
  `clearpth.io`. Its value is stored in Supabase, not in this project.
- Supabase custom SMTP is enabled with the connection details below. The saved
  settings and hidden stored-password state were verified after a page reload.
- The Site URL remains `https://www.clearpth.io`. Exact `www` redirect URLs for
  `/reset-password`, `/auth/callback`, and `/auth/confirm` were added alongside
  the existing apex-domain and localhost redirects.
- The existing reset template still uses `{{ .ConfirmationURL }}`. Signup and
  email-confirmation preferences were not changed.
- **Password reset tested:** one owner-authorized reset email was requested
  through the live website, and Resend reported it as Delivered. The owner then
  confirmed that resetting the password and signing in with the new password worked.
- Native iOS recovery and signup-confirmation delivery have not been tested.

## Configuration Reference

These steps describe the configured service, not additional changes to perform.

1. Use the existing Resend account and verified `clearpth.io` sending domain.
   A dedicated sending subdomain can be introduced later with separate verification;
   `auth.clearpth.io` is not the currently configured sending domain.
2. Add exactly the DKIM/SPF/return-path DNS records Resend supplies. Do not change
   the website's root A/CNAME records or replace existing receiving-mail MX records.
   Never add two SPF records at the same hostname; follow the provider's merge
   instructions if a record already exists. Wait for domain verification.
3. Use a dedicated sending-only API key restricted to `clearpth.io`. Store it
   securely; do not paste it into chat, a `NEXT_PUBLIC_`/`VITE_` variable, or a
   committed file. Creating or replacing a key requires owner approval.
4. In Supabase: **Authentication > Email > SMTP Settings** (under Notifications
   in the current dashboard), enable custom SMTP and enter:

   | Setting | Value |
   | --- | --- |
   | Sender name | ClearPth |
   | Sender address | `noreply@clearpth.io` |
   | Host | `smtp.resend.com` |
   | Port | `465` |
   | Username | `resend` |
   | Password | The Resend sending API key |

5. Preserve the existing email confirmation toggle. SMTP delivery does not
   require changing signup from immediate sign-in to mandatory confirmation.
6. Keep the Supabase Site URL on the working live ClearPth origin, not localhost
   or the app's custom URL scheme. Keep existing web redirects and add the mobile
   redirects listed in `mobile/README.md` when the mobile build is ready to test.
7. Preserve the working recovery template's Supabase confirmation link rather
   than replacing it with a plain Home or Sign In URL. Delivery and redirect
   handling are separate requirements: SMTP alone cannot fix an incorrect link.

Do not buy Google Workspace/Microsoft 365 merely to send these messages. A
verified sender is not a receiving mailbox. Reply handling can be added later
if support email is needed. Users can register with Gmail, iCloud, Outlook,
Yahoo, or other valid email providers; no app mailbox whitelist is needed.

## Owner-Controlled Test

- Use dedicated test accounts and addresses you control, not existing users.
- Request one password reset from the website, confirm delivery, open the form,
  set a new password, sign out, and verify the new password signs in.
- Repeat from the installed mobile app on the same iPhone, with cold and warm
  app startup. Its PKCE verifier stays on that device.
- If signup confirmation is intentionally enabled later, test that path too.
- Check Supabase Auth logs and Resend delivery/bounce logs. Successful SMTP
  acceptance does not guarantee Inbox placement; check spam and provider limits.
- Check both providers' current sending limits and billing before inviting users.

The SMTP password belongs in Supabase's dashboard, not the website or mobile app
environment. Provider configuration was performed through the dashboards; these
notes contain no credential value. The live website's password-reset flow passed
the owner-controlled test; the new password was entered by the owner, not the agent.
This does not claim verification of native recovery or every recipient's mailbox.

Official references:
[Supabase custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp),
[Resend with Supabase SMTP](https://resend.com/docs/send-with-supabase-smtp).
