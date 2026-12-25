# Plan updates, reminders, the word of the day

## The plan file (js/plan.js)

A plan is a small JSON file that sets how many cards finish a day, the lesson time and its meeting link, days off from
new cards, and the reminder switches. It is **private** — it holds a meeting link and dates — so it never goes in this
repository. The shape, with placeholders:

```json
{
  "v": 1,
  "rev": 1,
  "floor": 5,
  "lesson": { "weekday": 4, "time": "18:00", "tz": "America/New_York", "link": "https://…", "paused": false },
  "off": [{ "start": "YYYY-MM-DD", "end": "YYYY-MM-DD" }],
  "reminders": { "cards": true, "lesson": false },
  "links": { "forge": true }
}
```

- `rev` goes up with every new plan; the app only offers one higher than the last it applied. Every part is optional.
- `floor`: cards that finish a day. A change is dated (`settings.floors` in the progress data), so it counts from the
  day it is applied and earlier days keep what they earned.
- `lesson`: the class keeps its own time zone; the app shows it in the phone's. `link` puts a Join button on Home and
  Sessions. `paused` hides the next session and the lesson reminder.
- `off`: days with no new cards (reviews carry on, the daily reminder rests).
- `links.forge`: a "One PT exercise" button when a session ends, which opens the Forge app.

How it arrives: **Settings → Plan → Import plan file** (or Paste a plan), or — if a GitHub token with only the `gist`
scope is connected in Settings → Plan — as `canto-plan.json` in a secret gist, checked when the app opens and when you
come back to it. A file may be encrypted the same way as Forge's sync file (AES-GCM, PBKDF2-SHA256); the app asks for
the passphrase once and keeps it on the device. A newer plan shows a card on Home listing what it would change, with
**Apply** and **Not now**. Nothing changes silently, and the last plan can be undone from Settings. Card history is
never touched. What is applied lives in `localStorage['canto.plan']` on the device and is not part of the progress
export.

## Reminders (js/plan.js, android/…/Reminders.kt)

In the Android app the page sends the next 14 days of reminders through `window.CantoAndroid.reminders(json)` after
each change; the app keeps one inexact alarm (`AlarmManager.setWindow`) for the next one.

| Reminder | When | Skips itself when |
|---|---|---|
| Five cards | Once a day, 8:30 AM local | A card is graded that day (in the app or on the widget), or it is a day off |
| Lesson today | 9 AM local on the day of a lesson | Lessons are paused |

Only "Five cards" starts on. Everything is off until reminders are switched on in Settings, which is also when Android
asks for notification permission. At most one a day, none from 9 PM to 8 AM, "Pause for a week" on the notification,
silence after three in a row with the app never opened, a channel per kind, and the alarm is set again after a
restart, an update, and a clock or time-zone change.

## Word of the day

One word a day from the words that make word cards, the same on every device for a given date, and every word comes
up once before any repeats (`Canto.plan.word(date)`). It shows on Home, and the Android app has a second home-screen
widget for it (`WordWidget`): characters, Jyutping, meaning and, when there is a short one, a sentence the word
appears in. The page hands the app the next 30 days of words, so the widget changes each morning with the app closed.

## Opening the other app

`canto://<route>` opens the Android app on that page (`canto://review` is what Forge's "Canto: 5 cards" row uses).
