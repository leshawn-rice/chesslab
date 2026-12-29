# Bot benchmark

How strong ChessLab's bots are and how they play. Made on December 29, 2026 by `scripts/report-bots.mjs` for version 0.9.0.

**What is missing:**
- The aim is ± 20 points for each bot in games between them. No bot is there yet, after 6,825 games. The run was stopped early because new versions of the bots are about to replace these.
- With the opponents they have now, they would need this many games each: Pip about 27,200, Greta about 11,200, Tilda about 9,300, Milo about 6,900, Hugo about 2,800, Nadia about 1,600, Iris about 1,600, Otto about 1,500, Vera about 2,200, Soren about 1,300.
- The widest ranges come from bots without an opponent close to them. A game that one side almost always wins says little about how far apart the two are.

## Results

| Bot | Rating in the app | Rating from games | Games | Moves like people rated |
| --- | ---: | ---: | ---: | ---: |
| Pip | 100 | -202 ± 136 | 588 | 500 or less |
| Greta | 400 | 350 ± 81 | 682 | 500 or less |
| Tilda | 650 | 620 ± 70 | 758 | 500 or less |
| Milo | 800 | 879 ± 60 | 764 | 640 (under 500 to 690) |
| Hugo | 1200 | 1287 ± 33 | 1042 | 1010 (950 to 1070) |
| Nadia | 1500 | 1508 ± 29 | 746 | 1460 (1390 to 1530) |
| Iris | 1700 | 1711 ± 33 | 594 | 1600 (1530 to 1670) |
| Otto | 1950 | 1942 ± 31 | 637 | 1990 (1900 to 2070) |
| Vera | 2050 | 2007 ± 37 | 635 | 2140 (2060 to 2220) |
| Soren | 2150 | 2236 ± 31 | 552 | 2220 (2130 to 2300) |

- **Rating from games** comes from 6,825 games of the bots against each other, Maia and Stockfish at limited strengths. The ± holds with 95%, but only between these players. The scale is that of Stockfish's own strength setting, and it is not a rating against people.
- **Moves like people rated** compares moves with those of people on Lichess (rapid), in the same 4,401 positions for every bot. The range in brackets is chance in these positions only, with 95%. See the next section for the error of the method.

## How far off the comparison with people is

The tables come from 62,272 rated rapid games on Lichess that Stockfish had analyzed. They were tried on 453 players who were not used for the tables, with 20 games each. The estimate was typically 184 points off, and more than 434 off for one player in ten. How good somebody's moves are does not say more than that about their rating.

People in the same positions as the bots, put into groups by their real rating:

| People rated | Average rating | Estimate from their moves | Winning chances lost per move | Blunders |
| --- | ---: | ---: | ---: | ---: |
| 400 to 799 | 623 | 500 or less | 10.5% | 17.9% |
| 800 to 1199 | 999 | 1050 (930 to 1200) | 6.6% | 9.3% |
| 1200 to 1599 | 1404 | 1340 (1140 to 1550) | 4.7% | 6.2% |
| 1600 to 1999 | 1796 | 1800 (1610 to 2000) | 3.8% | 4.2% |
| 2000 to 2399 | 2198 | 2360 (2140 to over 2500) | 3% | 2.8% |

**A good result with people does not prove that this works for bots.** Bots make other mistakes than people: a weak bot can play ten strong moves and then give its queen away. Only rated games against people can settle it.

## Method and limits

**Positions.** 4,401 positions from 1,467 games, all by players who were not used for the tables.
- Rating: spread evenly on purpose, with about 400 positions planned for each 200 points from 500 to 2500.
- Time control: 59% blitz and 41% rapid, as they came up. No bullet and no classical.
- Phase: at most one position from each third of a game, after the opening and before the game is decided. 48% are early, 39% middlegames and 13% endgames, so endgames are thin.
- Difficulty: not balanced, and not sorted into tactical and strategic. 14% come right after a mistake by the other side.

**Players.** Each player counts in the tables with at most five games, so that busy players do not decide what is usual. One player in eight is kept out of the tables for the check, and counts there once.

**Games between bots.** The openings are 3,084 different positions after four moves each, drawn at random from games between people. The same two bots play each one twice with colors swapped, and the ± treats such a pair as one result. The bots leave out their own favorite openings this way. Each game's seed is saved, so it can be repeated, except for Stockfish at limited strength and searches that run out of time.

**Thinking time.** Bots that think for a set time get more of it when many games run at once, so that they search as deeply as in the app.

Otto needs far more time than he gets to search to his full depth, so his strength depends on the computer. His numbers hold for a computer as fast as the one used here (Intel Core i7-11700K) with nothing else running. He is weaker on a slower one.

**What the ± leaves out.** It covers chance only. Stockfish's strength levels may be off themselves, and one number cannot say that a bot does better against some opponents than against others.

## How the bots play

| Bot | Winning chances lost per move | Stockfish's first choice | Blunders | Same move as the person | Opening | Middlegame | Endgame | Time per move while measuring |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Pip | 19.1% | 8% | 36.7% | 8% | 500 or less | 500 or less | 500 or less | under 0.01 s |
| Greta | 19.9% | 18% | 40.6% | 16% | 500 or less | 500 or less | 500 or less | under 0.01 s |
| Tilda | 11% | 20% | 18.2% | 17% | 500 or less | 500 or less | 500 or less | under 0.01 s |
| Milo | 8.6% | 26% | 14.4% | 23% | 500 or less | 730 | 720 | under 0.01 s |
| Hugo | 6% | 29% | 7.7% | 25% | 940 | 1110 | 1050 | under 0.01 s |
| Nadia | 4.4% | 37% | 4.9% | 31% | 1370 | 1600 | 1500 | 0.04 s |
| Iris | 3.9% | 38% | 3.7% | 30% | 1500 | 1750 | 1770 | 0.27 s |
| Otto | 2.9% | 41% | 2.1% | 33% | 1940 | 2050 | 2060 | 2.68 s |
| Vera | 2.7% | 45% | 2.2% | 33% | 2110 | 2210 | 2070 | 0.15 s |
| Soren | 2.4% | 46% | 1.9% | 34% | 2180 | 2300 | 2160 | 0.40 s |

A blunder gives up 20% of the winning chances or more. The columns for the phases are ratings of people whose moves are about as good there.

## Maia and Stockfish

| Bot | Rating in the app | Rating from games | Games | Moves like people rated |
| --- | ---: | ---: | ---: | ---: |
| Stockfish at 1320 | 1320 | fixed | 522 | 1480 (1390 to 1550) |
| Stockfish at 1450 | 1450 | fixed | 426 | 2210 (2120 to 2290) |
| Stockfish at 1600 | 1600 | fixed | 254 | 2310 (2240 to over 2500) |
| Stockfish at 1750 | 1750 | fixed | 180 | 2500 or more (2360 to over 2500) |
| Stockfish at 1900 | 1900 | fixed | 327 | 2500 or more (2340 to over 2500) |
| Stockfish at 2050 | 2050 | fixed | 261 | 2500 or more |
| Stockfish at 2200 | 2200 | fixed | 224 | 2500 or more |
| Maia at 1200 | 1200 | 1295 ± 30 | 934 | 1310 (1230 to 1390) |
| Maia at 1300 | 1300 | 1289 ± 37 | 994 | 1380 (1310 to 1470) |
| Maia at 1400 | 1400 | 1391 ± 32 | 892 | 1630 (1550 to 1750) |
| Maia at 1500 | 1500 | 1461 ± 28 | 918 | 1810 (1700 to 1920) |
| Maia at 1600 | 1600 | 1580 ± 36 | 720 | 2150 (2070 to 2250) |

| Bot | Winning chances lost per move | Stockfish's first choice | Blunders | Same move as the person | Opening | Middlegame | Endgame | Time per move while measuring |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Stockfish at 1320 | 4.8% | 34% | 6.5% | 22% | 1560 | 1390 | 1220 | 0.24 s |
| Stockfish at 1450 | 2.9% | 39% | 2.5% | 25% | 2220 | 2260 | 1840 | 0.18 s |
| Stockfish at 1600 | 2.5% | 39% | 1.6% | 24% | 2320 | 2320 | 2270 | 0.16 s |
| Stockfish at 1750 | 2.1% | 41% | 1.3% | 26% | 2500 or more | 2500 or more | 2280 | 0.16 s |
| Stockfish at 1900 | 2.1% | 42% | 1% | 26% | 2350 | 2500 or more | 2500 or more | 0.17 s |
| Stockfish at 2050 | 1.8% | 44% | 0.6% | 28% | 2500 or more | 2500 or more | 2500 or more | 0.15 s |
| Stockfish at 2200 | 1.7% | 43% | 0.5% | 27% | 2500 or more | 2500 or more | 2500 or more | 0.15 s |
| Maia at 1200 | 5.6% | 35% | 7.9% | 36% | 1410 | 1140 | 1680 | 0.02 s |
| Maia at 1300 | 5.3% | 36% | 7.5% | 38% | 1500 | 1200 | 1460 | 0.02 s |
| Maia at 1400 | 4.6% | 38% | 5.6% | 39% | 1750 | 1470 | 1570 | 0.02 s |
| Maia at 1500 | 4.1% | 40% | 5.4% | 41% | 1910 | 1610 | 1990 | 0.02 s |
| Maia at 1600 | 3.3% | 44% | 3.7% | 42% | 2270 | 1960 | 2020 | 0.02 s |

The Stockfish levels hold the scale of the games in place, so their rating is not measured.

## Changes since the last report

- Hugo went from 1187 to 1287 in games.

## Make it again

After a bot changes, run these from the project folder. They only measure what is new, save as they go, and can be stopped and started again. The first two need the sample of games from `scripts/sample-human-games.mjs`, which is not in the repository.

```
node scripts/measure-positions.mjs out/lichess-2026-11.jsonl --positions 4400
node scripts/measure-bots.mjs --maia --games 1600 --within 20 --minutes 420 --openings out/lichess-2026-08.jsonl --file out/pool.json
node scripts/report-bots.mjs
```

The tables for people are in `scripts/human-play.json`, made by `scripts/rate-play.mjs` from these files of the [Lichess database](https://database.lichess.org) (CC0):

| File | SHA-256 | Read from the start |
| --- | ---: | ---: |
| lichess_db_standard_rated_2026-02.pgn.zst | `feeffa53b5056b2776f8e2e6c638a83eaaa1d1ffbaa88f711299db6c2b156c01` | 0.8 GB |
| lichess_db_standard_rated_2026-05.pgn.zst | `249b4c13e92442ba6694d7f0bdb5b4639047bf74caba1611722a132a012ab294` | 0.8 GB |
| lichess_db_standard_rated_2026-08.pgn.zst | `6bf6fa8a5dee7bb81d1874ac312160060daf12f18a29dc2740a3bf6f5e5e6248` | 0.8 GB |
| lichess_db_standard_rated_2026-11.pgn.zst | `6e38c29d29932374257debcf3cf8aab1c19d4aa4f5cccb798a370b9771530774` | 4 GB |
