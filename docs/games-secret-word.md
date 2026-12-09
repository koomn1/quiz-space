# كلمة السر (secret word)

A word-search game inside the arcade. Find every listed word on a 7×7 grid; the
letters that no word uses spell the secret word. Finding words reveals the
secret one letter at a time.

## Rules

- 7×7 grid, 12 words per level, 120 seconds, one hint per tap that costs 20 points.
- Words run in all eight directions. Tap the first letter, then the last.
- Each word found pops its cells in the order of the word and ticks it off the list.
- The secret word is revealed one letter per word found, plus one per hint.
- When the last word falls, the leftover letters fly into the secret slots, the
  secret word shows, and the run is scored.

## Scoring

`wordsFound × 25 + secondsLeft × 2 + 150 (secret solved) − 20 × hints`.

Rewards come from `summarizeSecretWordRun`: coins and XP scale with the score.

## Engine (`src/lib/secretWordEngine.ts`)

- Five categories (`فواكه`, `حيوانات`, `بلدان عربية`, `علوم`, `لغة عربية`), each with
  its own word bank and secret words.
- `buildSecretWordLevel(date, levelIndex, categoryId?)` packs the grid
  deterministically for a date and level, then fills the unused cells with the
  secret so the leftover cells always spell it.
- `wordBetween` resolves a pair of cells to a word, `wordCells` returns the path,
  `wordPoints` scores a single word.

## UI (`src/components/games/SecretWordGame.tsx`)

Petrol/teal/coral palette, Arabic RTL, Cairo. GSAP handles the per-cell pop, the
wrong-pair shake and the leftover-letters flight into the secret slots.

## Found-word colours

Every word carries its own hue, and the grid paints it as a translucent wash so
the letters stay readable and two words that cross show both. The wash runs from
faint at the word's first letter to strong at its last, so the colour also shows
which way the word runs. The word list uses the same colour per word, so a tint
on the grid maps to one line in the list.

## Levels

A run is a ladder of levels. The board opens at 6×6 and grows to 7×7 once, and
the word count climbs one per level and stops at twelve: 7, 8, 9, 10, 11, 12,
then twelve for every level after that. The topic changes every level and cycles
through the five categories, and each level carries its own backdrop (a wash and
a dot field in the topic's colour) so a new level opens like a new screen.

A run of levels counts as one of the day's three plays: only the first level
spends an attempt. The done screen shows the level's score, the run total, and a
button into the next level.

## The highlighter

Found words are marked the way a highlighter would mark them: one translucent
stroke per word, drawn from the word's first letter to its last, fading from
faint to strong so the direction stays readable. The strokes are measured off
the live cells, so they follow the word across the board, work in all eight
directions, and survive a resize. They sit over the letters with a screen
blend, which tints the cells without hiding the letters.

## Stars

A cleared level is worth one to three stars: three for a clean run, two with one
hint, one with two or more, none for a level left unfinished. Stars are shown on
the done screen and on the level's reward line.

Stars live on the database (see `supabase/migrations/20261209130000_secret_word_stars.sql`):
`award_secret_word_stars(level, stars)` caps at three a level and nine a day and
is idempotent per player, day and level, and `exchange_stars_for_coins(stars)`
trades a star for twenty coins through the existing coin grant. The game calls
both on demand: if the functions are not on the database yet the stars still
show and the exchange panel stays hidden, so nothing offers a tap that cannot
work.
