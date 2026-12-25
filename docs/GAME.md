# The game (Journey)

Same model as Forge: XP, levels and titles, a streak with freezes, daily and weekly quests, an epic quest per unit, stats and achievements. Everything is computed from what the app already stores — card schedules, the per-day activity log, exercise answers, dialogue practice and lessons — so existing history counts, and nothing is double-counted. `progress.seen` only remembers what has already been celebrated. Code: `js/game.js` (rules), `js/journey.js` (page).

## XP

| Action | XP |
|---|---|
| Card graded (flashcards, quiz, quick quiz, widget Grade) | 2 |
| New word learned (a card's first grade) | 5 |
| Quiz answer: right / close (tones off) / wrong | 4 / 2 / 1 |
| Typed answer with every tone right | +2 |
| Exercise item finished | 5 |
| Dialogue run-through or role-play, every line revealed (once a day per dialogue) | 15 |
| Lesson marked done in Sessions | 50 |
| Daily quest / every quest of the day done | 20 / +40 |
| Weekly quest / all five (perfect week) | 60 / +120 |
| Unit epic steps | 30–150 each |
| Achievements | 10–400 each |

Days before the game started only have review counts, so they earn the per-card XP; words already learned earn their +5 as "earlier" XP.

## Levels and titles

Level *n* needs 100 × (*n*−1)² XP. Titles: 1 Newcomer 新手, 5 Tourist 游客, 10 Neighbour 街坊, 15 Regular 熟客, 20 Local 本地人, 25 Chatterbox 吹水佬, 30 Storyteller 讲古佬, 40 Scholar 学者, 50 Master 师傅, 65 Legend 传奇, 80 Mythic 神级.

## Streak

A day is active once you grade or answer 5 cards (10 before 2026-12-25), finish 3 exercise items, practise a dialogue or have your lesson. Every 7 active days banks a freeze (max 2); a missed day spends one instead of breaking the streak. Coming back after 4+ days earns the Comeback achievement.

## Quests

- **Daily**: 5 cards. Any card answered counts: a flashcard grade, a new word, a quiz answer, a quick quiz, a grade made on the Android widget (counted on the day it was made). Five finish the day; the home screen then shows nothing left to do, and more cards are only an offer. The daily review cap (30 by default) is still the ceiling.
- **Extra daily quests** (optional, off by default; Settings → "Extra daily quests", targets beside it): review 20 cards, learn 10 new words (met automatically when nothing new is left), answer 15 quiz questions, clear your due cards. Each day remembers whether they were on, so switching them off later takes nothing back.
- **Weekly** (Monday–Sunday): study 3 days; answer 60 quiz questions at 80%+; practise 2 dialogues; do 10 exercise items; have your lesson.
- **Unit epics**, one per unit with flashcards: meet every Set 1 word, every Set 2 word, the unit's particles (and numbers in Unit 2); practise every dialogue; finish every exercise; ace a unit-only quiz (20+ questions, 90% right first time); 80% of the unit's word cards mature.

## The five-card day and older history

The rules above apply from 2026-12-25 (`FIVE_FROM` in `js/game.js`). Because the game is recomputed from stored history, every rule that changed is gated on the date, so nothing already earned moves: a day before that date still has the four old daily quests, needs 10 answers to count toward the streak, and keeps its XP; a week that ended before it still asks for 5 study days. The week that contains the date, and every later one, asks for 3.

From the same date each day's log also counts cards answered (`activity[date].n`), so a quiz answer that reschedules its card is one card, not two.

## Stats

Vocabulary, Particles and Numbers grow as their cards are learned and mature (each deck reaches about level 20 when fully mature). Tones grow with typed answers where every tone is right; Dialogue with run-throughs and line cards; Grammar with exercise items and grammar-example cards.

## Celebrations

Level-ups, achievements, epic steps and perfect days/weeks pop a card with confetti; quests finished show a toast. They wait until a flashcard session or quiz ends so they never interrupt an answer. The first time the game loads, one card summarises what your history already earned.
