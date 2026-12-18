# Slay It

A one-handed personal workout log that runs in your phone's browser and installs like an app.

## Install on an Android phone

1. Open the app link in **Chrome**.
2. Tap the **⋮** menu, then **Add to Home screen** (or **Install app**).
3. Open Slay It from its new home screen icon. It works offline at the gym.

## What's in version 1

- Start, resume, repeat a routine, copy a past session or backdate a workout
- "Last time", optional targets (accept, edit, repeat or skip) and personal bests for every exercise
- Strength, bodyweight (added load or assistance), single-sided (left and right separately), timed holds, cardio with intervals, and rounds
- Machine settings kept separate from pounds, with gym, machine, seat, pin and handle remembered
- Rest timer with vibration, skip and add time; pause and resume; "Still training?" prompt that never discards a session
- Finish summary with times, duration, records, cardio minutes and the "Share of strength sets" muscle chart
- Calendar with training days and weekly minutes; exercise history with trend chart
- Left-side priority view for pinned single-leg exercises
- Guest mode, email sign-in with password reset, automatic sync, backup file, restore and CSV export

Scan machine (Add exercise → 📷 Scan machine): photograph a machine's name plate and the app reads the words on the phone (Tesseract, served from `public/ocr`, copied there by `scripts/copy-ocr.mjs` on dev and build). Photos are never uploaded or saved. Matching rules live in `src/lib/scanMatch.ts`.

Still to come: opt-in peer benchmarks.

## Turning on sign-in and sync (one time)

Sign-in and sync use Supabase (free plan). In a new Supabase project:

1. Run `supabase-setup.sql` in the SQL Editor. It creates one private table that only the signed-in person can read or write.
2. Under Authentication → URL Configuration, set the Site URL to the app's address.
3. Put the Project URL and publishable key into `src/supabase-config.ts`.

Until then the app works fully as a guest on the phone. Note that free Supabase projects pause after a week with no activity; restoring from the Supabase dashboard brings them back with data intact.

## For developers

```
npm install
npm run dev     # local dev server
npm test        # logic tests, including the spec's example checks
npm run build
```

Every push to `main` builds and deploys to GitHub Pages.
