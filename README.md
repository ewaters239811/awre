# ClearPth

ClearPth is a free MVP self-reflection web app for helping users align what they want, what they think, what they feel, and what they do.

## Tech Stack

- Next.js App Router
- TypeScript
- Tailwind CSS
- shadcn/ui-style components
- Supabase Auth and database profile records

## Appearance

The original dark olive palette is restored, with sage (`#A6BB9A`), warm ivory,
and champagne (`#D1B97E`) highlights. Shared colors live in
`app/globals.css` and Tailwind semantic tokens, including legacy theme-class
aliases; no light-mode option is introduced. Palette tests cover text, button,
placeholder, focus, and input-boundary contrast without changing app behavior.
Subtle ambient light, staggered page entrances, control highlights, and a
decorative score-ring glow add motion without changing scores or saved readings.
All animation and transitions respect the device's reduced-motion preference.

## Getting Started

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Desired Realities

Home shows one primary manifestation and a shared, optional Inner Foundation.
Use **Manage** to create, edit, archive, complete, reactivate, or switch goals.
Each goal can have a category, optional target date, identity statement,
milestones, completed actions, and progress notes. Archived and completed goals
retain their history under **Include completed & archived -> Progress & history**.

The check-in form contains only Thinking, Feeling, and Acting ratings plus one
required journal entry. Submitting saves the writing to the existing goal-specific
journal and keeps an immutable `checkInJournal` snapshot and `journalEntryId` on
the check-in. The reading considers the scores and submitted writing together;
older four-answer check-ins remain supported. Existing writing for the same
goal/day is appended to, not replaced. A failed save keeps the form filled and
retries the same record IDs. These additive JSON fields need no schema migration.

Journaling lives inside **Check In**; there is no separate Journal destination.
The old `/ritual` URL redirects to `/check-in#journal`. Users can dictate where
browser speech recognition is supported and append a later reflection without
submitting a second set of daily ratings. Past entries live under
**Settings -> Data -> Journal history**, collapsed by default and never listed
on Check In. Both result views
use `buildCheckInReading` to send the journal and ratings to personalization,
with goal-isolated journal context and a stable content-based cache signature.

The Daily Path is **Check In -> Read -> Stillness**.
Home offers one main button for the next unfinished step and a quiet completion
state when the daily steps and any required action are done; its Daily Path is a non-clickable overview.
Tap the score for its rating breakdown, or the gap note for supporting writing.
A weekly comparison appears only with at least three distinct check-in days
in each seven-day period, using only the selected goal. Expanding the gap details
does not save data or request another reading.

The Current Gap now uses the shared Patterns history builder: goal-specific
ratings and writing, journal entries, and saved user messages from Talk. Chat is
account-wide, so the prompt excludes unrelated goals, hypothetical questions,
other people's experiences, and assistant interpretations. Recent and evenly
spaced older excerpts are included (32 check-ins, 32 journals, 48 user messages,
up to 5,000 scores); long histories are not read word for word. Matching journal
snapshots are deduplicated, and score comparisons use one latest record per
local check-in day with the existing 4am boundary.

The generation distinguishes a recent snapshot, recurring tension, recurring
strength, helpful shift, and unclear evidence. A personalized statement needs
validated quotes from supplied writing; a pattern, strength, or shift needs
distinct quotes on at least two different days, including recent support.
Old-only claims and patterns with newer cited counterevidence are rejected.
The prompt actively weighs counterevidence, follow-through, and practical
constraints instead of assuming a deficit. Recent versus previous score
comparisons use the latest seven check-in days and preceding seven, with at
least three days in both groups; higher ratings are self-report, not proof of
behavioral change or external outcomes. Completed actions are also self-report.
Quote verification establishes provenance, not the truth of an inferred cause.

Verified notes persist as `aiHomeGap` in the existing check-in JSON. Version 3
invalidates older notes once; then unchanged evidence reuses the saved reading
across navigation, refresh, and sign-in. User message edits/deletion, journals,
scores, goals, and completed actions invalidate it; assistant replies, read
markers, and sync timestamps do not. Save failures retain a local verified copy
and retry saving without regenerating. Account, goal, and input changes during
generation prevent a late response from being saved into the new context. If
support is unclear or the service fails, the UI uses an honest ratings-based
observation without presenting unrelated recent writing as supporting evidence.
No new table, column, dependency, or additional paid generation is required.
Today keeps the existing header and Daily Path, then leads with the daily gap,
alignment score, and a single internal-pattern summary. New personalized readings
include an optional `dailyGap` alongside the existing analysis; older cached
readings are preserved. New check-ins show their required action directly under
the reading. Legacy journal actions and the full reading remain available under
**More from today**. The read-completion button marks the same Daily Path
step as before. Loading and retry states do not display fallback text as if it
were personalized analysis.
Gap focuses on the recurring gap, one helpful adjustment, the alignment trend,
and the existing check-in calendar and selected-day details. Goal developments
and milestones remain under **Your Desired Reality -> Progress & history**, not
on Gap. Removing that panel does not remove any goal progress or saved records.

Patterns now requests a concise reading from the existing OpenAI service using
the selected goal's score history, legacy check-in answers, check-in journal
snapshots, journal entries, and saved user messages from Talk. Assistant replies
are excluded as evidence. Chat is account-wide context, not automatically part
of the selected goal. The reading distinguishes supported observations from
possible explanations; ratings alone do not establish psychological causes.
Recent and evenly spaced older writing are included as bounded excerpts
(32 check-ins, 32 journals, 48 user messages; up to 5,000 score records).
The expandable coverage note explains these limits. Deleted or unavailable
conversations cannot be recovered or analyzed.

The content signature includes all available input, including older writing,
but excludes cached output, read status, assistant messages, and unrelated
timestamp updates. A successful reading is stored as `aiPatternAnalysis` on the
latest goal-specific check-in, using the existing JSON persistence. No database
migration is required. New relevant input invalidates the reading; navigation,
refresh, and sign-in with unchanged saved data reuse it. Save failures retain a
local copy and can retry account saving without another paid generation.
Loading and service failures never show generic advice as a tailored reading.
The endpoint requires a signed-in account and validates bounded input before
calling OpenAI. Tests use synthetic data and stub the paid service.

For cross-device chat context, `guide_conversations` and its own-account RLS
policies must exist (defined in `supabase/schema.sql`). Browser-only messages
are available only while they remain on that device. Missing database tables
are not created automatically by the app.

Check-ins use Thinking,
Feeling, and Acting (choices/actions), averaged into a reflection score. The
legacy `willingScore` field and internal `Doing` enum are retained for backwards
compatibility. Progress separates self-reported alignment from real-world
developments; neither the score nor a reading guarantees an external result.

### Check-In Actions

Every newly submitted check-in has `requiresAction: true`. Today, Patterns, and
Check In prepare one `gapAction` from the same `nextMove` and `nextDetail` used
by Patterns. Assignment is saved once, not rewritten when the reading changes.
Opening the next check-in for that desired reality shows any unfinished action
instead of the ratings form. The save helper also checks fresh account history
before writing a journal or another check-in. Legacy records have no required
action, and actions for other goals remain separate.

Action updates use compare-and-set writes to the existing check-in JSON so a
concurrent reading or device cannot silently replace the assigned step. Completion
is self-reported and saved to the account before the browser unlocks the next
check-in. Generic check-in updates preserve assignment and completion. If a
tailored action cannot be prepared, users can retry or explicitly choose their
own small action; this is never presented as a generated recommendation.
Completed steps inform future Patterns readings, progress history, and weekly
letters. No new tables or columns are required.

This is an application workflow guard using fresh account data, not a database
constraint or independent verification that an action occurred. Existing
one-check-in-per-day behavior and the 4am day boundary are unchanged.

Goal state is stored in `onboarding_profiles.data.manifestations`, protected by
the existing account RLS policies. Check-ins and journals keep their existing
tables and gain a `manifestationId` inside `data`. No new dependency is needed.

For an existing Supabase database, run this additive migration in the SQL Editor:

```txt
supabase/migrations/20261019_manifestations.sql
```

The application also performs an idempotent data migration on authenticated
sync: the original `primaryGoal` becomes the first goal with a deterministic ID.
It is never automatically treated as an Inner Foundation. Untagged older
check-ins and journals stay associated with the immutable `legacyGoalId`, even
after switching focus. Migration saves the profile before replacing the browser
mirror. Existing content is not deleted or bulk rewritten. An explicit option
lets users move their original statement into their foundation and archive its
goal while preserving its history.

Validation and checks:

```bash
npm test
npm run lint
npx tsc --noEmit
npm run build
```

Tests cover migration, switching, same-day goal isolation, reloads, account
save/restore through a fake Supabase boundary, validation, and goal completion.
Live Supabase migration and real-device authenticated testing remain deployment
checks; the test suite does not use production accounts or paid AI requests.

## Optional AI Personalization

ClearPth works without AI. To enable personalized results and AI-generated teaching quotes, create a `.env.local` file:

```bash
OPENAI_API_KEY=your_api_key_here
AURA_AI_MODEL=gpt-5.4-mini
```

Then restart the dev server.

## Stillness

The former Tune In destination (`/tune-in`) is now a simple five-minute
Stillness practice, accessible without a check-in. Existing links keep working;
navigation, Home, and Daily Path use the Stillness label. One large circular
button starts, pauses, or resumes the session; quiet secondary controls mute
and reset it. There is no narration, generated script, or personal reading.
Starting a session hides the ClearPth header, both navigation bars, and the
decorative backdrop, and removes the mobile navigation spacer. This quiet view
stays through pause and completion. The close button, Reset, or Escape restores
navigation; an audio error or leaving the page also cleans up the focus state.
The session control receives keyboard focus, and safe-area spacing keeps the
exit control usable on phones. This hides app chrome, not browser or OS controls.

The original sound bed was generated with Sound for ClearPth: gentle ocean
ambience, crossfaded into a five-minute track with soft opening and closing
fades. `public/audio/stillness.mp3` is bundled at 96 kbps stereo, approximately
3.6 MB, and loads only when playback begins. Runtime playback needs no OpenAI
or ElevenLabs request, API key, or additional audio dependency.

The countdown follows the native audio element's playback position, not a
JavaScript interval, so pausing and background timer throttling do not consume
unplayed time. Only a full session completes the existing Daily Path step,
using the legacy completion storage key and event for compatibility. Reset,
failed playback, and short or corrupt tracks do not mark it complete. Leaving
the page stops playback. Supported Media Session controls use this audio
element directly; actual locked-screen playback remains dependent on the
browser and OS and should be checked on physical iPhones before release.

Legacy generated meditation records and endpoints remain intact for
compatibility, but Stillness does not read or invoke them. Existing ElevenLabs
environment values may remain configured; they are not needed by Stillness.

## Supabase Login And Profile Records

ClearPth can save a user's check-ins, journal entries, and onboarding profile to
their login profile with Supabase.

1. Create a Supabase project.
2. Add these values to `.env.local`:

```bash
NEXT_PUBLIC_SUPABASE_URL=your_supabase_api_url
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_supabase_publishable_key
NEXT_PUBLIC_SITE_URL=https://clearpth.io
```

If your Supabase dashboard only shows an `anon` key, this also works:

```bash
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
```

3. Open the Supabase SQL Editor and run the contents of:

```txt
supabase/schema.sql
```

4. Restart the dev server.
5. Open `/login` and create an account.

For password reset links to work on phones and other devices, set these in
Supabase under **Authentication -> URL Configuration**:

```txt
Site URL: https://clearpth.io
Redirect URLs:
https://clearpth.io/auth/callback
https://clearpth.io/auth/confirm
https://clearpth.io/reset-password
```

New accounts are designed to sign in immediately when email confirmation is
disabled in Supabase.

For the most reliable password reset flow, update the Supabase
**Authentication -> Email Templates -> Reset Password** link to use the recovery
token hash:

```html
<a
  href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password"
>
  Reset your password
</a>
```

ClearPth verifies that recovery token at `/auth/confirm`, creates the temporary
Supabase session, and sends the user to `/reset-password` to choose a new
password.

Personal records are account-first. Check-ins, journal entries, and setup
profiles are saved only for signed-in users.

## What Is Included

- Landing page with the ClearPth model and CTA
- Daily Alignment Check-In form
- Patterns dashboard with score, integration debt, trends, pillar balance, journal rhythm, and depth analysis
- Journal within Check In for written or spoken reflection
- Results page with Being Score, state label, strongest and weakest pillars, and prescriptions
- Optional personalized result summary and prescription
- Account history page with calendar tracking, pattern insights, and clear history action
- Today page with the current day's check-in, journal status, signal, and correction
- Daily Guide chat for working through challenges with the ClearPth model
- Stillness page with five minutes of built-in peaceful sound, pause, mute, and reset
- Single teaching quote based on the latest check-in when an API key is configured
- About page explaining the model
- Crisis-language guardrail message for severe distress or self-harm language

## Data Storage

ClearPth stores personal records in Supabase for signed-in users:

- Check-ins
- Journal entries
- Setup profiles

When a user signs out, the local account cache is cleared from that browser.
Theme and audio preferences may remain on the device as non-account preferences.

There is optional Supabase authentication and profile sync. Payment, email
marketing, and analytics are not included in this MVP. The AI layer is optional
and only runs when `OPENAI_API_KEY` is configured.

## Supabase Data Model

The schema in `supabase/schema.sql` creates:

- `check_ins`
- `journal_entries`
- `onboarding_profiles`

Each table uses row-level security so users can only access their own records.

## Weekly Letters

Signed-in users can open their private inbox from **Home → Weekly letters**.
A new edition is due every Sunday at 12:00 UTC. It reflects on the preceding
Sunday through Saturday for the active desired reality. When that week has no new
records for the goal, the letter draws on its most recent earlier check-ins,
journal entries, and progress. The letter is written in the user's voice and
covers where they are, what they are working toward, and one practical step to
keep going or adjust. The inbox keeps only the current Sunday edition and the
previous Sunday's edition, switching at the existing Sunday noon UTC boundary.
Last week's letter stays collapsed; there is no older archive or pagination.
Home shows no numeric letter badge. Its weekly-letter box has a soft sage glow
while either retained letter is unread; acknowledging all retained letters turns
the glow off. An open
inbox refreshes on focus, visibility changes, and once a minute, so stale editions
do not stay visible after a new week begins.

Each scheduled delivery run removes older letter rows from Supabase before
claiming this week's deliveries. This includes retired legacy Monday editions;
the current and previous Sunday editions keep their content and read status,
and future claims are left untouched. Cleanup is limited to `weekly_letters`;
check-ins, journals, chat, and goals are not deleted. If cleanup fails, delivery
fails for the existing scheduler to retry. The first scheduled run after this
change is deployed cleans up existing older letters too. No new schema migration
or browser delete permission is required. Removed letters are not recoverable
through the app; a skipped delivery does not extend the two-week window.

Letters are no longer marked read on load or expansion. The latest letter and
last week's letter have an explicit **I've read this** button. Acknowledgment
persists in the existing `read_at` column; failed saves keep the letter unread,
and an acknowledgment from another device retains its original timestamp.
Previously saved read timestamps are preserved. A saved acknowledgment emits a
local change event so an open Home view refreshes its unread glow immediately.
Focus, visibility changes, account sync, and a one-minute poll keep it current
after a delivery or a read on another device. Stale overlapping responses cannot
restore a glow after a newer acknowledgment refresh. No database migration is needed.

Follow these steps to enable background delivery.

1. Apply the weekly letters migrations in order, starting with
   `supabase/migrations/20261127_weekly_letters.sql` and then
   `supabase/migrations/20261128_weekly_letters_sunday.sql`.
2. Set `SUPABASE_SECRET_KEY` on the hosted Next.js app. An existing
   `SUPABASE_SERVICE_ROLE_KEY` also works. Set `WEEKLY_LETTERS_CRON_SECRET`
   to a separate randomly generated secret. Both belong in server-only variables.
3. In Supabase Vault, store the hosted app origin as `clearpth_site_url` and
   the matching delivery secret as `clearpth_weekly_letters_cron_secret`.
4. Run `supabase/schedules/weekly_letters.sql` in the Supabase SQL Editor.
   Supabase Cron calls the authenticated delivery endpoint every five minutes
   on Sundays from 12:00 UTC through 23:55 UTC to finish the edition and retry
   incomplete batches. The database
   allows one letter per account per edition. The inbox can be used after the
   migration, independently of the scheduler.

The job uses the app's existing OpenAI configuration when available, with a
first-person letter based on saved records when generation is unavailable.

## Appearance

Dark remains the default. Use the sun/moon icon in the header (also available on
the cover and sign-in screens) or **Settings > Appearance** to choose Light or Dark.
The preference is saved only on the device, survives sign-out, and synchronizes
between open tabs. A small first-paint script restores it before content appears.
Both themes use the same components and account data; there is no database change
or extra theme dependency. Native controls, browser theme color, cards, score
visuals, navigation, chat, and calendar colors follow the selected appearance.

## Evening Reminders

Signed-in users can enable a daily **6 PM** check-in notification in Settings.
It uses the device's time zone and skips days already checked in. Background
delivery requires VAPID keys, the new Supabase migration, and a cron job.
See [Evening Reminder Setup](docs/evening-reminders.md) for activation and iPhone
Home Screen installation requirements. No evening-only access restriction is added.

## Wisdom Layer

`lib/wisdom.ts` contains 16 original ClearPth reflection briefs across Desire,
Identity, Detachment, and Stillness. Each includes a source, its historical or
religious context, an original principle, a question, and a modest practice.
These are adaptations, not quotations or scientific evidence. The initial
sources are kept distinct:

- [Epictetus, The Enchiridion](https://classics.mit.edu/Epictetus/epicench.html), sections 1, 2, 4, 8, and 33.
- [Teresa of Avila, Interior Castle](https://ccel.org/ccel/teresa/castle2/castle2.v.ii.html), First Mansions, chapter 2.
- [Rudolf Steiner, Knowledge of Higher Worlds](https://rsarchive.org/Books/GA010/English/RSPC1947/GA010_c01.html), chapter 1, especially Inner Tranquility.
- [Contemplative Prayer](https://www.vatican.va/content/catechism/en/part_four/section_one/chapter_three/article_1/iii_contemplative_prayer.html), paragraphs 2713 and 2716-2717.
- [Corpus Hermeticum I, translated excerpts and context](https://cswr.hds.harvard.edu/news/2026/02/13/corpus-hermeticum-i), the opening inquiry; translation by Matthew Andrews.

A deterministic phrase matcher selects at most two candidate briefs from the
user's writing, never from a low rating alone. It is deliberately small and
conservative, not a semantic search engine. A match is a possible lens, not
evidence of a hidden motive. Crisis and abuse language bypass this library.
No source pages are fetched at runtime, no new API or dependency is needed,
and the existing AI service may decline an unsuitable perspective.

- Home keeps its single concise gap note; matching briefs only inform new notes.
- Today offers a closed **Go deeper** disclosure only when a principle fits, with no source credits, tradition labels, or outbound reading links.
- Talk uses only the supplied conversation and its existing chat memory to select briefs, not journals, check-ins, or saved goals.
- The legacy meditation API retains its wisdom integration for compatibility; Stillness uses no generated script or selected teaching.

New alignment responses can include an optional `deeperPerspective` JSON object.
The server accepts only a selected principle ID and bounded plain-text fields.
References stay in the internal library and this documentation; source URLs
are not sent to the model. Routine guidance stays inside ClearPth without
citations or reading links. Direct questions about origins should be answered
honestly in plain language, without links. These presentation rules do not
restrict recommending human help or emergency services. An explicit
`null` means no deeper reflection. Existing saved readings and their cache
signatures are unchanged. When an older reading has no such field, Today can
offer a matching original brief without regenerating or resaving the reading.
Opening the disclosure itself performs no request and changes no data.
The new field fits the existing Supabase JSON payload; no schema migration is
required. Spiritual guidance must not promise external outcomes, blame hardship
on a person's state, or replace practical safety or professional support.
