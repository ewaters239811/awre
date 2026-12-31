# ClearPth iOS Preparation

This is a separate Capacitor 8 + Vite/React client. It imports the existing
ClearPth screens and domain logic instead of loading the website in a remote
WebView. The website's deployment remains separate; shared dependency updates
stay on the preparation branch until deliberately reviewed for web production.

## Status

- Bundled client, iOS SPM project, shared `App` scheme, icons, and Stillness audio prepared.
- Native sessions use iOS Keychain through the pinned secure-storage plugin.
- Email/password sign-in uses the existing Supabase accounts and tables.
- Mobile API calls use verified bearer sessions through a scoped gateway.
- Recovery and confirmation links have the `clearpth://auth/...` handlers.
- Local 6 PM reminders are opt-in and contain no private scores or writing.
- Codemagic has manual simulator and TestFlight workflows, with release checks.
- The Codemagic application is connected to `codex/ios-preparation`. Public
  Supabase settings are saved, and releases remain guarded by
  `MOBILE_RELEASE_READY=false`. See [Codemagic Setup](../docs/codemagic-setup.md)
  for cloud-build results and outstanding configuration.
- No Apple signing, physical iPhone test, TestFlight upload, or production
  deployment has been performed. The preparation is backed up separately from
  production on a mobile GitHub branch. Auth email delivery was configured and
  tested separately; see [Email Setup](../docs/auth-email-setup.md).

This is a preparation build, not a claim of native or App Store acceptance.

### Verification Performed

- Website: 170 tests, ESLint, and an isolated production build pass.
- Mobile: ten tests, TypeScript, production bundle, bundle boundary scan, and
  Capacitor iOS sync pass on Windows.
- Cloud: Codemagic Build #3 on `3e56578` passed API connectivity, tests, bundling,
  and the unsigned Xcode 26.2 simulator compile in 3m 14s, producing `App.app.zip`.
  The downloaded app contains the preview API/Supabase configuration and excludes
  the local diagnostic and known server-secret markers. See
  [Codemagic Setup](../docs/codemagic-setup.md) for the build link and audit notes.
- Browser checks at 320, 390, and 1440 pixels cover nine shared screens without
  horizontal overflow. Mocked services verify bearer-only chat, the password
  recovery request and form, password update, Stillness focus, and theme controls.
- Browser tests use synthetic accounts and do not send real emails or write user
  records. The cloud build verifies compilation only, not simulator launch,
  OS Keychain behavior, notification delivery, screen-lock audio, signing, or
  TestFlight installation.
- An owner-controlled local diagnostic also verified a real signed-in guidance
  response from the mobile preview, using only a synthetic prompt. It returned
  generated guidance and three follow-ups without reading or writing saved chat
  history. The temporary extra test origin was removed after the request.

## Windows Setup

Use Node **22.22.0** for this project. The website can retain its current Node
version. Install root dependencies, then the mobile dependencies:

```powershell
npm ci
cd mobile
npm ci
Copy-Item .env.example .env.local
npm run check
npm test
npm run build
npx cap sync ios
npm run preflight
npm run dev
```

The preview is `http://localhost:5173`. The bundled preview contains no real
credentials by default. Do not copy the website's `.env.local` into this folder.
Alternatively, `npm run env:init` copies only a verified public Supabase URL/key
from the existing web configuration into an ignored mobile `.env.local`, without
overwriting an existing mobile file. It never copies server credentials. During
this preparation it was used for the public connection only. The API preview
origin is now saved separately. Its owner-approved domain exception is active;
public health/CORS/rejection checks and a signed-in guidance test pass.
Installed-app verification remains pending.
Only these public values belong in the mobile configuration:

| Variable | Meaning |
| --- | --- |
| `VITE_SUPABASE_URL` | Existing project's public API origin |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable/anon key, never service-role/secret key |
| `VITE_API_ORIGIN` | HTTPS origin of an authorized Vercel **preview** containing `/api/mobile/*` |

Preparing the new gateway does not put it on the live site. Before API testing,
deploy the branch to a separate Vercel preview with the existing server-side
environment values. A deployment-protected preview must be made accessible to
the test app through an approved protection configuration. Do not embed a Vercel
protection-bypass secret in the app. This preview deployment needs owner approval.

The new gateway rejects unsigned, disallowed-origin, malformed, and oversized
requests. It has a process-local beta rate brake, not a durable distributed abuse
limit. Before a wider release, add a shared rate limiter and verify all public
paid endpoints separately; this gateway does not fix older website endpoint
exposure. Server credentials and AI keys stay on Vercel.
`CLEARPTH_MOBILE_ORIGINS` can narrow the server origin list. Defaults are
`capacitor://localhost`, `http://localhost:5173`, and `http://127.0.0.1:5173`.

See [Mobile API Preview](../docs/mobile-api-setup.md) for the API-only preview
restriction, domain-specific access approval, and `npm run api:check`. This branch
updates shared Next.js dependencies for that preview without deploying production.

The single shared server-auth helper gains bearer support while retaining its
cookie behavior. No existing website page or scoring/saving rule is changed.
Root TypeScript/ESLint exclusions keep mobile dependencies out of the web build.

### Local Signed-In Diagnostic

On the Vite **development** server, open `http://127.0.0.1:5173/api-test.html`.
Use an already-approved origin; if another server uses that port, arrange an
explicit, temporary preview-only origin instead of disabling CORS or stopping
an unrelated server. Sign in directly, then choose **Run one AI test**. Each run
can use existing OpenAI credits. The screen shows a generated-response pass only
for HTTP 200, `enabled: true`, and nonempty reply text.

This entry is separate from `index.html` and guarded to run only in development
on loopback. It loads no account history and is not part of the production app
entry. Use **Sign out here** afterward; it signs out only that local test session.

## Supabase Links And Email

Keep Supabase **Site URL** set to the existing live web origin. Add these
additional redirect URLs, without removing the working web redirects:

```text
clearpth://auth/callback
clearpth://auth/reset-password
http://localhost:5173/auth/callback
http://localhost:5173/reset-password
```

The native client uses PKCE. Start a recovery request in this app and open the
email on the same device. The callback returns to the new-password screen, not
Home. Test cold-start and already-open-app links. Arbitrary URL destinations,
unknown callback hosts, and callback fragments are not accepted by the mobile
link adapter. Universal links are a later improvement; no Associated Domains or
website AASA file is changed here.

For reliable email delivery, follow [Supabase Auth Email Setup](../docs/auth-email-setup.md).
No receiving mailbox is needed for auth delivery. Do not turn email confirmation
back on merely to configure SMTP; preserve the owner's existing signup behavior.

## Your Mac Day

1. Confirm active Apple Developer membership and App Store Connect access first.
2. Confirm ownership/availability of proposed bundle ID `io.clearpth.app`. It is
   a configured default, not a registration performed by this project. Changing
   it requires matching Capacitor, Xcode, Codemagic, and Apple portal values.
3. Use Xcode 26.2 (or deliberately update the pinned cloud/local pair) and Node
   22.22.0. Run `npm ci` in both the root and `mobile/`, then build and sync.
4. Open `mobile/ios/App/App.xcodeproj`. Swift Package Manager is used; there is no
   CocoaPods step. Select your Apple Team under Signing & Capabilities. Do not
   commit personal signing files, local Xcode user data, or credentials.
5. Run the app on an iPhone, then run the manual unsigned Codemagic workflow.
6. Configure signing, run the manual TestFlight workflow, and install the
   **cloud-produced** build on the phone. This proves the future Windows workflow.

The simulator `.app` is not installable as a TestFlight/device `.ipa`. Generating
and syncing the Xcode project on Windows does not compile or sign it.

## Codemagic Configuration

The repository-root `codemagic.yaml` has no automatic triggers and never submits
to public App Review. Both workflows load the `clearpth-mobile` application
environment group. `ios-simulator` needs no Apple signing credentials.
It validates all three public client settings and runs the cookie-free mobile
API connection checks before bundling. These probes do not invoke an AI provider.
`ios-testflight` is manually selected and uses:

- GitHub repository access, including the branch containing these files.
- Apple integration named `clearpth-apple`.
- App Store distribution signing files for `io.clearpth.app`, fetched/uploaded
  using Codemagic's signing identities. An API key alone is not a certificate.
- Environment group named `clearpth-mobile` with the three public `VITE_` values.
- `MOBILE_OWNER_TEAM_ID`: actual ten-character Apple Team ID.
- `APP_STORE_APPLE_ID`: numeric App Store Connect app ID.
- `MOBILE_PRIVACY_URL`: a real, approved HTTPS privacy policy URL.
- `MOBILE_RELEASE_READY=true`: set only after completing the acceptance checks.

Create a dedicated App Store Connect API key with App Manager access and store
its `.p8`, Key ID, and Issuer ID in the secure Codemagic integration, not this repo.
Keep an encrypted owner-accessible backup. If reusing a locally generated
distribution certificate, export its private key with it as a password-protected
`.p12`; a `.cer` alone cannot sign future cloud builds. Set up the matching App
Store provisioning profile. Avoid revoking working signing resources accidentally.

Each upload gets a build number above the latest TestFlight build. First-upload
and credentials errors must be resolved explicitly, not hidden by reusing `1`.
Public App Store submission remains a separate owner-approved action in App
Store Connect. Future Windows work is edit, commit/push the mobile branch,
manually build in Codemagic, and install the TestFlight update.

## Device Acceptance Before Signed Distribution

- [ ] An existing account sees the same goals, scores, journals, letters, and chat.
- [ ] Sign-up, sign-in, token refresh, restart, sign-out, and account switching work.
- [ ] No previous account's data or reminder survives signing out.
- [ ] Recovery opens the password form, and the new password works on the next login.
- [ ] Check-in plus journal saves once and preserves existing date/goal rules.
- [ ] Mobile reflections and chat reach the preview gateway with no generic response flash.
- [ ] Guidance sharing disclosure/consent, privacy policy, support details, and data
      deletion initiated in the app are completed before external/public distribution.
- [ ] Keychain behavior is tested on the device, including after app restart.
- [ ] Stillness plays, pauses, resets, survives screen lock, and handles interruptions.
- [ ] Dictation/read-aloud work or show a reliable typed/silent fallback. Browser
      speech APIs are reused and are **not yet proven in WKWebView**.
- [ ] Safe areas, keyboard, large text, light/dark mode, and small-screen layout work.
- [ ] A reminder tap opens Check In; check-in completion suppresses today's pending
      reminder. The native schedule rolls forward on app use for 30 days; it is
      not an unlimited remote push campaign. Reopening refreshes time-zone dates.
- [ ] Review actual native SDK privacy manifests, App Privacy answers, AI sharing,
      and Apple's encryption/export-compliance questions. No blanket exemption
      or invented privacy declaration is set by this preparation.
- [ ] Database recovery arrangements are verified before live schema/data changes.

## Known Limits

Local Xcode compilation is not available on Windows; use a Mac or Codemagic's
cloud Mac for that verification. See the setup notes for the actual cloud-build
result, and do not treat a compile as a physical-device test. Cloud signing
access and Apple approval are external requirements. No native account-deletion
backend is invented here. Secure
sessions are in Keychain, while the existing reflection mirrors still use the
app's web storage; assess additional at-rest protection before broader launch.
The existing mobile plan describes older generated meditation flows; current
Stillness instead bundles the existing five-minute audio and uses no ElevenLabs
generation. Do not reintroduce a narration dependency just to package iOS.

References: [Capacitor 8](https://capacitorjs.com/docs/v8/getting-started),
[Codemagic Capacitor builds](https://docs.codemagic.io/yaml-quick-start/building-an-ionic-app/),
[iOS signing](https://docs.codemagic.io/yaml-code-signing/signing-ios/).
