# Bot benchmark

How strong ChessLab's bots are and how they play. Made on December 29, 2026 by `scripts/report-bots.mjs` for version 0.10.0-dev.

**What is missing:**
- The aim is ± 20 points for each bot in games between them, and ± 40 for those below 900. Not there yet: Dana, Otto, Vera, Soren, after 73,539 games. Soren was measured last, with about 150 games against each of the five opponents nearest in strength.
- With the opponents they have now, they would need this many games each: Dana about 2,500, Otto about 2,000, Vera about 1,500, Soren about 1,700.

## Results

| Bot | Rating in the app | Rating from games | Games | Moves like people rated |
| --- | ---: | ---: | ---: | ---: |
| Pip | 100 | 55 ± 22 | 8708 | 500 or less |
| Greta | 400 | 394 ± 19 | 16236 | 500 or less |
| Tilda | 600 | 588 ± 19 | 28586 | 500 or less |
| Milo | 800 | 779 ± 19 | 36168 | 700 (640 to 750) |
| Rosa | 1000 | 992 ± 17 | 21965 | 910 (850 to 960) |
| Hugo | 1250 | 1250 ± 16 | 8053 | 1010 (950 to 1060) |
| Felix | 1400 | 1400 ± 19 | 2282 | 1150 (1090 to 1220) |
| Nadia | 1500 | 1502 ± 16 | 1950 | 1460 (1400 to 1530) |
| Iris | 1700 | 1680 ± 18 | 2130 | 1670 (1590 to 1740) |
| Dana | 1850 | 1826 ± 22 | 2034 | 1970 (1890 to 2050) |
| Otto | 1900 | 1898 ± 21 | 1782 | 1890 (1820 to 1970) |
| Vera | 2000 | 2011 ± 21 | 1360 | 2120 (2050 to 2200) |
| Soren | 2150 | 2165 ± 30 | 751 | 2130 (2060 to 2210) |

- **Rating from games** comes from 73,539 games of the bots against each other, Maia and Stockfish at limited strengths. The ± holds with 95%, but only between these players. The scale is that of Stockfish's own strength setting, and it is not a rating against people.
- **Moves like people rated** compares moves with those of people on Lichess (rapid), in the same 4,401 positions for every bot. The range in brackets is chance in these positions only, with 95%. See the next section for the error of the method.

## How far off the comparison with people is

The tables come from 62,272 rated rapid games on Lichess that Stockfish had analyzed. They were tried on 453 players who were not used for the tables, with 20 games each. The estimate was typically 184 points off, and more than 434 off for one player in ten. How good somebody's moves are does not say more than that about their rating.

**Games that nobody had analyzed.** All the games behind the tables had been analyzed on Lichess, and people may pick special games for that. So 1,200 analyzed games and 1,135 others from November 2026, blitz and rapid with ratings from 800, were reviewed with the app's own Stockfish and compared at the same pace and rating. The analyzed games looked 28 points stronger, with a 95% range from 16 weaker to 82 stronger. That is no clear difference, but a small one is possible. `scripts/compare-analyzed.mjs` does this comparison.

People in the same positions as the bots, put into groups by their real rating:

| People rated | Average rating | Estimate from their moves | Winning chances lost per move | Blunders |
| --- | ---: | ---: | ---: | ---: |
| 400 to 799 | 623 | 500 or less | 10.5% | 17.9% |
| 800 to 1199 | 999 | 1050 (900 to 1200) | 6.6% | 9.3% |
| 1200 to 1599 | 1404 | 1340 (1150 to 1530) | 4.7% | 6.2% |
| 1600 to 1999 | 1796 | 1800 (1630 to 2000) | 3.8% | 4.2% |
| 2000 to 2399 | 2198 | 2360 (2160 to over 2500) | 3% | 2.8% |

**A good result with people does not prove that this works for bots.** Bots make other mistakes than people: a weak bot can play ten strong moves and then give its queen away. Only rated games against people can settle it.

## Method and limits

**Positions.** 4,401 positions from 1,467 games, all by players who were not used for the tables.
- Rating: spread evenly on purpose, with about 400 positions planned for each 200 points from 500 to 2500.
- Time control: 59% blitz and 41% rapid, as they came up. No bullet and no classical.
- Phase: at most one position from each third of a game, after the opening and before the game is decided. 48% are early, 39% middlegames and 13% endgames, so endgames are thin.
- Difficulty: not balanced, and not sorted into tactical and strategic. 14% come right after a mistake by the other side.

**Players.** Each player counts in the tables with at most five games, so that busy players do not decide what is usual. One player in eight is kept out of the tables for the check, and counts there once.

**Games between bots.** The openings are 15,075 different positions after four moves each, drawn at random from games between people. The same two bots play each one twice with colors swapped, and the ± treats such a pair as one result. The bots leave out their own favorite openings this way. Each game's seed is saved, so it can be repeated, except for Stockfish at limited strength and searches that run out of time.

**Thinking time.** The characters stop after a set number of positions, so a slower or busier computer does not make them weaker. They also have a time limit in case a computer is very slow, and it is stretched here when many games run at once.

**What the ± leaves out.** It covers chance only. Stockfish's strength levels may be off themselves, and one number cannot say that a bot does better against some opponents than against others.

## How the bots play

| Bot | Winning chances lost per move | Stockfish's first choice | Blunders | Same move as the person | Opening | Middlegame | Endgame | Time per move while measuring |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Pip | 13.8% | 16% | 24.9% | 15% | 500 or less | 500 or less | 500 or less | under 0.01 s |
| Greta | 12.4% | 26% | 24% | 23% | 500 or less | 500 or less | 500 or less | under 0.01 s |
| Tilda | 10% | 22% | 16.7% | 20% | 500 or less | 500 or less | 500 or less | under 0.01 s |
| Milo | 8.2% | 27% | 13.4% | 24% | 620 | 790 | 750 | under 0.01 s |
| Rosa | 7.2% | 28% | 10.3% | 24% | 890 | 960 | 770 | under 0.01 s |
| Hugo | 6.2% | 29% | 8.1% | 25% | 900 | 1170 | 1000 | under 0.01 s |
| Felix | 5.5% | 31% | 7.1% | 25% | 1080 | 1280 | 1070 | 0.03 s |
| Nadia | 4.3% | 37% | 4.8% | 31% | 1400 | 1580 | 1440 | 0.02 s |
| Iris | 3.6% | 37% | 3.5% | 30% | 1570 | 1850 | 1700 | 0.08 s |
| Dana | 3.1% | 41% | 2.9% | 32% | 1980 | 2010 | 1790 | 0.06 s |
| Otto | 3% | 41% | 2.4% | 31% | 1790 | 2050 | 1930 | 0.15 s |
| Vera | 2.6% | 45% | 1.9% | 33% | 2040 | 2290 | 1980 | 0.12 s |
| Soren | 2.5% | 45% | 1.8% | 32% | 2080 | 2210 | 2180 | 0.35 s |

A blunder gives up 20% of the winning chances or more. The columns for the phases are ratings of people whose moves are about as good there.

## Maia and Stockfish

| Bot | Rating in the app | Rating from games | Games | Moves like people rated |
| --- | ---: | ---: | ---: | ---: |
| Stockfish at 1320 | 1320 | fixed | 2496 | 1480 (1390 to 1570) |
| Stockfish at 1450 | 1450 | fixed | 837 | 2210 (2100 to 2290) |
| Stockfish at 1600 | 1600 | fixed | 685 | 2310 (2210 to 2400) |
| Stockfish at 1750 | 1750 | fixed | 560 | 2500 or more (2350 to over 2500) |
| Stockfish at 1900 | 1900 | fixed | 557 | 2500 or more (2340 to over 2500) |
| Stockfish at 2050 | 2050 | fixed | 500 | 2500 or more |
| Stockfish at 2200 | 2200 | fixed | 259 | 2500 or more |
| Maia at 1200 | 1200 | 1278 ± 20 | 1674 | 1310 (1230 to 1390) |
| Maia at 1300 | 1300 | 1283 ± 16 | 1907 | 1380 (1290 to 1470) |
| Maia at 1400 | 1400 | 1391 ± 18 | 1876 | 1630 (1540 to 1740) |
| Maia at 1500 | 1500 | 1459 ± 17 | 1779 | 1810 (1720 to 1900) |
| Maia at 1600 | 1600 | 1616 ± 20 | 1941 | 2150 (2060 to 2230) |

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

- Pip has other settings, and went from -158 to 55 in games.
- Greta has other settings.
- Tilda has other settings, and is shown as 600 instead of 650, and went from 664 to 588 in games.
- Milo has other settings, and went from 897 to 779 in games.
- Rosa is new.
- Hugo has other settings, and is shown as 1250 instead of 1200, and went from 1286 to 1250 in games.
- Felix is new.
- Nadia has other settings.
- Iris has other settings.
- Dana is new.
- Otto has other settings, and is shown as 1900 instead of 1950, and went from 1955 to 1898 in games.
- Vera has other settings, and is shown as 2000 instead of 2050.
- Soren has other settings, and went from 2231 to 2165 in games.

## Make it again

After a bot changes, run these from the project folder. They only measure what is new, save as they go, and can be stopped and started again. The first two need the sample of games from `scripts/sample-human-games.mjs`, which is not in the repository.

```
node scripts/measure-positions.mjs out/lichess-2026-11.jsonl --positions 4400
node scripts/measure-bots.mjs --maia --within 20 --weak 40 --workers 10 --minutes 420 --openings out/lichess-2026-08.jsonl --file out/pool.json
node scripts/report-bots.mjs
```

The tables for people are in `src/shared/human-play.json`, made by `scripts/rate-play.mjs` from these files of the [Lichess database](https://database.lichess.org) (CC0):

| File | SHA-256 | Read from the start |
| --- | ---: | ---: |
| lichess_db_standard_rated_2026-02.pgn.zst | `feeffa53b5056b2776f8e2e6c638a83eaaa1d1ffbaa88f711299db6c2b156c01` | 0.8 GB |
| lichess_db_standard_rated_2026-05.pgn.zst | `249b4c13e92442ba6694d7f0bdb5b4639047bf74caba1611722a132a012ab294` | 0.8 GB |
| lichess_db_standard_rated_2026-08.pgn.zst | `6bf6fa8a5dee7bb81d1874ac312160060daf12f18a29dc2740a3bf6f5e5e6248` | 0.8 GB |
| lichess_db_standard_rated_2026-11.pgn.zst | `6e38c29d29932374257debcf3cf8aab1c19d4aa4f5cccb798a370b9771530774` | 4 GB |
