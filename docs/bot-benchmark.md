# Bot benchmark

How strong ChessLab's bots are and how they play. Made on December 29, 2026 by `scripts/report-bots.mjs` for version 0.9.0.

**Still being measured:**
- Games between the bots: the aim is ± 20 points for each.
- Positions: 2650 of about 4,400.

## Results

| Bot | Rating in the app | Rating from games | Games | Moves like people rated |
| --- | ---: | ---: | ---: | ---: |
| Pip | 100 | too few games | 20 | 500 or less |
| Greta | 400 | too few games | 18 | 500 or less |
| Tilda | 650 | too few games | 20 | 500 or less |
| Milo | 800 | too few games | 34 | 620 (under 500 to 680) |
| Hugo | 1200 | 1187 ± 70 | 211 | 1030 (950 to 1120) |
| Nadia | 1500 | 1498 ± 51 | 220 | 1470 (1380 to 1560) |
| Iris | 1700 | 1689 ± 60 | 174 | 1590 (1490 to 1670) |
| Otto | 1950 | too few games | 18 | 1990 (1900 to 2110) |
| Vera | 2050 | too few games | 16 | 2140 (2050 to 2250) |
| Soren | 2150 | too few games | 14 | 2240 (2140 to 2350) |

- **Rating from games** comes from 718 games of the bots against each other, Maia and Stockfish at limited strengths. The ± holds with 95%, but only between these players. The scale is that of Stockfish's own strength setting, and it is not a rating against people.
- **Moves like people rated** compares moves with those of people on Lichess (rapid), in the same 2,650 positions for every bot. The range in brackets is chance in these positions only, with 95%. See the next section for the error of the method.

A bot needs 100 games with its settings of today to get a number. The ratings in the app come from an earlier, larger set of games.

## How far off the comparison with people is

The tables come from 62,272 rated rapid games on Lichess that Stockfish had analyzed. They were tried on 453 players who were not used for the tables, with 20 games each. The estimate was typically 184 points off, and more than 434 off for one player in ten. How good somebody's moves are does not say more than that about their rating.

People in the same positions as the bots, put into groups by their real rating:

| People rated | Average rating | Estimate from their moves | Winning chances lost per move | Blunders |
| --- | ---: | ---: | ---: | ---: |
| 400 to 799 | 623 | 500 or less | 11.1% | 19.4% |
| 800 to 1199 | 1012 | 1010 (820 to 1190) | 6.8% | 10.3% |
| 1200 to 1599 | 1405 | 1180 (980 to 1450) | 5.1% | 7% |
| 1600 to 1999 | 1811 | 1830 (1560 to 2070) | 3.6% | 4% |
| 2000 to 2399 | 2187 | 2390 (2180 to over 2500) | 2.8% | 2.1% |

**A good result with people does not prove that this works for bots.** Bots make other mistakes than people: a weak bot can play ten strong moves and then give its queen away. Only rated games against people can settle it.

## Method and limits

**Positions.** 2,650 positions from 884 games, all by players who were not used for the tables.
- Rating: spread evenly on purpose, with about 400 positions planned for each 200 points from 500 to 2500.
- Time control: 57% blitz and 43% rapid, as they came up. No bullet and no classical.
- Phase: at most one position from each third of a game, after the opening and before the game is decided. 49% are early, 39% middlegames and 12% endgames, so endgames are thin.
- Difficulty: not balanced, and not sorted into tactical and strategic. 14% come right after a mistake by the other side.

**Players.** Each player counts in the tables with at most five games, so that busy players do not decide what is usual. One player in eight is kept out of the tables for the check, and counts there once.

**Games between bots.** These games start from the first move with the bots' own openings, and the bots play both colors in turn. No seeds were saved.

**Thinking time.** These games ran several at a time on one computer, which may have cost the bots that think longest a little strength.

**What the ± leaves out.** It covers chance only. Stockfish's strength levels may be off themselves, and one number cannot say that a bot does better against some opponents than against others.

## How the bots play

| Bot | Winning chances lost per move | Stockfish's first choice | Blunders | Same move as the person | Opening | Middlegame | Endgame | Time per move |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Pip | 19.2% | 8% | 36.3% | 7% | 500 or less | 500 or less | 500 or less | under 0.01 s |
| Greta | 20% | 17% | 40.8% | 16% | 500 or less | 500 or less | 500 or less | under 0.01 s |
| Tilda | 11% | 19% | 18.5% | 17% | 500 or less | 500 or less | 500 or less | under 0.01 s |
| Milo | 8.7% | 25% | 14.2% | 23% | 500 or less | 680 | 670 | under 0.01 s |
| Hugo | 5.9% | 30% | 7.3% | 24% | 950 | 1190 | 910 | under 0.01 s |
| Nadia | 4.3% | 37% | 5% | 30% | 1370 | 1660 | 1400 | 0.04 s |
| Iris | 3.8% | 37% | 3.4% | 29% | 1490 | 1740 | 1690 | 0.21 s |
| Otto | 3% | 41% | 2.4% | 32% | 1960 | 2030 | 2060 | 1.19 s |
| Vera | 2.7% | 45% | 2.3% | 32% | 2140 | 2140 | 2160 | 0.13 s |
| Soren | 2.5% | 46% | 1.8% | 33% | 2230 | 2290 | 2160 | 0.33 s |

A blunder gives up 20% of the winning chances or more. The columns for the phases are ratings of people whose moves are about as good there.

## Maia and Stockfish

| Bot | Rating in the app | Rating from games | Games | Moves like people rated |
| --- | ---: | ---: | ---: | ---: |
| Stockfish at 1320 | 1320 | fixed | 94 | 1470 (1350 to 1590) |
| Stockfish at 1450 | 1450 | fixed | 104 | 2210 (2100 to 2330) |
| Stockfish at 1600 | 1600 | fixed | 85 | 2320 (2220 to over 2500) |
| Stockfish at 1750 | 1750 | fixed | 49 | 2500 or more (2370 to over 2500) |
| Stockfish at 1900 | 1900 | fixed | 14 | 2500 or more (2350 to over 2500) |
| Stockfish at 2050 | 2050 | fixed | 0 | 2500 or more |
| Stockfish at 2200 | 2200 | fixed | 0 | 2500 or more |
| Maia at 1200 | 1200 | too few games | 0 | 1280 (1180 to 1370) |
| Maia at 1300 | 1300 | too few games | 0 | 1460 (1320 to 1570) |
| Maia at 1400 | 1400 | too few games | 0 | 1600 (1480 to 1720) |
| Maia at 1500 | 1500 | too few games | 0 | 1830 (1700 to 1960) |
| Maia at 1600 | 1600 | too few games | 0 | 2150 (2020 to 2260) |

| Bot | Winning chances lost per move | Stockfish's first choice | Blunders | Same move as the person | Opening | Middlegame | Endgame | Time per move |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Stockfish at 1320 | 4.9% | 35% | 6.3% | 21% | 1530 | 1390 | 1390 | 0.18 s |
| Stockfish at 1450 | 2.9% | 38% | 2.4% | 25% | 2170 | 2370 | 1830 | 0.14 s |
| Stockfish at 1600 | 2.5% | 40% | 1.6% | 24% | 2330 | 2330 | 2190 | 0.13 s |
| Stockfish at 1750 | 2.1% | 41% | 1.1% | 26% | 2500 or more | 2500 or more | 2300 | 0.13 s |
| Stockfish at 1900 | 2.1% | 41% | 0.9% | 26% | 2360 | 2500 or more | 2320 | 0.13 s |
| Stockfish at 2050 | 1.8% | 45% | 0.6% | 28% | 2500 or more | 2500 or more | 2500 or more | 0.12 s |
| Stockfish at 2200 | 1.7% | 44% | 0.4% | 27% | 2500 or more | 2500 or more | 2360 | 0.12 s |
| Maia at 1200 | 5.7% | 34% | 8.2% | 35% | 1390 | 1090 | 1670 | 0.02 s |
| Maia at 1300 | 5.2% | 36% | 7.1% | 37% | 1570 | 1290 | 1630 | 0.02 s |
| Maia at 1400 | 4.7% | 38% | 5.7% | 39% | 1740 | 1430 | 1500 | 0.02 s |
| Maia at 1500 | 4.2% | 40% | 5.3% | 40% | 1910 | 1650 | 2090 | 0.02 s |
| Maia at 1600 | 3.3% | 43% | 3.6% | 41% | 2270 | 1940 | 2050 | 0.02 s |

The Stockfish levels hold the scale of the games in place, so their rating is not measured.

## Changes since the last report

This is the first report.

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
