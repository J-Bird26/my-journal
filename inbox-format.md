# Writing to My Journal through the inbox folder (for Littlebird)

My Journal 1.9.0 and later watch the folder `%USERPROFILE%\MyJournalInbox` on the PC, which is `C:\Users\<your user name>\MyJournalInbox`. It works the same way as Nest's `NestInbox`.

- Drop one `.md` file or one `.json` file at the top level of that folder, not in a subfolder.
- My Journal adds the file as an entry right away while it's open or running by the clock. It saves through its normal save, so encryption and sync keep working. The phone gets the entry at its next sync.
- After adding a file, My Journal moves it to `processed\`. If it can't read a file, it moves it to `failed\` and writes a `.why.txt` file next to it with the reason.
- While My Journal is locked, files wait in the folder until it's unlocked. If it's closed, they wait until it starts.
- Give each file a unique name, for example `2026-12-14-083000-morning.md`.
- Files over 1 MB are refused.
- Entries that come in this way are marked 🐦 and tagged `littlebird`. Claude, ChatGPT and Gemini never see them unless you turn that on in Settings, ✨ AI tab, under Littlebird.
- My Journal never reads or searches Littlebird itself. Only Littlebird writes into this folder.

## .md format

The part between the two `---` lines says where the entry goes. Every field is optional. Everything after the second `---` line is the entry text. Headings (`## `), bullets (`- `), numbered lists and `**bold**` all work.

```
---
notebook: Daily Journal   # which notebook ("Daily" also works); otherwise the one set in Settings
title: Morning notes      # if left out, taken from the file name
date: 2026-12-14          # YYYY-MM-DD; today if left out
time: 08:30               # HH:MM, 24-hour clock; now if left out
mood: 4                   # 1 (awful) to 5 (great)
tags: work, family        # comma list
mode: new                 # new (default) or append
---
The text of the entry.
```

With `mode: append`, the text is added to the entry with the same title in that notebook on that date. If no title is given, it goes to that day's newest entry. If there's no such entry, a new one is made.

## .json format

A `.json` file uses the same fields, with the text in `"body"`. It can hold one object or a list of up to 200 objects:

```json
[
  { "notebook": "Gratitude", "title": "Three good things", "body": "- Sunshine\n- Coffee with Mom\n- A nap" },
  { "body": "Walked 3 miles.", "mood": 5 }
]
```

## Getting Littlebird's file into the folder

Littlebird doesn't save files on your computer by itself (checked 2026-12-14). Its Artifacts and Routines go to its Library and to email. So:

1. Ask Littlebird for a **Markdown artifact** that starts with the `---` lines above. A Routine can make one every day.
2. Open the artifact, use **download**, and choose **Markdown**.
3. Save it into `MyJournalInbox`, or drag it there from Downloads.
