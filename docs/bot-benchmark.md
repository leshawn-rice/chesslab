# Bot benchmark

How strong ChessLab's bots are and how they play. Made on December 29, 2026 by `scripts/report-bots.mjs` for version 0.9.0.

**What is missing:**
- The aim is ± 20 points for each bot in games between them, and ± 40 for those below 900. Not there yet: Iris, Otto, Vera, Soren, after 34,000 games. These four play the slowest games, up to 80 seconds each for Otto, so another 2,400 games would take about two and a half hours.
- With the opponents they have now, they would need this many games each: Iris about 1,900, Otto about 1,300, Vera about 1,300, Soren about 1,200.

## Results

| Bot | Rating in the app | Rating from games | Games | Moves like people rated |
| --- | ---: | ---: | ---: | ---: |
| Pip | 100 | -158 ± 37 | 6854 | 500 or less |
| Greta | 400 | 367 ± 34 | 12050 | 500 or less |
| Tilda | 650 | 664 ± 30 | 5006 | 500 or less |
| Milo | 800 | 897 ± 25 | 4331 | 640 (under 500 to 690) |
| Hugo | 1200 | 1286 ± 19 | 2182 | 1010 (950 to 1080) |
| Nadia | 1500 | 1514 ± 18 | 2258 | 1460 (1390 to 1520) |
| Iris | 1700 | 1709 ± 25 | 1224 | 1600 (1540 to 1670) |
| Otto | 1950 | 1955 ± 26 | 787 | 1990 (1910 to 2060) |
| Vera | 2050 | 2022 ± 23 | 1001 | 2140 (2070 to 2230) |
| Soren | 2150 | 2231 ± 25 | 794 | 2220 (2130 to 2290) |

- **Rating from games** comes from 34,000 games of the bots against each other, Maia and Stockfish at limited strengths. The ± holds with 95%, but only between these players. The scale is that of Stockfish's own strength setting, and it is not a rating against people.
- **Moves like people rated** compares moves with those of people on Lichess (rapid), in the same 4,401 positions for every bot. The range in brackets is chance in these positions only, with 95%. See the next section for the error of the method.

## How far off the comparison with people is

The tables come from 62,272 rated rapid games on Lichess that Stockfish had analyzed. They were tried on 453 players who were not used for the tables, with 20 games each. The estimate was typically 184 points off, and more than 434 off for one player in ten. How good somebody's moves are does not say more than that about their rating.

**Games that nobody had analyzed.** All the games behind the tables had been analyzed on Lichess, and people may pick special games for that. So 1,200 analyzed games and 1,135 others from November 2026, blitz and rapid with ratings from 800, were reviewed with the app's own Stockfish and compared at the same pace and rating. The analyzed games looked 28 points stronger, with a 95% range from 16 weaker to 82 stronger. That is no clear difference, but a small one is possible. `scripts/compare-analyzed.mjs` does this comparison.

People in the same positions as the bots, put into groups by their real rating:

| People rated | Average rating | Estimate from their moves | Winning chances lost per move | Blunders |
| --- | ---: | ---: | ---: | ---: |
| 400 to 799 | 623 | 500 or less | 10.5% | 17.9% |
| 800 to 1199 | 999 | 1050 (910 to 1230) | 6.6% | 9.3% |
| 1200 to 1599 | 1404 | 1340 (1140 to 1560) | 4.7% | 6.2% |
| 1600 to 1999 | 1796 | 1800 (1580 to 2020) | 3.8% | 4.2% |
| 2000 to 2399 | 2198 | 2360 (2180 to over 2500) | 3% | 2.8% |

**A good result with people does not prove that this works for bots.** Bots make other mistakes than people: a weak bot can play ten strong moves and then give its queen away. Only rated games against people can settle it.

## Method and limits

**Positions.** 4,401 positions from 1,467 games, all by players who were not used for the tables.
- Rating: spread evenly on purpose, with about 400 positions planned for each 200 points from 500 to 2500.
- Time control: 59% blitz and 41% rapid, as they came up. No bullet and no classical.
- Phase: at most one position from each third of a game, after the opening and before the game is decided. 48% are early, 39% middlegames and 13% endgames, so endgames are thin.
- Difficulty: not balanced, and not sorted into tactical and strategic. 14% come right after a mistake by the other side.

**Players.** Each player counts in the tables with at most five games, so that busy players do not decide what is usual. One player in eight is kept out of the tables for the check, and counts there once.

**Games between bots.** The openings are 12,623 different positions after four moves each, drawn at random from games between people. The same two bots play each one twice with colors swapped, and the ± treats such a pair as one result. The bots leave out their own favorite openings this way. Each game's seed is saved, so it can be repeated, except for Stockfish at limited strength and searches that run out of time.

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
| Stockfish at 1320 | 1320 | fixed | 1306 | 1480 (1390 to 1570) |
| Stockfish at 1450 | 1450 | fixed | 682 | 2210 (2120 to 2290) |
| Stockfish at 1600 | 1600 | fixed | 580 | 2310 (2220 to 2400) |
| Stockfish at 1750 | 1750 | fixed | 266 | 2500 or more (2360 to over 2500) |
| Stockfish at 1900 | 1900 | fixed | 367 | 2500 or more (2340 to over 2500) |
| Stockfish at 2050 | 2050 | fixed | 523 | 2500 or more |
| Stockfish at 2200 | 2200 | fixed | 440 | 2500 or more |
| Maia at 1200 | 1200 | 1284 ± 21 | 3762 | 1310 (1240 to 1400) |
| Maia at 1300 | 1300 | 1301 ± 18 | 3113 | 1380 (1300 to 1480) |
| Maia at 1400 | 1400 | 1385 ± 21 | 2226 | 1630 (1540 to 1730) |
| Maia at 1500 | 1500 | 1475 ± 20 | 2070 | 1810 (1730 to 1900) |
| Maia at 1600 | 1600 | 1611 ± 20 | 1718 | 2150 (2070 to 2240) |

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

Nothing changed by more than chance.

## Make it again

After a bot changes, run these from the project folder. They only measure what is new, save as they go, and can be stopped and started again. The first two need the sample of games from `scripts/sample-human-games.mjs`, which is not in the repository.

```
node scripts/measure-positions.mjs out/lichess-2026-11.jsonl --positions 4400
node scripts/measure-bots.mjs --maia --within 20 --weak 40 --workers 10 --minutes 420 --openings out/lichess-2026-08.jsonl --file out/pool.json
node scripts/report-bots.mjs
```

The tables for people are in `scripts/human-play.json`, made by `scripts/rate-play.mjs` from these files of the [Lichess database](https://database.lichess.org) (CC0):

| File | SHA-256 | Read from the start |
| --- | ---: | ---: |
| lichess_db_standard_rated_2026-02.pgn.zst | `feeffa53b5056b2776f8e2e6c638a83eaaa1d1ffbaa88f711299db6c2b156c01` | 0.8 GB |
| lichess_db_standard_rated_2026-05.pgn.zst | `249b4c13e92442ba6694d7f0bdb5b4639047bf74caba1611722a132a012ab294` | 0.8 GB |
| lichess_db_standard_rated_2026-08.pgn.zst | `6bf6fa8a5dee7bb81d1874ac312160060daf12f18a29dc2740a3bf6f5e5e6248` | 0.8 GB |
| lichess_db_standard_rated_2026-11.pgn.zst | `6e38c29d29932374257debcf3cf8aab1c19d4aa4f5cccb798a370b9771530774` | 4 GB |
