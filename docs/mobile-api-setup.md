# ClearPth Mobile API Preview

## Isolation

The mobile preparation uses the existing Vercel project `awre`, branch
`codex/ios-preparation`, without promoting it to production or moving
`clearpth.io` / `www.clearpth.io`.

Preview origin:

```text
https://awre-git-codex-ios-preparation-elijah-waters-projects.vercel.app
```

Vercel has `CLEARPTH_MOBILE_API_ONLY=true` scoped specifically to that preview
branch. It must never be set on Production. Root `proxy.ts` then returns 404 for
website pages, static assets, legacy APIs, and unknown mobile paths. Only health
and the six existing mobile guidance endpoints are exposed. With the flag unset,
normal web behavior is preserved. Production `main` is unchanged.

The branch updates Next.js and its matching ESLint configuration to 16.5.3 before
exposing the preview, addressing the reported Next.js proxy bypass and other
framework advisories. Remaining shared dependency advisories still require review;
this is not a claim that the complete dependency tree is vulnerability-free.

## Authentication And Secrets

- POST guidance requests validate a Supabase bearer session on the server.
- Missing/invalid sessions return 401 before invoking a paid handler.
- Allowed origins remain `capacitor://localhost`, `http://localhost:5173`, and
  `http://127.0.0.1:5173`. CORS is not an authentication mechanism.
- JSON bodies are limited to 128 KiB. The existing 20-per-minute user brake is
  process-local, not a durable distributed quota. Wider testing requires a shared
  limiter and cost controls.
- The preview reuses existing Vercel Preview OpenAI and public Supabase settings.
  No AI key, refresh token, service-role key, or Vercel bypass secret belongs in
  the mobile client or Codemagic's public `VITE_` values.
- The app asks for guidance-sharing consent before sending personal reflection
  content. Configure native auth redirect URLs separately before recovery testing.

## Access And Verification

The owner approved and enabled a single Deployment Protection Exception for the
preview origin above. Project-wide Standard Protection remains enabled; other
previews retain their Vercel login wall. Supabase sign-in remains required for
every guidance POST. No production domain, DNS, database, or authentication
setting was changed.

`VITE_API_ORIGIN` is saved as the origin above in Codemagic's `clearpth-mobile`
group and ignored `mobile/.env.local`. The API is reachable without Vercel
cookies. `MOBILE_RELEASE_READY` remains `false`. Existing simulator artifacts do
not gain new build-time settings; a future owner-approved build is needed to
include them.

### Verified Preparation

- Commit `919708d` is backed up on the mobile branch. Vercel deployment
  `561QPckriviZ4kvVx5mGz4djvQsb` completed as Preview, not Production.
- Cookie-free requests see health version 1 with `aiConfigured`, `authConfigured`,
  and `apiOnly` all true. This proves public API reachability and configuration
  presence, not AI key validity or an installed-app test.
- 170 web tests, eight mobile tests, ESLint, mobile TypeScript, and the isolated
  production-mode Next.js build passed. The first build in OneDrive hit a file
  lock; the clean worktree build outside OneDrive passed.
- Nine local HTTP probes verified health, CORS/preflight, 401 for unsigned
  guidance, 403 for an untrusted origin, and 404 for pages, static assets, legacy
  APIs, and unknown mobile routes. No AI provider was called.
- All nine deployed `api:check` checks passed without browser cookies or a Vercel
  bypass secret: health, native CORS, authorization preflight, 401 for unsigned
  guidance, 403 for an untrusted origin, and 404 for blocked legacy paths.
- Separate public probes confirmed 401 for every one of the six guidance
  endpoints and for an invalid bearer session. Another preview still redirects
  to Vercel login (302), and `www.clearpth.io` returns 200. Production `main`
  remains `92f7d31a2e81426a4719bf090f5f3d01ace99e49`.
- The signed-in synthetic guidance test passed; see below. Actual installed-app
  tests remain pending. No new Codemagic build ran.
- The updated branch's audit no longer reports Next.js; 18 other shared
  dependency advisories remain (10 moderate, seven high, one critical). The
  critical item is development-tooling `cross-spawn` on Windows. No claim is
  made that these remaining advisories are resolved or apply to every route.

[Verified preview deployment](https://vercel.com/elijah-waters-projects/awre/561QPckriviZ4kvVx5mGz4djvQsb)

With the pinned Node 22 runtime, run in `mobile/`:

```sh
npm run api:check
```

This checks the public health response, auth configuration, API-only mode, native
CORS/preflight, missing-session rejection, untrusted-origin rejection, and blocked
legacy paths. It sends no personal content and does not invoke an AI provider.
`aiConfigured` confirms key presence only, not key validity or credit availability.

## Signed-In Guidance Test

The owner signed in manually through the development-only `mobile/api-test.html`
screen. It uses the same Supabase client and mobile API transport, but never loads
account sync, profiles, journals, or saved conversations. Only a fixed synthetic
creative-project prompt was sent, with empty conversation memory and a null
onboarding profile. It does not write chat messages to the account.

The real preview returned **HTTP 200**, `enabled: true`, a generated reflection,
and **three follow-up prompts**. The prompt was neither a greeting nor crisis
language, so it did not use either canned-response branch. This confirms a valid
Supabase session can reach the preview guidance handler and receive a real
OpenAI-generated result, rather than the configured fallback.

Port 5173 was already occupied by a different local preview. The exact loopback
origin `http://127.0.0.1:5174` was temporarily allowed only when both Vercel Preview
and API-only mode were active. After the successful request, the exception was
removed and the deployed preflight was verified to return **403** again. The
owner's local diagnostic session was signed out; no other sessions were signed
out. No production-main change or native build was made.

This is one real AI request using existing API credits, not a load test or a test
of all six AI handlers. Native Keychain, iPhone/WKWebView behavior, recovery deep
links, and installed-app API behavior still need acceptance.

To repeat safely, use the local diagnostic at an approved loopback origin and
sign in directly. Never extract a browser session or use private journals as
fixtures. A 200 health response alone does not prove AI generation works.

## Connected Cloud Artifact

Codemagic Build #3 on `3e56578` passed the required public configuration and
cookie-free API checks, then produced an unsigned simulator app in 3m 14s. The
downloaded package was inspected: it contains the intended preview API origin
and public Supabase URL, not the local diagnostic or a remote website shell.
No known server-secret markers were present. This verifies the actual cloud
artifact includes the connection; it does not replace an installed-app test.

[Connected simulator build](https://codemagic.io/app/6b3334598dc70bacebe04ed3/build/6b342cdef9d6b701b71a94cd)

## Reversal

To stop access, remove this single domain's Deployment Protection Exception and
clear its `VITE_API_ORIGIN` in future test builds. Keep API-only mode enabled while
the domain is unprotected. Never unset that flag first and accidentally expose
the complete preview website. No production DNS or database migration is needed.
