# The gauntlet's opponents

How strong the eight opponents are, and how often they make their typical mistake. Measured on 2026-12-31.

| Opponent | Rating in the app | Measured | Typical mistake | How often, compared with the same bot without it |
| --- | ---: | ---: | --- | ---: |
| Benny | 550 | 566 ± 49 | Leaves pieces unprotected | 4.3 times (2.5 to 10) |
| Cleo | 800 | 818 ± 56 | Overlooks threats of checkmate | 6.4 times (3.6 to 16) |
| Walt | 1000 | 1019 ± 59 | Walks into forks | 22 in 40 games, against none |
| Zara | 1250 | 1275 ± 35 | Leaves her king in the center | 1.6 times (1.3 to 2.0), and she castles in 12% of her games instead of 62% |
| Ivan | 1350 | 1364 ± 45 | Overlooks attacks along lines | 5.8 times (2.6 to 31) |
| Mabel | 1500 | 1524 ± 31 | Gets careless when she is ahead | 1.9 times (1.1 to 3.3) |
| Kofi | 1700 | 1685 ± 40 | Plays endgames badly | 2.7 times (2.0 to 4.0) |
| Ingrid | 1950 | 1939 ± 36 | Goes wrong under pressure | 2.8 times (1.8 to 5.6) |

- The ratings come from at least 300 games each against bots outside the gauntlet and Stockfish, not against people. Games between two of the eight do not count: Mabel won far more of them against Kofi than her other results predict. The ranges are 95% sure.
- For the typical mistakes, each opponent played 40 games (Cleo 100, Zara 200) against a copy of itself without the weak spot. The ranges are 90% sure. For Mabel, Kofi and Ingrid only the moves count in which they were ahead, in an endgame or under pressure.
- Cleo, Walt and Ivan show their typical mistake about once in two or three games, the others about once a game.

To measure again: `node scripts/measure-bots.mjs --gauntlet --maia --games 300 --file out/gauntlet-pool.json` and `node scripts/check-gauntlet.mjs`.
