# Canto

A personal study app for the Cantonese tutoring course (Dr. Candise Lin). Everything from the course PDFs — vocabulary, dialogues, grammar notes, exercises, the syllabus — transcribed into JSON and served as an installable web app.

**Live:** https://basdhaweio.github.io/canto/

**Android app:** https://github.com/basdhaweio/canto/releases/download/android-latest/canto.apk — the live site in a native shell, with a home-screen flashcard widget (flip, skip, grade; grades saved when the app next opens) and long-press shortcuts. See [android/README.md](android/README.md).

## What it does

- **Flashcards** with spaced repetition (SM-2). Scope by unit, section, or card type (word→meaning, meaning→word, grammar examples, dialogue lines). Modes: daily review (due + new), due only, new only, cram. Daily review is capped (30 a day by default, in Settings): a backlog is spread over the next days, most at-risk cards first, and new cards resume once it is cleared.
- **Quiz** where the app grades you: multiple choice or typed Jyutping, particles as fill-the-gap in course sentences. Right = Good, near miss (tones off) or 'I guessed' = Hard, wrong = Again; time taken is ignored; misses are counted per word and listed as Trouble words.
- **Journey** (gamified like Forge): XP and levels with Cantonese titles, a streak with freezes, a five-card day (answer 5 cards from any source and the day is done), weekly quests, an epic quest per unit, six stats, 34 achievements, an activity heatmap and celebrations. Rules in [docs/GAME.md](docs/GAME.md).
- **Dialogues** with read / run-through (English hidden) / role-play (your lines hidden) modes. Tap any word for its meaning and a quick quiz that feeds the schedule.
- **Grammar** notes per unit with every example from the slides; hide a column to test yourself, or drill the examples as cards.
- **Exercises** unit by unit, with answers where they follow from the slides (confidence marked), self-marking, saved answers.
- **Dictionary** across every unit (characters, Jyutping with or without tones, English), starred words.
- **Sessions** — the syllabus, homework episode questions with saved answers, "next session" prep on the home screen with the class time shown in the phone's time zone.
- **Home-screen widget** (KWGT on Android): flip cards, next card, and a Grade button that opens the card in the app. Setup in [docs/WIDGET.md](docs/WIDGET.md). Long-press the app icon for Review / Particles / Numbers / Dictionary shortcuts.
- Works offline once loaded (service worker); progress lives in the browser, with export/import to move between devices.

**Plan, reminders, word of the day** (docs/PLAN.md): a private plan file can set how many cards finish a day, the lesson time and its meeting link, and days off from new cards, and shows what it would change before anything is applied. The Android app can send a daily nudge while closed, and has a second home-screen widget with a word of the day.

## Layout

```
index.html, css/, js/     the app (vanilla JS, no build step)
data/index.json           list of units
data/units/unit-N.json    transcribed course content (see docs/CONTENT-SCHEMA.md)
data/syllabus.json        session plan + homework questions
tools/extract_pdf.py      PDF -> page images + text dump
tools/validate.py         checks every unit file (and that widget decks are current)
tools/build_widget.py     builds widget/*.json decks for the KWGT widget (docs/WIDGET.md)
android/                  the Android app (Kotlin WebView shell + native widget); CI builds the APK
js/native.js              the page's side of the Android bridge
docs/INGEST.md            how to add a new unit from a PDF
docs/GAME.md              XP, levels, streak, quests, achievements
docs/ROADMAP.md           what's planned next (notifications, AI, sync)
```

## Run locally

No Node needed:

```bash
python -m http.server 8080
```

then open http://localhost:8080/. (Opening `index.html` directly as a file won't work — `fetch` needs a server.)

## Adding a unit

See [docs/INGEST.md](docs/INGEST.md). Short version: extract the PDF with `tools/extract_pdf.py`, have Claude Code transcribe it against `docs/CONTENT-SCHEMA.md`, add it to `data/index.json`, run `tools/validate.py`, push.
