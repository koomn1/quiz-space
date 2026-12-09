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
