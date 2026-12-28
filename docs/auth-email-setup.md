# ClearPth Signup And Password Reset Email

The owner requested **sending authentication emails only**, not a paid receiving
mailbox. No new email API is needed in the app: Supabase Auth already sends the
signup/recovery messages. Configure its SMTP delivery instead.

## Suggested Setup: Resend SMTP

This is a prepared option, not an account, purchase, or DNS change already made.
The owner must create or choose the provider account and verify the domain.

1. Create a Resend account and add `auth.clearpth.io` as the sending domain.
   Using this subdomain keeps transactional sending separate from the website.
2. Add exactly the DKIM/SPF/return-path DNS records Resend supplies. Do not change
   the website's root A/CNAME records or replace existing receiving-mail MX records.
   Never add two SPF records at the same hostname; follow the provider's merge
   instructions if a record already exists. Wait for domain verification.
3. Create a sending API key in Resend. Store it securely; do not paste it into
   chat, a `NEXT_PUBLIC_`/`VITE_` variable, or a committed file.
4. In Supabase: **Authentication > Email > SMTP Settings** (under Notifications
   in the current dashboard), enable custom SMTP and enter:

   | Setting | Value |
   | --- | --- |
   | Sender name | ClearPth |
   | Sender address | `noreply@auth.clearpth.io` |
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
environment. No live email delivery has been configured or tested by these files.

Official references:
[Supabase custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp),
[Resend with Supabase SMTP](https://resend.com/docs/send-with-supabase-smtp).
