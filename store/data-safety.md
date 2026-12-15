# Data safety, content rating and declarations (Play Console → App content)

**Since 2026-11-26 the app sends anonymous daily counts (Sakred Pulse, `public/pulse.js`): only `{app, event}` for
open, install, error and `muhurat_search`; the counter adds the UTC day and the country and keeps daily totals (no IP,
no device ID stored). So both versions below now answer "Yes, collected" with the three Analytics rows.
**Done in Play Console 2026-11-26 (sent for review): the three Analytics rows, plus the purchase row from (b): Device or other IDs = collected, optional, not shared, not ephemeral, App functionality (the anonymous device UUID sent with a Play purchase to issue the entitlement). Reminder rows of (b) are NOT declared yet: add them with the release that turns reminders on.**

**13 Dec 2026 (review 2026-12-12 R1/R6): reminders ARE on in the shipped build (real VAPID key and Worker URL in `app/config.ts`, so Settings shows the switch). Declare the reminder rows of (b) now (steps for Soul in `REVIEW-2026-12-12.md` section E, "What changed (13 Dec)"). From this release "Use my location" keeps the nearest listed city's own coordinates, reminders send coordinates rounded to 0.1°, and the Worker stores 0.1°: city level, approximate location by Play's definition (an area of at least 3 km²).**

**15 Dec 2026 (review 2026-12-12 R10, section C): Purchase history is collected. DONE in Play Console 15 Dec (sent for review): Financial info → Purchase history = collected, not shared, not ephemeral, optional, App functionality; and "users can request deletion" = Yes, link https://shubhdate.sakredstudio.ca/privacy.html (Settings → Delete my data). Approximate location already had App functionality.** The Worker keeps, per device id, the product, the order number (Play order id or Stripe payment reference), the time of purchase and a Family plan's end date, plus a request log (device id and time of each claim, checkout and restore, deleted after 90 days). Row (b) "Financial info → Purchase history" below now says Collected. Soul ticks it in Play Console (needs live check of what is declared now).

Two versions of the Data safety form: **(a)** the v1.0 build as shipped (anonymous counts only), and **(b)** the same
form after festival reminders are switched on (needs the Worker + VAPID keys; both are live, so the Settings switch shows) and
after Play Billing products exist. Submit (a) now; re-submit as (b) with the release that enables reminders.
Keep the app consistent with this file: it is the truth table (see also `docs/WORKER.md` and `privacy.html`).

## (a) Data safety for v1.0 (as shipped)

| Question | Answer |
|---|---|
| Does your app collect or share any of the required user data types? | **Yes** (anonymous counts only; shared: No) |
| Is all of the user data collected by your app encrypted in transit? | Yes (HTTPS only) |
| Do you provide a way for users to request that their data is deleted? | The counts are daily totals not tied to a person, so there is nothing per user to delete; everything else is on the device (clear Settings / uninstall removes it) |

**Collected (Soul ticks these in Play Console; not done yet):**

| Data type (Play category) | Collected | Shared | Optional | Purpose | Ephemeral | Deletable |
|---|---|---|---|---|---|---|
| App activity → App interactions (counts of opens and muhurat searches) | Yes | No | No (required) | Analytics | No | Not tied to a person: daily totals only, nothing to delete per user |
| App info and performance → Diagnostics (a count of errors, one per page load) | Yes | No | No (required) | Analytics | No | Not tied to a person |
| Location → Approximate location (country only, read by the counter from the request; no coordinates) | Yes | No | No (required) | Analytics | No | Not tied to a person |

What is and is not collected in (a):
- The app has no account and no ads SDK. Its only analytics is the anonymous counter above (`{app, event}`; nothing
  typed, searched or entered is sent). The only other network requests are the app's own
  static files from shubhdate.sakredstudio.ca (GitHub Pages) and the Google Fonts stylesheet (Google receives the usual request
  metadata for fonts, as for any website; Play's form does not count it as app data collection).
- Birth date, time and place (personal info) are entered optionally and stored only in the browser's local storage on
  the device; they are processed on the device (Tara bala / Chandra bala) and never transmitted. Play's definition of
  "collected" is "transmitted off the device"; on-device-only processing is explicitly out of scope.
- "Use my location" (optional) reads the device location once to pick the nearest city in the app's own list; the app
  keeps that city's coordinates, not the position, and never transmits the position.
- The Muhurta Report is rendered and printed on the device; names typed on the cover stay in local storage.

## (b) Data safety once reminders and Play Billing are live

**Collected:**

| Data type (Play category) | Collected | Shared | Optional | Purpose | Ephemeral | Deletable |
|---|---|---|---|---|---|---|
| Device or other IDs → the Web Push endpoint and keys (browser-issued, anonymous) | Yes | No | Yes (only if the user turns reminders on) | App functionality (delivering reminders) | No (stored until the user turns reminders off) | Yes: the Settings toggle deletes it from the server |
| Location → Approximate location (home-city coordinates rounded to 0.1°, about 11 km, with time zone; a listed city's coordinates, never the device position) | Yes | No | Yes | App functionality (festival dates depend on local sunrise) | No | Yes (same toggle) |
| App activity → App interactions (counts of opens and muhurat searches) | Yes | No | No (required) | Analytics | No | Not tied to a person: daily totals only, nothing to delete per user |
| App info and performance → Diagnostics (a count of errors, one per page load) | Yes | No | No (required) | Analytics | No | Not tied to a person |
| Location → Approximate location (country only, read by the counter from the request; no coordinates) | Yes | No | No (required) | Analytics | No | Not tied to a person |
| Personal info → none (no name, email, phone) | No | | | | | |
| Financial info → **Purchase history** (per device id: product, Play order id, time of purchase, Family plan end date; the purchase token only as a one-way hash; Google's refund/renewal notices with the token hashed; a log of claim times, deleted after 90 days) | **Yes** | No | Yes (only on purchase) | App functionality (unlocking and restoring the purchase, refunds) | No | Yes: Settings → "Delete my data" deletes the rows for this device id |
| Device or other IDs → the random device UUID sent with a purchase | Yes | No | Yes (only on purchase) | App functionality (unlocking the purchase) | No | Yes (same button) |

Language, region preset and reminder topics are also sent with the subscription; they are app settings, not a Play data
category, and are listed in `privacy.html` anyway.

The three Analytics rows are the same anonymous counts as in (a); keep them in (b).

**Shared:** nothing is shared with third parties. Google Play (billing) and the push service (Google FCM for Chrome on
Android) act as processors for their own functions.

**Security practices:** encrypted in transit (HTTPS/TLS) · users can request deletion (Settings: the reminders switch and
"Delete my data"; or the support email) · data is not collected for advertising · no account.

The website (not the Play app) also sends the device id and a purchase code to Stripe as payment metadata, and the
Worker sees the buyer's email in Stripe's answer without storing it. Stripe is never used inside the Play app, so this
is not part of the Play form; it is in `privacy.html`.

## Content rating (IARC questionnaire)

Category: **Utility, productivity, communication or other**. Answer **No** to every item below:

| Question | Answer |
|---|---|
| Violence, blood, gore | No |
| Sexuality, nudity | No |
| Profanity, crude humour | No |
| Drugs, alcohol, tobacco | No |
| Gambling (simulated or real) | No |
| Fear / horror themes | No |
| Does the app allow users to interact or exchange content with other users? | No (no chat, no user-generated content, no social) |
| Does the app share the user's location with other users? | No |
| Does the app allow users to purchase digital goods? | **Yes** (the Muhurta Report and the Family Annual plan, through Google Play Billing only) |
| Does the app allow real-money gambling or transactions outside Google Play? | No |
| Does the app contain ads? | No |
| Miscellaneous: is it a web browser or search engine? | No |

Expected rating: Everyone / PEGI 3 / IARC "all ages" (the app is still declared 18+ as its target audience, below).

## Target audience and content

- Target age groups: **18 and over** only. Not designed for children; not a "Designed for Families" app.
- "Could the app unintentionally appeal to children?" No (text-heavy calendar and almanac).
- Astrology: no outcome promises anywhere in the listing or the app; the copy says "shortlist, not a prediction".

## Other declarations

| Declaration | Answer |
|---|---|
| Ads | No, the app does not contain ads |
| Government app | No |
| News app | No |
| COVID-19 contact tracing or status | No |
| Financial features | None (no loans, no payments outside Play) |
| Health | Not a health app; no health data |
| Data deletion | Deletion available in-app (Settings) and by email (office@sakredstudio.ca) |
| App access | All features available without login; no credentials needed for review |
| Privacy policy URL | https://shubhdate.sakredstudio.ca/privacy.html |
