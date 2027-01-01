# My Journal

A private journaling app for Windows and Android.

- Notebooks (Gratitude, Daily, Nightly and your own), photos, templates and guided routines
- Mood, activities, tags, search, calendar, "On this day", streaks and a year in review
- Optional AI reflections with your own Claude, ChatGPT or Gemini key, and a "Talk it out" voice conversation
- Pick and order the cards on Home
- A quick body log: a few taps a day, how strong it was, and what tends to go along with it
- Take a moment: breathing, guided sessions, a quiet timer and calm sounds, all offline
- Ask your journal: a question in your own words, answered from your entries, with links to them
- Your week: a look back at the last 7 days on Home, with an optional AI recap
- Dictation on the phone and the PC
- Password encryption, PIN lock, PDF export, reminders
- Sync and backups through Synology, Google Drive or OneDrive, plus backup files
- Import from a Rosebud export: one Markdown file in, separate dated entries out
- Littlebird (write only) and an inbox folder that other apps can drop entries into

## Building

Windows installer: `npm ci`, then `npx electron-builder --win nsis --x64`.
Android: `KEYSTORE=... KS_PASS=... ./android/build.sh` (needs the Android SDK build tools).
The signing key is never stored in this repository.

See [SETUP.md](SETUP.md) for the setup guide and [inbox-format.md](inbox-format.md) for the inbox file format.
