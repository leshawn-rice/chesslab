# Changelog

What is new in each version. The Release workflow puts the part about a version on its page on GitHub.

## 0.15.0

The coach repeats itself far less, and it names the opening you are playing.

- The coach has many more ways to open a comment: 15 each for the best and for good moves, and 7 or 9 each for inaccuracies, mistakes, missed wins and blunders. There were three of each. ChessLab records the new lines in the background the first time the coach is open, which takes a few minutes. After that, no line comes back within that many moves.
- When a move reaches an opening or variation that has a name, the coach says which: "That move opens the Italian Game." It works for openings reached by another order of moves, too. Asked what opening a game is, it knows all 3,000 or so names and not only the best known. The voices say about 30 more names of players and openings the right way.
- The sidebar no longer shows a number next to Puzzles. It was the number of missed puzzles ready for another try, which is still on Home and in the list on the Puzzles page.
- Because names are pronounced differently, ChessLab makes its recordings of the coach's voice again. It deletes the old ones once, when it first starts after the update.

You need Windows 10 or 11, Ubuntu 24.04 or another recent Linux system, 64-bit. The Windows installer is not signed, so Windows shows a warning: choose **More info**, then **Run anyway**. On Ubuntu, install the package with `sudo apt install ./ChessLab-0.15.0-linux-x64.deb`. On other Linux systems, make the AppImage executable with `chmod +x ChessLab-0.15.0-linux-x64.AppImage` and start it. Nobody has tried it on a real desktop yet. ChessLab does not start where the system forbids its sandbox, as Ubuntu does for an AppImage.

To update, save a backup in Settings and install the new version over the old one. Your games and settings stay. After that, versions before 0.11.0 can no longer open your data.

## 0.14.0

Playbooks that come with ChessLab, a new Coach page, and reviews that tell you about missed wins.

- 13 ready-made playbooks with 52 lines: openings for White, defenses for Black, opening traps, first checkmates, and pawn and rook endgames. Read them, or practice them with the coach, who explains the moves. They are below your own playbooks and can be hidden. To change one, make a copy. They take the place of the example playbook. If you added that one, you keep it.
- The Coach page has a board that shows what you are about to play, suggestions that fit you, and a way back to an unfinished game with the coach. It remembers which color you chose last for a normal game, and how the coach plays and at what level. The coach's voice and language model are in Settings, under Coach.
- Reviews have two new labels. **Missed win** means that you let a checkmate in at most three moves go, or that a winning position is about even afterward although you lost no piece. **Book** means that the move follows a known opening. Games you have already reviewed get both without a new review, and the Statistics page counts missed wins. Accuracy is worked out as before.
- In reviews, and when you practice your own games, the coach says White or Black instead of "your opponent".
- The coach answers questions in a review without waiting for the engine to finish its own analysis, which could take more than 20 seconds.
- When the coach's language model fails or takes too long, you get the answer ChessLab has without it, and the reason the model gave none.
- Importing from Lichess works for people who play more than 1,000 games in a week. It used to get the same games again each time.
- When something cannot be saved or deleted, ChessLab says so. In a few places it said nothing before.
- A note on a move in your repertoire is no longer lost when you look at another move before saving it.
- "Next line" works in a repertoire that has only one line. A lesson about holding a draw no longer says that you are lost when you are winning. The Practice page is quicker when you have many games.
- Home names only your opponent when it suggests an imported game for a review.
- On a touchscreen, a long press marks a square red again.
- In a small window, the clock and the start button on the Play and Gauntlet pages can be reached without scrolling past every opponent.
- A download of the endgame tables that goes silent stops with a message after 30 seconds, and can be continued.

You need Windows 10 or 11, Ubuntu 24.04 or another recent Linux system, 64-bit. The Windows installer is not signed, so Windows shows a warning: choose **More info**, then **Run anyway**. On Ubuntu, install the package with `sudo apt install ./ChessLab-0.14.0-linux-x64.deb`. On other Linux systems, make the AppImage executable with `chmod +x ChessLab-0.14.0-linux-x64.AppImage` and start it. Nobody has tried it on a real desktop yet. ChessLab does not start where the system forbids its sandbox, as Ubuntu does for an AppImage.

To update, save a backup in Settings and install the new version over the old one. Your games and settings stay. After that, versions before 0.11.0 can no longer open your data.

## 0.13.0

Eight new opponents who play like people, a Statistics page that shows what you are good at, and notebooks that you can practice. They are now called playbooks.

- Notebooks are now called playbooks, and their chapters are called lines. Nothing you made is lost: everything in them is where it was. A line that ChessLab named "Chapter 1" keeps that name until you change it.
- The gauntlet, under Play: eight opponents who play like people, one after the other. Each has openings of its own and one kind of mistake that keeps coming back, such as leaving pieces unprotected or playing endgames badly. Beat one with White and with Black to get to the next. After a game you see how often the typical mistake came up and whether you punished it, with a lesson and puzzles about it.
- Settings are divided into sections, such as Appearance, Coach and Privacy, with a list to go between them.
- A line in a playbook can be practiced like a lesson. The coach plays the other side with the moves of your line, variations included, and reads out your notes. Moves that are not in the line, or that it marks as mistakes with ? or ??, are wrong and get another try, and a bar shows how far you are. At the end you can go on with the next variation, or play on against the coach. An exercise that has moves, and no goal of winning or drawing, is now practiced by playing those moves.
- Playbooks are easier to find your way around. A new line gets its title when you create it, its page says whether everything is saved, and the exercise and the PGN export have tabs of their own, so there is more room for the moves. Lines can be renamed in the list.
- A short tip shows up the first time you use playbooks, practice, statistics or the gauntlet, and stays away once you close it. These pages also have "How this works", and there is an example playbook to look at.
- The voice reads moves in notes better, such as "...d7-d6".
- When you practice mistakes from your own games, the answer now says what the strongest move does before it says what went wrong with yours. The coach's voice does the same.
- Statistics show your accuracy in the opening, in tactics, in strategy and in the endgame, now and over time, next to what is usual for your rating. The usual numbers come from 2,335 Lichess games.
- More on the Statistics page: how many of your moves are good, when in a game you make mistakes, how often you use your opponents' mistakes, win won positions and save lost ones, your score against stronger and weaker opponents, how your games end, and your puzzle rating over time. The page now has four parts.
- "What ChessLab sends, and when" in Settings now says everything an online model gets when you ask the coach a question. Since 0.12.0 that can include your last three questions with their answers, recent moves and the legal moves, and the page did not say so.

You need Windows 10 or 11, Ubuntu 24.04 or another recent Linux system, 64-bit. The Windows installer is not signed, so Windows shows a warning: choose **More info**, then **Run anyway**. On Ubuntu, install the package with `sudo apt install ./ChessLab-0.13.0-linux-x64.deb`. On other Linux systems, make the AppImage executable with `chmod +x ChessLab-0.13.0-linux-x64.AppImage` and start it. Nobody has tried it on a real desktop yet. ChessLab does not start where the system forbids its sandbox, as Ubuntu does for an AppImage.

To update, save a backup in Settings and install the new version over the old one. Your games and settings stay. After that, versions before 0.11.0 can no longer open your data.

## 0.12.0

The coach answers the question you asked, and drawing arrows works properly on Linux.

- The coach answers the question you ask. "Why isn't it better to move my knight forward?" now compares those moves with the best ones and says what is wrong with them, and "why?" is about what was said before. With a language model it also understands moves that are only described, such as "jump into the middle with it".
- When another move is as good as the best one, the coach says so.
- On Linux, drawing an arrow with the right button no longer marks its first square red.

You need Windows 10 or 11, Ubuntu 24.04 or another recent Linux system, 64-bit. The Windows installer is not signed, so Windows shows a warning: choose **More info**, then **Run anyway**. On Ubuntu, install the package with `sudo apt install ./ChessLab-0.12.0-linux-x64.deb`. On other Linux systems, make the AppImage executable with `chmod +x ChessLab-0.12.0-linux-x64.AppImage` and start it. Nobody has tried it on a real desktop yet. ChessLab does not start where the system forbids its sandbox, as Ubuntu does for an AppImage.

To update, save a backup in Settings and install the new version over the old one. Your games and settings stay. After that, versions before 0.11.0 can no longer open your data.

## 0.11.0

You can help get the bots' ratings right by sharing your games against them, "Played like" is more accurate, and the installer is smaller.

- You can share your finished games against the bots with ChessLab's developers, to help get the bots' ratings right. It is off until you turn it on. The page about it is under **Privacy** in Settings, in "What ChessLab sends, and when". It says what is sent, where and for how long, and shows each game's exact text for a day before it goes out.
- "Played like" in a review is closer to the players' ratings. It now compares each move with what people of every rating do in similar positions, from 62,272 Lichess games. A single game moves the number less than before.
- When the coach's setup finishes, its card can no longer say that the coach is off although it is on.
- The Windows installer is 9% smaller, and the `.deb` 10%. The app is only better compressed, so installing takes a few seconds longer.
- The tools that build ChessLab are up to date.
- Each release has one more file, `chesslab-shared-<version>.tgz`. It is for ChessLab's website, and the app does not need it.

You need Windows 10 or 11, Ubuntu 24.04 or another recent Linux system, 64-bit. The Windows installer is not signed, so Windows shows a warning: choose **More info**, then **Run anyway**. On Ubuntu, install the package with `sudo apt install ./ChessLab-0.11.0-linux-x64.deb`. On other Linux systems, make the AppImage executable with `chmod +x ChessLab-0.11.0-linux-x64.AppImage` and start it. Nobody has tried it on a real desktop yet. ChessLab does not start where the system forbids its sandbox, as Ubuntu does for an AppImage.

To update, save a backup in Settings and install the new version over the old one. Your games and settings stay. After that, older versions can no longer open your data.

## 0.10.0

The characters you play against have more personality, the coach can judge a position in more ways, more lessons say what they teach, and ChessLab can tell you when there is a newer version.

- Each character has favorite openings and a style of its own. Those up to Dana overlook certain kinds of moves, as people do. Rosa, Felix and Dana are new.
- The ratings of the characters come from many more games. Tilda is now shown as 600, Hugo as 1250, Otto as 1900 and Vera as 2000.
- The characters stop after a set number of positions instead of a set time, so they play as well on a slow computer as on a fast one. They also think no longer than their clock allows. From Felix up, they can checkmate a lone king with a queen or a rook.
- Ask the coach how safe a king is, who has more space, which squares are weak or which piece stands badly. It answers from the position on the board and gives its reasons.
- The coach checks which piece does what to which, so it no longer shows an explanation such as "your bishop took a pawn" when it took a knight. It also never says that a move was better than itself, which could happen on a busy computer.
- Weak spots and Statistics now count overloaded and deflected defenders: a piece that had to protect two things, or was lured or driven away from what it protected.
- A practice drill for pins and discovered attacks. You find them on the board without moving a piece.
- About 75 more lessons on tactics, openings and endgames say what you will learn, and their exercises are checked against that. Many lessons end with a position to play out against a bot.
- Fifteen more middlegame positions to play out, and four newer master games, from the world championships of 2021, 2023 and 2024.
- **Check for updates** in Settings tells you when there is a newer version and what is new in it. ChessLab asks only when you press the button.
- A high-contrast theme, under Theme in Settings.
- For Linux systems other than Ubuntu there is an AppImage, a single file that runs without being installed.
- Stockfish runs in a separate process of ChessLab, and ChessLab can no longer be used to run other programs' code as plain Node.
- A restored backup no longer decides which model files on your computer are used. You may have to choose a model again.

You need Windows 10 or 11, Ubuntu 24.04 or another recent Linux system, 64-bit. The Windows installer is not signed, so Windows shows a warning: choose **More info**, then **Run anyway**. On Ubuntu, install the package with `sudo apt install ./ChessLab-0.10.0-linux-x64.deb`. On other Linux systems, make the AppImage executable with `chmod +x ChessLab-0.10.0-linux-x64.AppImage` and start it. Nobody has tried it on a real desktop yet. ChessLab does not start where the system forbids its sandbox, as Ubuntu does for an AppImage.

To update, save a backup in Settings and install the new version over the old one. Your games and settings stay.

## 0.9.0

The coach is easier to set up and shows what its explanations rest on, there are more lessons and puzzles, and ChessLab now also runs on Linux.

- Set up a language model for the coach with one button. ChessLab picks a free one that suits your computer, downloads it, tries it and turns it on. You need no account or API key.
- Each explanation from the coach says whether ChessLab wrote it, whether a model's wording was checked, or whether nothing could check it. You can open the facts and Stockfish's lines behind it.
- The coach says so when it cannot judge something, such as a long-term plan or how safe a king is. Many more wrong explanations from a language model are caught before you see them.
- You can report a wrong explanation. Reports stay on your computer, and you can copy or delete them in Settings.
- The review has live engine lines. Click one to go on from there on the analysis board.
- Two new endgame courses with 14 lessons, 13 more endgame positions to play out, and six more master games.
- About 6,600 more puzzles, with eight new themes.
- **Find weak spots** checks your opening repertoire for likely moves you have no answer to and for moves that Stockfish doubts.
- Statistics count a mistake out of the chances there were to make it, show how sure the number is, and look back month by month.
- The weekly plan says why it recommends something, keeps your days off free, and shows earlier weeks.
- If your data is damaged, ChessLab leaves the file as it is and opens what it can. One damaged game, bot, linked account or other entry no longer hides the rest or spoils a backup.
- Every backup is read back right after it is written, and ChessLab tells you if it could not be restored.
- ChessLab runs on Ubuntu 24.04, from a `.deb` package. Local models on a graphics card are untested there.
- ChessLab is offered only under the AGPL. The separate paid license is gone.

You need Windows 10 or 11, or Ubuntu 24.04, 64-bit. The Windows installer is not signed, so Windows shows a warning: choose **More info**, then **Run anyway**. On Ubuntu, install the package with `sudo apt install ./ChessLab-0.9.0-linux-x64.deb`.

To update from 0.8.0, save a backup in Settings and install the new version over the old one. After that, 0.8.0 can no longer open your data.

## 0.8.0

The first version you can download from GitHub. ChessLab is an app for learning and playing chess, from the first moves to a rating of about 2000. It needs no account, and your games stay on your computer.

New since 0.7.0:

- Your double, a bot that opens the way you do and repeats your mistakes, so you can learn to punish them.
- Copies of other players, made from their games on Chess.com or Lichess or in a file.
- Any position in a notebook can become an exercise, with a goal and hints.
- New lessons about the board, the clock, ratings, and mate with bishop and knight, and six more openings. Many texts are corrected, and lessons keep asking for the move they are about.
- You can pause the voice and follow along in the text. Squares light up as they are named.
- Arrows and marks in notebooks can be drawn from the keyboard, and the board is larger in small windows.

You need Windows 10 or 11, 64-bit. The installer is not signed, so Windows shows a warning: choose **More info**, then **Run anyway**. To update, save a backup in Settings and run the installer over your old version.

A language model for the coach is optional and not included.
