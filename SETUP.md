# My Journal: setup guide

Version 1.16.0 · for Windows PC and Android phone

My Journal is a private journal with notebooks (Gratitude, Daily, Nightly and your own), photos, mood and activities, a symptom log, reminders, streaks, a calendar view and an optional AI that writes you a gentle reflection on each entry. Everything stays on your own devices unless you turn on sync or backups.

## 1. Install on your Windows PC

1. Download the Windows zip (for example **MyJournal-Windows-1.16.0.zip**) from this repository's **Releases** page, or build it yourself (see the README).
2. Right-click it and choose **Extract All**, then open the folder.
3. Double-click the **MyJournal-Setup** .exe inside.
4. If Windows shows a blue "Windows protected your PC" box, click **More info**, then **Run anyway**. (It shows this because the app isn't from the Microsoft Store.)
5. My Journal opens when it's done, and it adds a shortcut to your desktop and Start menu.

## 2. Install on your Android phone

1. Download the Android app (for example **MyJournal-1.16.0.apk**) on the phone.
2. Tap the downloaded file to open it.
3. If the phone asks, allow **Install unknown apps** for your browser or the Files app, then go back and tap **Install**.
4. Open **My Journal** from your app list.

Updates install right over the old app, and your entries stay.

## 3. Choose your AI (optional)

The AI is optional. The journal works fully without it.

1. Open **Settings**, then the **✨ AI** tab.
2. Pick **Claude**, **ChatGPT** or **Gemini**.
3. Paste a key for the one you picked:
   - **Claude:** sign in at console.anthropic.com, go to **API keys**, and create a key.
   - **ChatGPT:** sign in at platform.openai.com, go to **API keys**, and create a key.
   - **Gemini:** sign in at aistudio.google.com/api-keys with your Google account and create a key. For a journal, turn on billing for it: with a free key, Google may use what you send to improve its products, and people may read it.
4. Pick a personality for the AI (Gentle friend, Calm listener, Wise mentor, Upbeat coach and more).

Good to know: a Claude Pro, ChatGPT Plus or Gemini app subscription does **not** cover this. These keys are pay-as-you-go (Gemini's also has a free limit), and the AI company bills you directly. A reflection usually costs a few cents. Add a small amount of credit (for example $5) and set a monthly limit on the company's billing page. Your key is stored protected on your own device only.

Once it's set up, tap **✨ Reflect** on an entry to get a reflection and a follow-up question. **Insights** can also look for patterns over time, and the ✨ button on tags suggests tags for you. You can also **ask your journal** a question or get a **weekly recap** (see section 7).

## 4. Littlebird (optional)

If you use Littlebird (it needs a Plus plan or higher), My Journal can **send** entries into it. It only sends. It never reads anything back from Littlebird, and nothing from Littlebird is ever given to the AI.

1. **Settings**, then the **✨ AI** tab, then **Littlebird**, then **Connect**.
2. Sign in to Littlebird in the window that opens, and approve.
3. Tap **Test it** to check.
4. On any entry, tap **🐦 Littlebird** to send that entry. Nothing is sent unless you tap it.

### Littlebird writing into your journal (Windows PC)

Littlebird can also add entries to My Journal. It doesn't save files on your computer by itself, so you download what it writes into a special folder, and My Journal does the rest. This works on the PC. Your phone gets the entries the next time it syncs.

**Find the folder (once).** In My Journal, open **Settings**, then the **✨ AI** tab, and scroll to **Littlebird writing to your journal**. Tap **📂 Open the folder**. It's called **MyJournalInbox**, in your Windows user folder (C:\\Users\\*your name*\\MyJournalInbox). Here you can also pick the notebook that entries go to when Littlebird doesn't name one.

**Each time:**

1. In Littlebird, ask for a journal entry as a **Markdown artifact**. You can copy and change this request:

```
Make a Markdown artifact for my journal. Start it with exactly these lines, filled in:
---
notebook: Daily Journal
title: (a short title)
date: (today, like 2026-12-14)
mood: (1 to 5, only if I said how I feel)
tags: (a few words, separated by commas)
---
Then write the entry in first person, using only what I told you: (what you want in it)
```

2. Open the artifact and use the **download** option in its preview. Choose **Markdown**.
3. Save the file into **MyJournalInbox**. If it lands in Downloads instead, drag it into the MyJournalInbox folder.
4. Within a few seconds, My Journal adds it as an entry marked 🐦 and shows a little message. The file moves into the folder's **processed** folder. If something in it was wrong, the file goes to **failed** with a note saying why.

**Good to know:**

- Every line between the two `---` lines is optional. Leave out the notebook and it uses the one you picked in Settings. Leave out the date and it uses today.
- To add to an entry you already have instead of making a new one, add the line **mode: append** with the same title and date.
- A Littlebird **Routine** can make a new Markdown artifact every day (for example, an end-of-day summary). Download it the same way.
- My Journal never reads or searches Littlebird. It only takes the files you put in the folder.
- Entries Littlebird writes aren't sent to Claude, ChatGPT or Gemini unless you tick **Let … read entries Littlebird wrote** in the same Settings area.
- If My Journal is closed or locked, files wait in the folder until it's open again. To check right away, tap 📥 Check now in the same Settings area.

## 5. Sync and backups

Open **Settings**, then the **Backup** tab, and pick where your journal goes.

| Option | Works on | Best for |
| --- | --- | --- |
| **OneDrive** | Windows PCs only | Easiest if you use OneDrive and only need your PCs |
| **Google Drive** | PC and phone | Backups to Google Drive |
| **Synology** | PC and phone | If you have a Synology NAS |
| **Backup file** | PC and phone | A single file you save yourself, any time |

**OneDrive (PC):** sign in to OneDrive in Windows first (the cloud icon by the clock). Then pick **OneDrive** in My Journal and turn on sync. Tap **Back up to OneDrive every day too** for daily backups. OneDrive can't sync to a phone.

**Google Drive (PC backups, easiest way):** install Google's free **Google Drive for desktop** and sign in. Then in My Journal tap **Find my Google Drive**. Backups land in your Drive.

**Google Drive sign-in (PC and phone sync):** this needs your own free Google Cloud "OAuth client". It's a fussy, technical setup, and Google may block it until the app is verified. If you want PC-and-phone sync, see Google's OAuth client steps under **Show me how** in the app.

**Synology:** type the Synology address, your user name and password, and the folder (for example home/MyJournal), then **Connect and test**. Tap **Show me how** if the Synology still needs WebDAV turned on.

**Backup file:** tap **Save a backup file** any time to keep a copy in Downloads. **Restore from a file** brings a journal back, and it keeps your current journal as a safety copy first.

After sync is on, the **🔄** button at the top syncs right away.

## 6. Password lock (recommended)

In **Settings**, turn on the password lock. Your entries, photos and voice notes are then encrypted on your device and in your backups. You'll get a **recovery key**: write it down and keep it somewhere safe. Without your password or the recovery key, nobody can open your journal.

## 7. Everyday use

- **New entry:** tap **+**, pick a notebook, and write. Add photos, mood, activities and a voice note if you like.
- **Templates:** Gratitude and Nightly notebooks start with simple prompts. Change them in **Settings**.
- **Guided routines:** morning and evening routines walk you through a few questions.
- **Reminders:** set daily nudges for each notebook in **Settings**.
- **Share:** the share button sends an entry to any app on your phone or PC.
- **Export:** save entries as a PDF from the entry menu.

### Choose what's on Home

Tap **✏️ Edit** at the top of Home. Use the arrows to change the order, **✕** to take a card off, and **Add** to pin another one: any notebook, or a part of Take a moment such as Calm sounds. You can also hide Ask your journal, Your week, On this day and Recent entries. Your choices sync to your other devices.

### How's your body?

Tap **Log** next to **How's your body?** on Home. Good day? Tap **Feeling fine** and you're done.

- Tap a round button to log it. Tap it again if it's stronger: mild, medium, strong. One more tap takes it off.
- **Your usual** shows the few things you log most. Everything else waits behind one line per group.
- **Same as the day before** copies yesterday, and the arrows take you to another day.
- **Customize** turns off groups you don't need. Nothing you already logged is lost.
- **Insights** shows your last 30 days and what tends to go along with a symptom, such as a short night. It's worked out on your own device. These are hints, not medical advice.

### Take a moment

Open **🌿 Take a moment** on Home for a few quiet minutes. It needs no account, no internet and no AI.

- **Breathe:** a circle and soft tones show when to breathe in and out.
- **Guided:** short sessions read out by your phone's or computer's own voice, such as a body scan or falling asleep. You can change the voice and speed in **Settings**, then the **✨ AI** tab.
- **Timer:** silence with a bell at the end, and along the way if you like.
- **Sounds:** rain, ocean, wind, brown noise or a warm hum. They fade out by themselves, or play until you stop them.

On the phone it's made to keep going when you turn the screen off. If it stops early, open your phone's **Settings > Apps > My Journal > Battery** and choose **Unrestricted**. Your quiet minutes sync with your other devices, and Insights can show whether a symptom comes up less on those days.

### Ask your journal

Type a question in the **Ask your journal** box on Home, or open **Memories** and tap **Ask**. For example: "When did I last feel this way?" The answer comes only from your entries, and the dates in it open the entries it came from. You can ask follow-up questions.

- Your question and the entries that fit it are sent to your AI when you press **Ask**. It costs more than a reflection, because it reads many entries. In a big journal it reads the best matches, not every entry, and says how many it read.
- Answers aren't saved. Tap **Copy** to keep one.
- Entries Littlebird wrote are left out, unless you allow them in **Settings**, **✨ AI**.

### Your week

Home shows your last 7 days: which days you wrote and your mood. Tap **✨ Write my recap** for a short look back at your themes, wins and mood. Recaps are saved, and older ones are under **Earlier recaps**.

### Bring in entries from Rosebud

If you used Rosebud before, you can bring your entries over. This works on the PC and the phone.

1. In Rosebud, export your data. You get one big Markdown (.md) file.
2. In My Journal, open **Settings**, then the **⚙️ General** tab, and tap **📥 Choose your Rosebud file**.
3. My Journal shows how many entries it found and their dates. Pick the notebook they go in, whether to keep Rosebud's reflections, and which of its labels (topics, emotions, people) become tags.
4. Tap **Add**. Each entry lands on its own date. If you change your mind, tap **Undo** in the next window.

Good to know: only journal entries come over, not drafts, goals or reports. You can choose a newer export later, and entries that are already here are skipped. If you sync, do this on one device only and let sync bring the entries to the other. The file is read on your device and isn't sent anywhere.

## 8. Talk instead of typing

**Dictation.** In an entry, tap **🗣️** and start talking. The words appear as you speak.

- **Phone:** it uses your phone's own speech recognition. Tap **Stop** when you're done, or it stops on its own after a quiet spell. The first time, allow the microphone.
- **Windows PC:** it opens Windows voice typing (the same as pressing **Windows key + H**). Click the microphone in the voice bar to stop.

**Talk it out (voice call).** This is like a short phone call with your AI. It asks you a question out loud, you answer by talking, and when you hang up it writes the journal entry for you, in your own words.

1. Tap **📞 Talk it out** on Home (or inside any notebook) and pick a notebook.
2. Listen to the question, then just talk. When you pause, it answers and asks the next one.
3. Tap **Done talking** to move on sooner, or **🎤 Mute** to take a break.
4. Tap the red **End and save** button when you're finished. Your entry appears, with the full conversation tucked underneath. Change anything you like.

On a Windows PC you answer with Windows voice typing (**Windows key + H**) or by typing, and it sends when you pause. Change the voice and speed in **Settings**, then the **✨ AI** tab, under **Talk it out**. You can also turn off reading out loud and just read the questions.

Good to know: Talk it out needs the AI from section 3. Your words go to Claude, ChatGPT or Gemini so it can answer, the same as reflections, and nothing is saved until you end the call.

## 9. If something goes wrong

- **The AI says the key is wrong:** make a new key and paste it again. Check you have credit on the AI company's billing page.
- **Sync says it can't connect:** check the internet connection, then tap **🔄**. For Synology, tap **Connect and test** again.
- **Phone won't install the update:** delete nothing. Make sure you're opening the newest .apk. If it still refuses, save a backup file first, then uninstall and install again, and restore the file.


The exact format of inbox files is in [inbox-format.md](inbox-format.md).
