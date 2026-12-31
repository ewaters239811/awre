# ClearPth: One-Day Mac Handoff

Do the account/dashboard steps from Windows first. A borrowed Mac is useful for
native verification, not a prerequisite for every future release.

## Before The Mac

- [ ] Finish the pending Apple Developer enrollment and have a trusted two-factor
      device available. Signing and TestFlight remain blocked until enrollment is active.
- [ ] Confirm proposed app ID `io.clearpth.app` belongs to you and create the
      matching App Store Connect app record. Record the Team ID and numeric app ID.
- [x] Connect `codex/ios-preparation` to Codemagic as **ClearPth iOS**, through the
      public repository's HTTPS URL. Both manual workflows are recognized.
- [x] Verify the connected unsigned cloud compile: Build #3 on `3e56578` passed
      in 3m 14s, including the API connection checks. The downloaded simulator
      `.app` contains the correct preview API configuration. Launch and iPhone
      tests remain pending. See `docs/codemagic-setup.md` for the build link.
- [ ] Add an Apple API integration named `clearpth-apple`, its `.p8`, Key ID, and
      Issuer ID, plus App Store distribution signing resources for this bundle ID.
- [ ] Finish the `clearpth-mobile` environment group listed in `mobile/README.md`.
      The public Supabase URL/key and `MOBILE_RELEASE_READY=false` are saved.
      The API preview origin is also saved; actual Apple IDs and the approved
      privacy URL remain pending.
- [x] Make an approved Vercel preview gateway accessible to the test app. Keep
      production `main`, existing account tables, and the live Site URL unchanged.
      The API-only preview's single-domain exception is active. Public health,
      CORS, unsigned/invalid-session rejection, and blocked-page checks pass.
- [x] Complete a signed-in synthetic guidance test against that preview. One
      request returned HTTP 200 with generated guidance and three follow-ups.
      The temporary extra loopback origin was removed and the local test session
      signed out. Installed-app service testing remains pending.
- [ ] Add the exact mobile Supabase redirect URLs listed in `mobile/README.md`.
- [x] Configure auth email sending using `docs/auth-email-setup.md`. The owner
      confirmed the live website's reset-email, password-change, and sign-in test.
      Native recovery still needs an installed-app test.

See [Codemagic Setup](codemagic-setup.md) for dashboard links, build status, and
the remaining Windows setup. Always check the branch in the build dialog; do not
run the production `main` branch, which does not contain the mobile workflow.

## On The Mac

Clone the approved mobile branch, not an old ZIP. Select Node 22.22.0 and Xcode
26.2, or deliberately update the pinned local/cloud pair to a compatible version.

```sh
npm ci
cd mobile
npm ci
# Create ignored .env.local with the approved PUBLIC mobile settings.
npm run check
npm test
npm run build
npm run bundle:check
npx cap sync ios
npm run preflight
npx cap open ios
```

- [ ] Let Swift Package Manager resolve the pinned Capacitor packages. Preserve
      the generated Package.resolved file after a successful native resolution.
- [ ] Select your Apple Team in Signing & Capabilities. Keep scheme `App` shared.
- [ ] Build on the simulator, then on the iPhone if this is a local physical Mac.
      A remote rental cannot directly use your Windows USB-connected phone.
- [ ] Test account recovery, saved data, keyboard, light/dark mode, Stillness
      playback/locking/interruptions, and permissions. Record failures accurately.
- [ ] Rerun Codemagic's manual `ios-simulator` workflow after any Mac-day project
      changes. The Windows-prepared baseline already compiles in the cloud.
- [ ] After acceptance and service setup, run manual `ios-testflight`, then install
      that **cloud-produced** build through TestFlight on your iPhone.
- [ ] Confirm a second cloud build works without relying on this Mac's keychain.

## Before Returning The Mac

- [ ] Push the intended native project/settings changes and dependency lockfiles
      to the mobile branch, not production main.
- [ ] Keep signing backups in an encrypted owner-accessible vault, not GitHub.
- [ ] If manual signing was used, retain the certificate **and private key** as
      a protected `.p12`, its password, and the corresponding provisioning profile.
- [ ] Retain the Apple `.p8` backup; it can only be downloaded once when created.
- [ ] Remove your Apple/GitHub/provider sessions and private signing material from
      the borrowed Mac after verifying backups. Do not revoke working cloud keys.

Public App Store release remains separate: account deletion, approved privacy
documentation/AI consent, store metadata/screenshots, SDK privacy declarations,
export-compliance answers, reviewer access, device acceptance, and owner approval
must be complete. The prepared workflows do not auto-submit to App Review.

If enrollment or signing is not ready that day, an unsigned simulator build is
still useful. Finish signing from Windows using Codemagic later; do not rush a
broken public release solely because the Mac must be returned.
