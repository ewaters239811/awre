# ClearPth Codemagic Setup

## Configured

- Application: **ClearPth iOS**, in the owner's personal Codemagic account.
- Repository: `https://github.com/ewaters239811/awre.git`, connected as a public
  HTTPS repository. No private GitHub repository permission was needed for this connection.
- Mobile branch: `codex/ios-preparation`. Production `main` remains separate.
- Workflows: `ios-simulator` and `ios-testflight`, defined in root `codemagic.yaml`.
  Neither has automatic triggers. Public App Review submission is disabled.
- The connected simulator workflow now requires all three valid public client
  settings and runs `npm run api:check` before bundling. It checks health, CORS,
  and rejection behavior without sending personal content or calling a paid AI
  provider. Build #3 passed these checks with the saved connection settings.
  Recheck the live allowance before every future owner-authorized run.
- Application environment group: `clearpth-mobile`, with the existing public
  Supabase URL and publishable key, the mobile preview `VITE_API_ORIGIN`, and
  `MOBILE_RELEASE_READY=false`. The owner-approved API preview exception is active,
  and public reachability/authentication-rejection checks plus a signed-in
  synthetic AI guidance test pass; see
  [Mobile API Preview](mobile-api-setup.md).
- No OpenAI, SMTP, Supabase service-role, or Apple private key was copied into
  application environment variables. The two public Supabase values are also
  marked secret in Codemagic to avoid unnecessary build-log output.
- Billing showed 250 unused free Mac mini M2 minutes at setup. Pay-as-you-go was
  not enabled and no paid plan was selected. Recheck the live allowance before
  future builds; this is not an unlimited free-build guarantee.

[Application settings](https://codemagic.io/app/6b3334598dc70bacebe04ed3/settings)

## First Simulator Build

The owner approved one unsigned simulator build with a 60-minute workflow limit.
Build #1 was started from commit `cc7809d` of the mobile branch, using Node 22.22.0
and Xcode 26.2 on Mac mini M2. It failed after 2m 14s before Xcode ran: the root
test command passed a directory to Node 22, which expects explicit test files or
glob patterns. Dependency installation completed. Native compilation is not yet
verified by this build.

The correction was verified locally with the pinned Node 22.22.0 runtime:
169 web tests and eight mobile tests pass, as do mobile TypeScript, the Vite
production bundle, bundle boundary checks, and Capacitor iOS sync. These are
not a substitute for completing the cloud Xcode compile.

[Build #1](https://codemagic.io/app/6b3334598dc70bacebe04ed3/build/6b333623ddf4d4e19cd328bc)

This initial commit does not import the application environment group into the
simulator workflow. It checks compilation without connecting a user's account.
The prepared workflow update imports `clearpth-mobile` into future simulator
builds and uses quoted test-file globs for Node 22 compatibility. The API origin
must still be configured before testing personalized guidance. Any additional
cloud run after this failed attempt requires owner approval.

An unsigned simulator `.app` cannot be installed on an iPhone. A successful
compile is not a device test, a signed archive, TestFlight installation, or App
Store approval. No TestFlight workflow was started during this setup.

## Successful Simulator Retry

The owner approved one retry. Build #2 used corrected commit `4f99764` on
`codex/ios-preparation` and finished successfully in **9m 33s**, with Node 22.22.0
and Xcode 26.2 on Mac mini M2. No duplicate retry was started.

- Shared tests, mobile tests, TypeScript, bundle checks, iOS sync, and preflight passed.
- The unsigned Xcode build completed in 1m 49s with `BUILD SUCCEEDED`.
- Codemagic produced `App.app.zip` (5.46 MB), containing a simulator app for
  arm64 and x86_64. Download it from the build's Artifacts section.
- This verifies cloud compilation from Windows, not simulator launch, device
  behavior, Apple signing, TestFlight installation, or App Store readiness.
- No paid billing, TestFlight upload, App Review submission, or production-main
  deployment was enabled. The API origin was unset for this build; AI service
  connectivity and native account flows still need acceptance testing.

[Build #2 and simulator artifact](https://codemagic.io/app/6b3334598dc70bacebe04ed3/build/6b333894ddf4d4e19cd329bd)

The shared web dependency installation reported 20 audit advisories (10 moderate,
eight high, two critical); the separate mobile install reported zero. These
advisories were not investigated or remediated as part of the compile test.
Review affected packages and exposure before release; do not blindly run
`npm audit fix` or assume the mobile audit covers shared web dependencies.

## Connected Simulator Build

The owner authorized one new free-allowance simulator run. Build #3 used commit
`3e56578ac77a6e6f36e7ee5d9babafabd3a333b2` on `codex/ios-preparation`, with Node
22.22.0 and Xcode 26.2 on Mac mini M2. It started December 29, 2026 at 16:58 EST
and finished successfully in **3m 14s**. No duplicate build was started after the
conversation interruption or desktop update.

- The mobile API connection check passed in 4s, including the required public
  client configuration, health, native CORS, and unsigned-request rejection.
- Shared tests, ten mobile tests, TypeScript, Vite bundling, boundary checks,
  Capacitor sync, and native preflight passed. These CI probes do not call AI.
- Xcode's unsigned simulator build passed in 1m 1s.
- Codemagic produced `App.app.zip`, displayed as 5.46 MB (5,724,516 bytes).
- The downloaded artifact was inspected without running it. Its 50 bundled JS
  files contain the intended mobile preview API origin and public Supabase URL.
  The local diagnostic is excluded, no known server-secret/code markers were
  found, the app ID is `io.clearpth.app`, and no remote website shell is configured.
- Billing showed 12/250 free M2 minutes used before the run and 16/250 afterward:
  **234 free minutes remain** at verification. Pay-as-you-go remains disabled,
  with no billing transactions. No M4 upgrade or paid priority was enabled.
- No Apple signing, TestFlight upload, App Review submission, live-site deployment,
  or production-main push was performed. Production remains on `92f7d31`.

[Build #3 and connected simulator artifact](https://codemagic.io/app/6b3334598dc70bacebe04ed3/build/6b342cdef9d6b701b71a94cd)

The artifact now includes the saved API configuration. This is still an unsigned
simulator `.app`, not an iPhone-installable `.ipa`. Launching it on a simulator,
physical-device behavior, signing, and TestFlight acceptance remain unverified.
The earlier owner-controlled browser diagnostic separately verified a real
signed-in AI response; this cloud run did not repeat that paid test.

## Remaining Before TestFlight

1. Complete the pending Apple Developer enrollment. This can be followed up from
   Windows; do not rely on the one Mac day to resolve enrollment delays.
2. Register the proposed bundle ID `io.clearpth.app` and create the matching App
   Store Connect app. Record the actual Apple Team ID and numeric app ID.
3. With owner approval, create a dedicated App Store Connect API key with App
   Manager access, preserve its one-time `.p8` download in an encrypted owner
   backup, and connect it under the name `clearpth-apple` in Codemagic's Developer
   Portal integration. No integration was saved while enrollment was pending.
4. Add an App Store distribution certificate with its private key, and the
   matching provisioning profile, in Codemagic's Code signing identities. An
   App Store Connect API key alone does not provide a signing certificate.
5. Test the API connection in an installed app built with the saved
   `VITE_API_ORIGIN`. The signed-in local diagnostic already received a real
   generated response and three follow-ups from the isolated preview; this is
   not yet an iPhone acceptance test. Its single-domain Vercel exception remains
   active with no protection-bypass secret in the app. Do not point at the live
   website before its mobile gateway is deliberately deployed there.
6. Add the mobile Supabase redirects listed in `mobile/README.md`, without
   removing working web URLs or changing the live Site URL.
7. Set real values for `MOBILE_OWNER_TEAM_ID`, `APP_STORE_APPLE_ID`, and
   `MOBILE_PRIVACY_URL` in `clearpth-mobile`. Keep `MOBILE_RELEASE_READY=false`
   until device acceptance, privacy requirements, and owner approval are complete.
8. Use the [Mac-Day Checklist](mac-day-checklist.md) for physical-device testing,
   signing verification, and a cloud-produced TestFlight install.

## Future Builds From Windows

1. Commit and push intended mobile changes to `codex/ios-preparation`, not `main`.
2. Open the application in Codemagic and choose Start new build.
3. Explicitly select the mobile branch and `ClearPth iOS Simulator`. Keep SSH/VNC
   and highest-priority options off unless specifically needed and approved.
4. Review logs and artifacts. After all signing and release requirements are met,
   manually select the TestFlight workflow for an owner-approved upload.

The TestFlight workflow does not submit to public App Review. The owner's
App Store Connect setup and signing resources are required for future uploads;
they should not depend solely on a borrowed Mac's local keychain.

References: [Codemagic iOS signing](https://docs.codemagic.io/yaml-code-signing/signing-ios/),
[Xcode 26.2 image](https://docs.codemagic.io/specs-macos/xcode-26-2/).
