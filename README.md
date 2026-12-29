# ChessLab

A Windows app for learning chess, from the first move to about 2000. It is free software under the AGPL, needs no account, and keeps your games and progress on your computer. Only the videos, online models and fetching your games from another site use the internet.

- **Lessons** where you move the pieces, with feedback on wrong tries and endings to play out.
- **Video courses** from strong teachers, with puzzles to match.
- **Bots**: ten of our own, from about 100 to 2150 and each with its own habits, Maia (a neural network that learned from games between people, from about 1200 to 1600), and Stockfish.
- **Doubles**: an opponent that opens the way you do, learned from your own games, with the opening mistakes it will repeat. You can also copy another player, from their public games on Chess.com or Lichess or from a PGN file. After the opening it plays at that player's strength, not in their style.
- **Your own bots**: any UCI chess engine, and any language model, run by ChessLab itself, by a local server, or online with your API key.
- **Puzzles**, about 18,000 from Lichess, that follow your rating and bring back the ones you miss. Choose them by theme, opening or difficulty, see why each solution works, and keep your own collections.
- **A plan for each week**: one thing to work on, the reason, and a few lessons, puzzles, positions and games for it. It comes from your own results, fits the time you have, and changes as you go. The Statistics page shows whether the mistakes you practiced come up less often afterward, next to ones you did not practice.
- **Notebooks** for your own study: chapters with moves, side lines, notes, signs and arrows, made by hand or added from a game review, a lesson, a puzzle, your repertoire or the analysis board. Any position in them can become an exercise with a goal and hints, to play out in Practice. They read and write PGN files.
- **Placement** for new players: a few rules questions and puzzles set a starting level. It can be skipped, and taken again in Settings.
- **Practice** built from your own games, puzzles and lessons: it names your weak spots and has you fix your own mistakes. It also has timed puzzles, an exercise in comparing moves and their answers before choosing one, sparring from just before your own mistakes, drills for spotting threats, seeing moves ahead, attacked squares, rebuilding a position from memory, square names, and knight and bishop routes, and an opening trainer that takes your own lines.
- **A coach** that plays at the level you pick, talks about every move, and is active in reviews and when you play on from one. Pick an opening, a position or a style for it to play. With a language model you can just say what you want to practice, and it explains more and answers questions. ChessLab works out the facts of each move with Stockfish and checks what the model says against them. The coach can speak, with voices that run on your computer. It stays silent in games against other bots.
- **Game review** with Stockfish: a summary of each side, comments from the coach, and your mistakes to try again. In **Settings** you choose between a fast, normal and deep look. Verdicts that a deeper look could change are marked as close calls.
- **Import** of your games from Chess.com and Lichess, or from any PGN file or text.
- **Keyboard play**: type a move such as `Nf3`, or move around the board with the arrow keys. Right-click a square to mark it red, or drag to draw an arrow.
- **An analysis board** with variations, live evaluation and the best three lines. Build a position by hand, or paste a FEN or PGN, then study it or play a bot from there.
- **Backup** of everything but API keys to one file, in Settings.

## Install it

Download `ChessLab-Setup-<version>.exe` from the [releases](https://github.com/leshawn-rice/chesslab/releases) and run it. It is not signed, so Windows shows a warning the first time: choose **More info**, then **Run anyway**. To update, run a newer installer over the old version. Your games and settings stay.

The installer includes Stockfish, Maia, llama.cpp and the coach voices. It leaves out language models, because they are large.

## Set up the coach

The coach works without a language model, with plain comments. With one, it understands requests in your own words, answers more freely and varies its comments.

The easy way is the **Set up the coach** button, on Home, on the Coach page and in Settings. ChessLab looks at your graphics card, memory and disk, and picks a model that suits them: Gemma 4 12B (7.0 GB) for graphics cards with 10 GB of memory or more, or Gemma 4 E4B (5.2 GB) for smaller cards and for computers with 12 GB of main memory but no such card. It downloads the file, checks it, tries it out and turns it on. You can pause the download and go on later, and nothing is downloaded before you press the button.

Under **Use another model, a server or an API key** you can choose something else:

- **A model file on your computer**, in GGUF format.
- **A local server** such as Ollama or LM Studio.
- **An online service**, with your own API key.

Choose the voice, its speed and the sounds under **Settings**.

## Import your games

Open **My games** and choose **Import**. Type your username on Chess.com or Lichess, or choose PGN files, or paste the text of a game. ChessLab sends only the username, and only when you ask for the games. Imported games can be reviewed and add to your practice. You can undo an import.

To copy another player, open **Play** and choose **Copy a player**. ChessLab then sends that player's username, reads their public games, and keeps the first moves of each on your computer, apart from your own games.

## Your data

Games, progress and settings are in `%APPDATA%\chesslab\chesslab.sqlite`. API keys are encrypted for your Windows account. The other data is not encrypted, so turn on device encryption in Windows if your computer could be lost.

Under **Privacy** in Settings you can read exactly what is sent to an online model, and turn the internet off for ChessLab. An engine you add is a separate program with full access to your files, so only add engines you trust.

**Settings** has **Backup**, which saves everything but API keys to one file that you can restore on any computer. You can protect the file with a password. To start over, choose **Clear progress** or **Clear everything** under **Reset ChessLab** in the same place. You can undo either one until you close ChessLab, but cleared API keys have to be entered again. Before restoring or clearing, ChessLab saves a copy of what you have now in `%APPDATA%\chesslab\backups`.

## Run it from the source

You need Node.js 22 or newer.

```powershell
npm install
node scripts/fetch-local-ai.mjs --model
node scripts/fetch-voice.mjs
npm run dev
```

The second line downloads llama.cpp and Google's Gemma 4 12B. Leave out `--model` to download only llama.cpp. The third downloads the voices. The Maia-3 network is made by `scripts/export-maia3.py`, with the package versions in `scripts/maia3-requirements.txt`. Without it, ChessLab uses Maia-2, made by `scripts/export-maia.py`.

If `npm install` skipped Electron's download, run `node node_modules/electron/install.js` once.

`npm run package` makes an installer in `release`.

## Add your own bots

Open **My bots**.

- **Chess engine**: choose any program that speaks UCI. To use Leela Chess Zero with a Maia-1 network, choose `lc0.exe` and add `--weights=C:\path\to\maia-1500.pb.gz` as an argument.
- **Language model, inside ChessLab**: choose any chat model in GGUF format. ChessLab starts llama.cpp when it is needed and stops it after ten quiet minutes.
- **Language model, on a local server**: start Ollama, LM Studio, vLLM or another server with an OpenAI-style address, then choose **Find models**.
- **Language model, online**: choose a service, paste your API key and choose a model. Windows encrypts the key for your user account, and ChessLab sends it only to that service.

The coach can use the same three kinds of model. ChessLab refuses a language model's illegal moves and asks again. After three bad answers it picks a move and tells you.

### Models tried on an RTX 3060 (12 GB)

Each model chose a move in 24 positions and wrote three coach comments. This is a rough comparison, not a rating.

| Model | Size | Legal on first try | Lost per move, on average | Time per move | As a coach |
| --- | --- | --- | --- | --- | --- |
| Gemma 4 12B (default) | 7.0 GB | 24 of 24 | 2.2 pawns | 0.3 s | Clearest, with small mistakes |
| Qwen3-8B | 5.0 GB | 24 of 24 | 2.7 pawns | 0.2 s | Mixed up threats and pieces more often |
| chess-commnet-qwen3-8b-ft | 5.0 GB | 22 of 24 | 3.6 pawns | 0.2 s | Short, with wrong claims |

For comparison, Pip loses about 2.7 and Nadia 0.6. Small language models are fun to play but are not strong.

## Tests

| Command | What it checks |
| --- | --- |
| `npm run typecheck` | Types |
| `npm test` | Rules engine, bots, courses, puzzles, ratings and storage |
| `npm run test:e2e` | The real app, clicked through. One test plays a YouTube video, so it needs the internet |

GitHub runs four workflows from `.github/workflows`. None of them uses secrets. Only the last step of a release may write, and only a version tag starts it, so a pull request never can.

| Workflow | When | What it does |
| --- | --- | --- |
| Tests | Every push and pull request | Type check, unit tests, a build, and a check that every file has a license |
| Dependencies | When packages change, and every Monday | Looks for known security problems and checks package signatures |
| Installer | When the version changes | Builds the installer, installs it on a clean Windows computer and runs the app tests there, apart from videos |
| Release | When a tag such as `v0.8.0` is pushed | Checks that the tag is on `main` and matches `package.json`, does everything the Installer workflow does, and publishes the installer with its checksum and the notes from `CHANGELOG.md` |

## Where things are

| Folder | Contents |
| --- | --- |
| `content/courses` | Courses, one YAML file each. Tests check that every position and move is legal, and that the positions show what each lesson claims. `scripts/check-lessons.mjs` asks Stockfish whether the answers are right |
| `content/practice` | Opening lines and positions to practice. `scripts/check-practice.mjs` checks them with Stockfish, and with `--changed` only what differs from `development` |
| `content/puzzles.csv` | Built by `scripts/fetch-puzzles.mjs` |
| `vendor/llama`, `local-ai` | llama.cpp and model files, from `scripts/fetch-local-ai.mjs`. Not kept in git |
| `models/voice` | The coach voices, from `scripts/fetch-voice.mjs`. Not kept in git |
| `models` | The Maia networks, built by `scripts/export-maia3.py` and `scripts/export-maia.py`. The `.onnx` files are not kept in git, and the installer contains only Maia-3 |
| `src/main` | Storage, bots and engines |
| `src/renderer` | The window |
| `src/shared` | Our own chess engine and logic used by both |

“Played like” in a review is a rough estimate from that game's moves, fitted to 540 Lichess games between people rated 400 to 2200. On other games it was typically off by about 350 points from the moves alone, too high for weak players and too low for strong ones. With a rating to start from it stays within about 150 points of it. Bot ratings are approximate. Those of our own bots come from about 1,500 games between them and Stockfish at set strengths (`node scripts/measure-bots.mjs` runs more), not from games against rated players. The lowest ones are the least certain.

## License

ChessLab's own code, lessons and artwork are under the GNU Affero General Public License, version 3 or later. See [LICENSE](LICENSE). You may use, change and share ChessLab, also commercially, if you share your source as that license requires.

To use ChessLab's own code in a closed-source product, you need a [separate paid license](COMMERCIAL-LICENSE.md).

The work of others keeps its own licenses. [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) lists it and says where to get the source, including Stockfish's and eSpeak NG's. `REUSE.toml` names the author and license of every file here, and the texts are in `LICENSES`.

ChessLab's source is at https://github.com/leshawn-rice/chesslab. For contributions, see [CONTRIBUTING.md](CONTRIBUTING.md).
